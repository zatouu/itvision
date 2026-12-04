/**
 * Enrichissement phase 2 — prix de variante EXACT depuis la fiche 1688.
 *
 * Le prix carte recherche est le minimum affiché (souvent une variante basique).
 * Ce script ouvre la fiche du meilleur candidat validé de chaque produit et relève :
 * prix principal, prix par variante (min/max/uniforme), paliers quantité, MOQ réel.
 * Résultat fusionné dans validation-report.json + tableau enrich-report.md.
 *
 * Usage:
 *   node scripts/1688/reconcile/enrich.js [--report path] [--out dir] [--ids a,b] [--max N]
 */
const fs = require('fs');
const path = require('path');
const { connect, sleep, jitter } = require('../lib/cdp');
const { extractOffer } = require('../lib/extract-offer');

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) { options[key] = next; i += 1; }
    else options[key] = true;
  }
  return options;
}

function summarizeOffer(data) {
  const variantPrices = [];
  for (const group of data.variantGroups || []) {
    for (const v of group.variants || []) {
      if (v.price1688 > 0) variantPrices.push({ group: group.name, name: v.name, price: v.price1688 });
    }
  }
  const prices = [...new Set(variantPrices.map((v) => v.price))].sort((a, b) => a - b);
  const tiers = (data.priceTiers || [])
    .filter((t) => t.price > 0)
    .sort((a, b) => (a.minQty || 0) - (b.minQty || 0))
    .slice(0, 8)
    .map((t) => ({ minQty: t.minQty, maxQty: t.maxQty, price: t.price }));
  return {
    title: data.name || null,
    pagePrice: data.price1688 > 0 ? data.price1688 : null,
    variantCount: variantPrices.length,
    variantMin: prices[0] ?? null,
    variantMax: prices[prices.length - 1] ?? null,
    variantUniform: prices.length > 0 && prices[0] === prices[prices.length - 1],
    variantPrices: variantPrices.slice(0, 30),
    priceTiers: tiers,
  };
}

function reliability(candidate, detail) {
  if (!detail || detail.error) return 'inconnu';
  const card = candidate.priceCny;
  const base = detail.variantMin ?? detail.pagePrice;
  if (!(base > 0)) return 'inconnu';
  if (!(card > 0)) return detail.variantUniform ? 'fiable' : 'variable';
  const ratio = card / base;
  if (ratio < 0.8) return 'carte_sous_variante'; // le prix carte est bien en dessous du vrai prix variante
  if (!detail.variantUniform && detail.variantMax > detail.variantMin * 1.3) return 'variable';
  return 'fiable';
}

function markdown(report) {
  const lines = [
    '# Enrichissement prix variantes — fiches 1688',
    '',
    `Généré le ${new Date().toISOString()}`,
    '',
    '| Produit | Prix carte ¥ | Prix fiche ¥ | Variantes ¥ | Paliers | Fiabilité |',
    '|---|---:|---:|---|---|---|',
  ];
  for (const e of report.entries) {
    const best = e.bestValidated;
    if (!best) continue;
    const d = best.offerDetail || {};
    const variants = d.variantCount
      ? `${d.variantMin}–${d.variantMax}${d.variantUniform ? ' (uniforme)' : ''} · ${d.variantCount} options`
      : '—';
    const tiers = (d.priceTiers || []).length
      ? d.priceTiers.map((t) => `${t.minQty}+→¥${t.price}`).join(' ')
      : '—';
    lines.push(`| ${e.product.name.slice(0, 45)} | ${best.priceCny ?? '?'} | ${d.pagePrice ?? '?'} | ${variants} | ${tiers} | ${best.priceReliability || '?'} |`);
  }
  return lines.join('\n');
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const reportPath = path.resolve(options.report || path.join(__dirname, '..', '..', '..', 'data', 'scrape-1688', 'reconcile-sample', 'batch-20', 'validation-report.json'));
  const outDir = path.resolve(options.out || path.dirname(reportPath));
  const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  const onlyIds = String(options.ids || '').split(',').map((s) => s.trim()).filter(Boolean);
  const max = Number(options.max || 0);

  const targets = report.entries
    .filter((e) => e.bestValidated && (!onlyIds.length || onlyIds.includes(e.product.id)))
    .filter((e) => !e.bestValidated.offerDetail); // reprise : ne pas re-scraper
  const limited = max > 0 ? targets.slice(0, max) : targets;
  console.log(`${limited.length} fiches à ouvrir (${report.entries.filter((e) => e.bestValidated).length} avec candidat validé)`);

  const { browser, context } = await connect();
  let done = 0, errors = 0;
  try {
    for (const [i, entry] of limited.entries()) {
      const best = entry.bestValidated;
      console.log(`[${i + 1}/${limited.length}] ${entry.product.name.slice(0, 50)} — offre ${best.offerId}`);
      try {
        if (i > 0) await jitter(2500, 4500);
        const data = await extractOffer(context, best.offerUrl || `https://detail.1688.com/offer/${best.offerId}.html`);
        if (data.error && !(data.price1688 > 0)) throw new Error(data.error);
        best.offerDetail = summarizeOffer(data);
        best.priceReliability = reliability(best, best.offerDetail);
        const twin = (entry.candidates || []).find((c) => c.offerId === best.offerId);
        if (twin && twin !== best) { twin.offerDetail = best.offerDetail; twin.priceReliability = best.priceReliability; }
        done += 1;
        console.log(`  → fiche ¥${best.offerDetail.pagePrice ?? '?'} · variantes ${best.offerDetail.variantMin ?? '?'}–${best.offerDetail.variantMax ?? '?'} (${best.offerDetail.variantCount}) · ${best.priceReliability}`);
      } catch (error) {
        best.offerDetail = { error: String(error.message || error).slice(0, 200) };
        best.priceReliability = 'inconnu';
        errors += 1;
        console.log(`  → erreur: ${best.offerDetail.error}`);
      }
      fs.writeFileSync(reportPath, JSON.stringify(report, null, 1));
      fs.writeFileSync(path.join(outDir, 'enrich-report.md'), markdown(report));
      await sleep(500);
    }
  } finally {
    await browser.close().catch(() => {});
  }
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 1));
  fs.writeFileSync(path.join(outDir, 'enrich-report.md'), markdown(report));
  console.log(`terminé: ${done} fiches enrichies, ${errors} erreurs — ${path.join(outDir, 'enrich-report.md')}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error('fatal:', error.message || error);
    process.exit(1);
  });
}

module.exports = { summarizeOffer, reliability };
