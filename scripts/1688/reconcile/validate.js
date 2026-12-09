/**
 * Validation d'equivalence produit DDM <-> candidats 1688 via le LLM serveur.
 *
 * Prototype transport : POST /api/admin/agent (gateway DeepSeek/Qwen cle serveur,
 * aucune cle locale requise — le cookie admin du Chrome debug 9222 suffit).
 * Le prompt demande un verdict strict par candidat ; le rapport croise ces verdicts
 * avec les scores visuels du sample-report.
 *
 * Usage:
 *   node scripts/1688/reconcile/validate.js [--report path] [--top N] [--ids a,b]
 *                                           [--base url] [--out dir] [--dry-run]
 */
const fs = require('fs');
const path = require('path');
const { connect, adminCookie, sleep, jitter } = require('../lib/cdp');

const VERDICTS = ['meme_modele', 'meme_type', 'different'];

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) { options[key] = next; i += 1; }
    else options[key] = true;
  }
  return options;
}

function compactCandidate(candidate) {
  return {
    offerId: candidate.offerId,
    rang1688: candidate.rank,
    titre: candidate.title,
    prixCny: candidate.priceCny,
    moq: candidate.moq,
    ventes: candidate.salesCount,
    vendeur: candidate.shopName,
    scoreVisuel: candidate.visualScore,
    extrait: String(candidate.rawText || '').replace(/\s+/g, ' ').slice(0, 260),
  };
}

function buildPrompt(product, candidates) {
  const lines = candidates.map((c, i) => [
    `### Candidat ${i + 1} — offre ${c.offerId}`,
    `Titre: ${c.titre}`,
    `Prix carte: ¥${c.prixCny ?? '?'} · MOQ ${c.moq ?? '?'} · ventes ${c.ventes ?? '?'} · vendeur ${c.vendeur || '?'}`,
    `Score visuel 1688: ${c.scoreVisuel ?? '?'} · rang recherche: ${c.rang1688}`,
    `Extrait fiche: ${c.extrait}`,
  ].join('\n')).join('\n\n');

  return `Analyse pure, sans outil : reponds immediatement avec tool=null et ton verdict dans finalAnswer.

Tu es expert sourcing electronique/grand public Chine-Afrique. Un produit du catalogue DDM doit etre retrouve sur 1688 pour y reconcilier son prix d'achat. Juge si chaque candidat 1688 est LE MEME PRODUIT que la reference.

PRODUIT DE REFERENCE DDM
Nom: ${product.name}
Plateforme source actuelle: ${product.platform} (${product.sourceUrl || 'url inconnue'})
Prix d'achat actuel: ¥${product.price1688 ?? '?'} · prix de vente: ${product.priceFcfa ?? '?'} FCFA

CANDIDATS 1688 (recherche par image)
${lines}

REGLES DE JUGEMENT
- "meme_modele": meme produit, meme fonction, specs compatibles (capacite, puissance, connectique, modele). Le prix carte 1688 est souvent celui d'une variante minimale : signale-le dans priceNote mais ne penalise pas le verdict pour ca.
- "meme_type": meme famille/fonction mais modele ou specs incertains (capacite differente, version differente, variante non confirmable).
- "different": accessoire, piece, produit d'une autre famille, ou fonction differente — meme si la photo est proche (un PLC n'est pas une passerelle Modbus ; une coque/cable n'est pas un Raspberry Pi).
- Mefie-toi des prix aberrants dans les deux sens : tres bas = souvent accessoire ou variante minimale ; tres haut = souvent autre produit.
- confidence: 0-100. En dessous de 70 en meme_modele, precise ce qui manque dans reason.

FORMAT STRICT — finalAnswer doit contenir UNIQUEMENT ce tableau JSON, sans markdown ni texte autour:
[{"offerId":"<id>","verdict":"meme_modele|meme_type|different","confidence":<0-100>,"reason":"<15 mots max>","priceNote":"<fiabilite prix carte, 10 mots max>"}]
Un objet par candidat, dans l'ordre, tous les offerId presents.`;
}

function extractVerdicts(text) {
  const cleaned = String(text || '').replace(/```(?:json)?/g, '');
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start === -1 || end <= start) throw new Error('pas de tableau JSON dans finalAnswer');
  const parsed = JSON.parse(cleaned.slice(start, end + 1));
  if (!Array.isArray(parsed) || parsed.length === 0) throw new Error('tableau verdicts vide');
  return parsed.map((v) => ({
    offerId: String(v.offerId || ''),
    verdict: VERDICTS.includes(v.verdict) ? v.verdict : 'different',
    confidence: Math.max(0, Math.min(100, Number(v.confidence) || 0)),
    reason: String(v.reason || '').slice(0, 200),
    priceNote: String(v.priceNote || '').slice(0, 140),
  }));
}

async function callAdminAgent(base, cookie, message) {
  const res = await fetch(`${base}/api/admin/agent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: `Bearer ${cookie}` },
    body: JSON.stringify({ message }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw new Error(`agent HTTP ${res.status}: ${data.error || 'erreur inconnue'}`);
  return data;
}

function pickValidated(candidates) {
  const scored = candidates
    .filter((c) => c.validation && c.validation.verdict !== 'different')
    .sort((a, b) => {
      const rank = (x) => (x.validation.verdict === 'meme_modele' ? 0 : 1);
      return rank(a) - rank(b) || b.validation.confidence - a.validation.confidence;
    });
  return scored[0] || null;
}

function markdownReport(report) {
  const lines = [
    '# Validation LLM — equivalence DDM / 1688',
    '',
    `Genere le ${report.generatedAt} — ${report.summary.validated}/${report.summary.entries} produits avec candidat valide, ${report.summary.errors} erreurs.`,
    `Modele: ${report.model || '?'} (via /api/admin/agent, gateway serveur)`,
    '',
  ];
  for (const entry of report.entries) {
    lines.push(`## ${entry.product.name}`);
    lines.push('');
    lines.push(`- Produit: ${entry.product.id} · ${entry.product.platform} · achat actuel ¥${entry.product.price1688 ?? '?'} · vente ${entry.product.priceFcfa ?? '?'} FCFA`);
    if (entry.error) { lines.push(`- ERREUR: ${entry.error}`, ''); continue; }
    const best = entry.bestValidated;
    if (best) {
      const delta = typeof entry.product.price1688 === 'number' && best.priceCny
        ? `${Math.round(((best.priceCny - entry.product.price1688) / entry.product.price1688) * 1000) / 10} %`
        : '?';
      lines.push(`- MEILLEUR CANDIDAT VALIDE: offre ${best.offerId} — ¥${best.priceCny ?? '?'} (ecart ${delta}) · ${best.validation.verdict} confiance ${best.validation.confidence}`);
      lines.push(`  ${best.title} · ${best.shopName} · ${best.offerUrl}`);
    } else {
      lines.push('- AUCUN candidat valide — ne pas reconcilier ce produit automatiquement');
    }
    lines.push('', '| Offre | Prix ¥ | Score visuel | Verdict | Confiance | Raison | Note prix |', '|---|---:|---:|---|---:|---|---|');
    for (const c of entry.candidates) {
      const v = c.validation || {};
      lines.push(`| ${c.offerId} | ${c.priceCny ?? '?'} | ${c.visualScore ?? '?'} | ${v.verdict || '?'} | ${v.confidence ?? '?'} | ${(v.reason || '').replace(/\|/g, '/')} | ${(v.priceNote || '').replace(/\|/g, '/')} |`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

function writeReports(outDir, report) {
  fs.writeFileSync(path.join(outDir, 'validation-report.json'), JSON.stringify(report, null, 1));
  fs.writeFileSync(path.join(outDir, 'validation-report.md'), markdownReport(report));
}

function uploadEntries(report) {
  return report.entries.map((e) => ({
    productId: e.product.id,
    name: e.product.name,
    platform: e.product.platform,
    sourceUrl: e.product.sourceUrl,
    image: e.product.image,
    priceFcfa: e.product.priceFcfa,
    price1688: e.product.price1688,
    searchUrl: e.searchUrl,
    error: e.error,
    candidates: e.candidates.map((c) => {
      const detail = (c.offerDetail && !c.offerDetail.error ? c.offerDetail : null)
        || (e.bestValidated && e.bestValidated.offerId === c.offerId && e.bestValidated.offerDetail && !e.bestValidated.offerDetail.error ? e.bestValidated.offerDetail : null);
      const reliability = c.priceReliability
        || (e.bestValidated && e.bestValidated.offerId === c.offerId ? e.bestValidated.priceReliability : undefined);
      return {
        offerId: c.offerId,
        offerUrl: c.offerUrl,
        title: c.title,
        priceCny: c.priceCny,
        moq: c.moq,
        salesCount: c.salesCount,
        shopName: c.shopName,
        imageUrl: c.imageUrl,
        visualScore: c.visualScore,
        rank: c.rank,
        verdict: c.validation?.verdict || c.verdict,
        confidence: c.validation?.confidence ?? c.confidence,
        reason: c.validation?.reason || c.reason,
        priceNote: c.validation?.priceNote || c.priceNote,
        priceReliability: reliability,
        offerDetail: detail ? {
          pagePrice: detail.pagePrice,
          variantMin: detail.variantMin,
          variantMax: detail.variantMax,
          variantCount: detail.variantCount,
          variantUniform: detail.variantUniform,
          priceTiers: detail.priceTiers,
          variantPrices: detail.variantPrices,
        } : undefined,
      };
    }),
  }));
}

async function uploadRun(base, cookie, report) {
  const res = await fetch(`${base}/api/admin/reconcile-1688`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: `Bearer ${cookie}` },
    body: JSON.stringify({
      action: 'upload',
      label: `validation ${report.generatedAt.slice(0, 16)} (${report.summary.entries} produits)`,
      model: report.model,
      entries: uploadEntries(report),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw new Error(`upload HTTP ${res.status}: ${data.error || 'erreur'}`);
  return data;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const reportPath = path.resolve(options.report || path.join(__dirname, '..', '..', '..', 'data', 'scrape-1688', 'reconcile-sample', 'validation-5', 'sample-report.json'));
  const sample = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  const base = String(options.base || sample.base || 'https://ddm.sn').replace(/\/$/, '');
  const outDir = path.resolve(options.out || path.dirname(reportPath));
  const top = Number(options.top || 5);
  const onlyIds = String(options.ids || '').split(',').map((s) => s.trim()).filter(Boolean);

  const entries = (sample.entries || []).filter((e) => e.candidates && e.candidates.length > 0)
    .filter((e) => onlyIds.length === 0 || onlyIds.includes(e.product.id));
  if (entries.length === 0) throw new Error('aucune entree avec candidats dans le rapport');

  const report = {
    generatedAt: new Date().toISOString(),
    sourceReport: reportPath,
    base,
    model: null,
    summary: { entries: entries.length, validated: 0, errors: 0 },
    entries: [],
  };

  const { browser, context } = await connect();
  try {
    const cookie = await adminCookie(context, base).catch(() => null);
    if (!cookie && !options['dry-run']) throw new Error(`pas de cookie admin pour ${base} dans le Chrome debug`);

    if (options['upload-only']) {
      report.entries = entries.map((entry) => ({
        product: entry.product,
        candidates: entry.candidates,
        searchUrl: entry.searchUrl || entry.search?.searchUrl,
        bestValidated: entry.bestValidated,
      }));
      const uploaded = await uploadRun(base, cookie, report);
      console.log(`versement admin -> run ${uploaded.runId} (${uploaded.summary?.total ?? '?'} entrees) — voir /admin/reconciliation`);
      return;
    }

    for (const [index, entry] of entries.entries()) {
      const candidates = [...entry.candidates]
        .sort((a, b) => (b.visualScore || 0) - (a.visualScore || 0))
        .slice(0, top);
      const prompt = buildPrompt(entry.product, candidates.map(compactCandidate));
      const out = { product: entry.product, candidates, searchUrl: entry.search?.searchUrl };
      report.entries.push(out);
      console.log(`[${index + 1}/${entries.length}] ${entry.product.name} — ${candidates.length} candidats a juger`);
      if (options['dry-run']) {
        const promptPath = path.join(outDir, `prompt-${entry.product.id}.txt`);
        fs.writeFileSync(promptPath, prompt);
        console.log(`  dry-run, prompt -> ${promptPath}`);
        continue;
      }
      try {
        if (index > 0) await jitter(1500, 3000);
        const data = await callAdminAgent(base, cookie, prompt);
        report.model = data.model || report.model;
        const verdicts = extractVerdicts(data.finalAnswer);
        const byOffer = new Map(verdicts.map((v) => [v.offerId, v]));
        for (const c of out.candidates) c.validation = byOffer.get(String(c.offerId)) || null;
        const missing = out.candidates.filter((c) => !c.validation).length;
        if (missing > 0) console.log(`  attention: ${missing} candidats sans verdict`);
        out.bestValidated = pickValidated(out.candidates);
        if (out.bestValidated) {
          report.summary.validated += 1;
          console.log(`  -> valide: offre ${out.bestValidated.offerId} ¥${out.bestValidated.priceCny ?? '?'} (${out.bestValidated.validation.verdict} ${out.bestValidated.validation.confidence}%)`);
        } else {
          console.log('  -> aucun candidat valide');
        }
      } catch (error) {
        out.error = String(error.message || error);
        report.summary.errors += 1;
        console.log(`  -> erreur: ${out.error}`);
      }
      writeReports(outDir, report);
      await sleep(400);
    }
    if (!options['dry-run'] && !options['no-upload'] && report.entries.some((e) => !e.error)) {
      try {
        const uploaded = await uploadRun(base, cookie, report);
        console.log(`versement admin -> run ${uploaded.runId} (${uploaded.summary?.total ?? '?'} entrees) — voir /admin/reconciliation`);
      } catch (error) {
        console.log(`versement admin impossible (non bloquant): ${error.message || error}`);
      }
    }
  } finally {
    await browser.close().catch(() => {});
  }
  if (!options['dry-run']) {
    writeReports(outDir, report);
    console.log(`termine: ${report.summary.validated}/${report.summary.entries} valides, ${report.summary.errors} erreurs`);
    console.log(`rapport -> ${path.join(outDir, 'validation-report.md')}`);
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('fatal:', error.message || error);
    process.exit(1);
  });
}

module.exports = { buildPrompt, extractVerdicts, pickValidated, markdownReport, compactCandidate, uploadEntries, callAdminAgent, uploadRun };
