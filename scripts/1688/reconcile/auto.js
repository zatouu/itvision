/**
 * Réconciliation 1688 automatique — traitement en lot des produits alibaba/aliexpress.
 *
 * Enchaîne pour chaque chunk de N produits les trois phases validées du chantier :
 *   1. recherche par image sur 1688 (sample)
 *   2. verdicts LLM d'équivalence (validate — route dédiée si déployée, repli agent ReAct)
 *   3. ouverture de la fiche du meilleur candidat pour le prix de variante exact (enrich)
 * puis verse le chunk dans /admin/reconciliation. La décision et l'application restent
 * humaines (HITL) — ce script ne touche jamais un prix directement.
 *
 * Reprise : un état JSON (data/scrape-1688/reconcile-auto/state.json) mémorise les
 * produits déjà versés ; les produits présents dans un run admin existant sont exclus
 * eux aussi — relancer la commande continue simplement là où ça s'est arrêté.
 *
 * Sécurité anti-blocage : scraping séquentiel, délais aléatoires, arrêt net du lot
 * après 3 recherches image consécutives en échec (captcha persistant, session morte).
 *
 * Usage:
 *   node scripts/1688/reconcile/auto.js [--chunk 10] [--max-products N] [--platform alibaba]
 *                                       [--ids a,b] [--top 5] [--limit 60]
 *                                       [--transport auto|dedicated|agent]
 *                                       [--base url] [--out dir] [--state file]
 *                                       [--no-upload] [--force] [--dry-run]
 */
const fs = require('fs');
const path = require('path');
const { connect, adminCookie, sleep, jitter } = require('../lib/cdp');
const { searchImageByFile } = require('./image-search');
const { extractOffer } = require('../lib/extract-offer');
const {
  fetchProducts,
  productSnapshot,
  downloadAndConvertImage,
  firstProductImage,
  IMPORTED_PLATFORMS,
} = require('./sample');
const {
  buildPrompt,
  extractVerdicts,
  pickValidated,
  compactCandidate,
  callAdminAgent,
  uploadRun,
} = require('./validate');
const { summarizeOffer, reliability } = require('./enrich');

const MAX_CONSECUTIVE_SEARCH_ERRORS = 3;
// « 0 candidats » n'est pas une erreur — mais une session 1688 morte renvoie des
// recherches vides en silence (la recherche image exige une connexion). 4 recherches
// vides D'AFFILÉE sur des produits grand public = session à vérifier, jamais le hasard.
const MAX_CONSECUTIVE_EMPTY_SEARCHES = 4;

/** La recherche image 1688 exige une session connectée — vérification au démarrage
 *  pour ne pas brûler des recherches (et le budget de tentatives) sur une session morte. */
async function assertSession1688(context) {
  const cookies = await context.cookies('https://www.1688.com').catch(() => []);
  const names = new Set(cookies.map((c) => c.name));
  if (!names.has('cookie2')) {
    throw new Error('session 1688 absente (cookie2 manquant) — connecte-toi d\'abord sur 1688.com dans le Chrome debug');
  }
}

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

function usage() {
  console.log(`Usage:
  node scripts/1688/reconcile/auto.js [options]

Options:
  --chunk N             produits par run versé en admin (défaut 10)
  --max-products N      plafond de produits traités dans cette exécution
  --platform X          ne traiter qu'une plateforme (alibaba|aliexpress)
  --ids a,b,c           force une liste de produits Mongo (ignore tous les filtres de skip)
  --top N               candidats jugés par le LLM par produit (défaut 5)
  --limit N             candidats conservés par recherche image (défaut 60)
  --transport X         auto|dedicated|agent (défaut auto : route dédiée si déployée, repli agent)
  --base <url>          base DDM (défaut https://ddm.sn)
  --out <dir>           dossier des rapports (défaut data/scrape-1688/reconcile-auto/<horodatage>)
  --state <file>        fichier d'état de reprise (défaut data/scrape-1688/reconcile-auto/state.json)
  --no-upload           ne pas verser les runs dans l'admin
  --force               retraite même les produits déjà versés ou dans un run
  --dry-run             affiche la sélection sans rien scraper ni appeler`);
}

/* ---------------------------------- état ---------------------------------- */

function loadState(statePath) {
  try {
    const parsed = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    if (parsed && typeof parsed === 'object' && parsed.products) return parsed;
  } catch {}
  return { version: 1, products: {} };
}

function writeState(statePath, state) {
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  const tmp = `${statePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 1));
  fs.renameSync(tmp, statePath);
}

/** Un produit est à sauter s'il a été versé dans un run par une exécution passée,
 *  ou s'il a déjà échoué 2 fois (erreur persistante — ex. pas de résultat 1688). */
function stateSkips(state, productId) {
  const entry = state.products[productId];
  if (!entry) return false;
  if (entry.status === 'uploaded') return true;
  return (entry.attempts || 0) >= 2;
}

/* ------------------------------ sélection --------------------------------- */

function selectEligible(products, options) {
  const requestedIds = String(options.ids || '').split(',').map((id) => id.trim()).filter(Boolean);
  if (requestedIds.length) {
    const byId = new Map(products.map((product) => [String(product._id), product]));
    return requestedIds.map((id) => byId.get(id)).filter(Boolean);
  }
  let eligible = products.filter((product) => IMPORTED_PLATFORMS.has(product.sourcing?.platform) && firstProductImage(product));
  if (options.platform) eligible = eligible.filter((product) => product.sourcing?.platform === options.platform);
  return eligible;
}

/** productIds déjà versés dans un run admin — pour ne pas dupliquer le travail HITL.
 *  Utilise include=productIds quand le serveur l'a (post-déploiement) ; sinon repli
 *  sur le détail de chaque run (compatible avec la prod actuelle). */
async function fetchRunProductIds(base, cookie) {
  const headers = { Authorization: `Bearer ${cookie}` };
  const res = await fetch(`${base}/api/admin/reconcile-1688?include=productIds`, { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw new Error(`liste runs HTTP ${res.status}`);
  const ids = new Set();
  const runs = data.runs || [];
  if (runs.length === 0) return ids;
  if (Array.isArray(runs[0].productIds)) {
    for (const run of runs) for (const id of run.productIds || []) ids.add(String(id));
    return ids;
  }
  // Repli ancien serveur : détail run par run.
  for (const run of runs.slice(0, 30)) {
    const detailRes = await fetch(`${base}/api/admin/reconcile-1688?runId=${run._id}`, { headers });
    const detail = await detailRes.json().catch(() => ({}));
    if (!detailRes.ok || !detail.success) continue;
    for (const entry of detail.run?.entries || []) {
      if (entry.productId) ids.add(String(entry.productId));
    }
  }
  return ids;
}

/* ------------------------------ transport LLM ------------------------------ */

function compactForRoute(candidate) {
  return {
    offerId: candidate.offerId,
    rank: candidate.rank,
    title: candidate.title,
    priceCny: candidate.priceCny,
    moq: candidate.moq,
    salesCount: candidate.salesCount,
    shopName: candidate.shopName,
    visualScore: candidate.visualScore,
    excerpt: String(candidate.rawText || '').replace(/\s+/g, ' ').slice(0, 260),
  };
}

async function validateViaDedicated(base, cookie, product, candidates) {
  const res = await fetch(`${base}/api/admin/reconcile-1688/validate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: `Bearer ${cookie}` },
    body: JSON.stringify({
      product: {
        name: product.name,
        platform: product.platform,
        sourceUrl: product.sourceUrl,
        price1688: product.price1688,
        priceFcfa: product.priceFcfa,
      },
      candidates: candidates.map(compactForRoute),
    }),
  });
  if (res.status === 404) {
    const err = new Error('route dédiée non déployée');
    err.code = 'NOT_DEPLOYED';
    throw err;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw new Error(`validate HTTP ${res.status}: ${data.error || 'erreur inconnue'}`);
  return { verdicts: data.verdicts, model: data.model };
}

async function validateViaAgent(base, cookie, product, candidates) {
  const prompt = buildPrompt(product, candidates.map(compactCandidate));
  const data = await callAdminAgent(base, cookie, prompt);
  return { verdicts: extractVerdicts(data.finalAnswer), model: data.model };
}

/** /api/admin/agent est limité à 30 requêtes / 15 min (aiRateLimiter) : au rythme
 *  prudent le lot dépasserait ce plafond — le repli agent est cadencé à 32 s minimum
 *  entre appels pour rester sous la limite sans y penser. */
function paced(validateFn, minIntervalMs) {
  let lastCall = 0;
  let noticeShown = false;
  return async (product, candidates) => {
    const wait = minIntervalMs - (Date.now() - lastCall);
    if (wait > 0) {
      if (!noticeShown) {
        console.log(`  cadence transport agent: ${Math.round(minIntervalMs / 1000)} s minimum entre validations (aiRateLimiter 30/15 min)`);
        noticeShown = true;
      }
      await sleep(wait);
    }
    lastCall = Date.now();
    return validateFn(product, candidates);
  };
}

/** Sonde la présence de la route dédiée. Un POST vers une route inexistante est
 *  intercepté par le middleware (403, pas 404) — en revanche un GET atteint le
 *  routeur : 404 = non déployée, 405 = déployée (la route n'expose que POST). */
async function probeDedicated(base, cookie) {
  try {
    const res = await fetch(`${base}/api/admin/reconcile-1688/validate`, {
      headers: { Authorization: `Bearer ${cookie}` },
    });
    return res.status !== 404;
  } catch {
    return false;
  }
}

/** Fabrique le validateur selon le transport demandé ; 'auto' sonde la route dédiée
 *  une fois puis bascule définitivement sur le repli agent si elle n'est pas déployée. */
function makeValidator(base, cookie, transport, deployed) {
  const viaAgent = paced((p, c) => validateViaAgent(base, cookie, p, c), 32000);
  if (transport === 'agent') return viaAgent;
  if (transport === 'dedicated' || deployed) {
    return (product, candidates) => validateViaDedicated(base, cookie, product, candidates);
  }
  return viaAgent;
}

/* -------------------------------- pipeline -------------------------------- */

function chunkBy(list, size) {
  const chunks = [];
  for (let i = 0; i < list.length; i += size) chunks.push(list.slice(i, i + size));
  return chunks;
}

function writeChunkReport(chunkDir, report) {
  fs.writeFileSync(path.join(chunkDir, 'chunk-report.json'), JSON.stringify(report, null, 1));
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    usage();
    return;
  }
  const base = String(options.base || 'https://ddm.sn').replace(/\/$/, '');
  const chunkSize = Math.max(1, Number(options.chunk || 10));
  const top = Number(options.top || 5);
  const limit = Number(options.limit || 60);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
  const autoRoot = path.join(__dirname, '..', '..', '..', 'data', 'scrape-1688', 'reconcile-auto');
  const outDir = path.resolve(options.out || path.join(autoRoot, stamp));
  const statePath = path.resolve(options.state || path.join(autoRoot, 'state.json'));
  fs.mkdirSync(outDir, { recursive: true });

  const { browser, context } = await connect();
  const stats = { processed: 0, uploaded: 0, validated: 0, errors: 0, chunks: 0 };
  try {
    const cookie = await adminCookie(context, base).catch(() => null);
    if (!cookie) throw new Error(`pas de cookie admin pour ${base} dans le Chrome debug`);
    await assertSession1688(context);

    const products = await fetchProducts(cookie, base);
    let eligible = selectEligible(products, options);
    console.log(`${products.length} produits catalogue — ${eligible.length} éligibles avant exclusions`);

    const forced = !!options.force || String(options.ids || '').trim().length > 0;
    if (!forced) {
      const inRuns = await fetchRunProductIds(base, cookie);
      const before = eligible.length;
      eligible = eligible.filter((p) => !inRuns.has(String(p._id)));
      if (before - eligible.length > 0) console.log(`${before - eligible.length} déjà présents dans un run admin — exclus`);
    }
    const state = loadState(statePath);
    if (!forced) {
      const before = eligible.length;
      eligible = eligible.filter((p) => !stateSkips(state, String(p._id)));
      if (before - eligible.length > 0) console.log(`${before - eligible.length} déjà traités par une exécution passée — exclus (--force pour retraiter)`);
    }
    if (options['max-products']) eligible = eligible.slice(0, Number(options['max-products']));
    if (eligible.length === 0) {
      console.log('rien à traiter — catalogue réconcilié ou tout est déjà en revue admin');
      return;
    }

    const chunks = chunkBy(eligible, chunkSize);
    const etaMin = Math.round((eligible.length * 25) / 60);
    console.log(`${eligible.length} produits à traiter en ${chunks.length} chunks de ${chunkSize} — estimation ~${etaMin} min au rythme prudent`);
    if (options['dry-run']) {
      for (const p of eligible) console.log(`  ${p._id} · ${p.sourcing?.platform} · ¥${p.price1688 ?? '?'} · ${String(p.name || '').slice(0, 70)}`);
      return;
    }

    const transport = String(options.transport || 'auto');
    const deployed = transport === 'auto' ? await probeDedicated(base, cookie) : false;
    if (transport === 'auto') console.log(`transport LLM: ${deployed ? 'route dédiée' : 'agent (route dédiée non déployée)'}`);
    const validate = makeValidator(base, cookie, transport, deployed);
    let consecutiveSearchErrors = 0;
    let consecutiveEmptySearches = 0;
    // Séries en cours — identifiants des produits concernés. Un arrêt de sécurité est
    // par définition infrastructural : les tentatives de la série sont remboursées.
    let errorStreakIds = [];
    let emptyStreakIds = [];
    const refundStreak = (ids) => {
      for (const id of ids) {
        const st = state.products[id];
        if (st && st.status !== 'uploaded') st.attempts = Math.max(0, (st.attempts || 0) - 1);
      }
    };
    let aborted = false;
    let firstSearch = true;

    for (const [chunkIndex, chunk] of chunks.entries()) {
      if (aborted) break;
      const chunkDir = path.join(outDir, `chunk-${String(chunkIndex + 1).padStart(2, '0')}`);
      const imagesDir = path.join(chunkDir, 'images');
      fs.mkdirSync(imagesDir, { recursive: true });
      const report = {
        generatedAt: new Date().toISOString(),
        base,
        chunk: chunkIndex + 1,
        entries: [],
      };
      console.log(`\n— chunk ${chunkIndex + 1}/${chunks.length} (${chunk.length} produits) —`);

      for (const [index, product] of chunk.entries()) {
        const snapshot = productSnapshot(product, base);
        const entry = { product: snapshot };
        report.entries.push(entry);
        const productId = snapshot.id;
        console.log(`[${chunkIndex + 1}.${index + 1}] ${String(snapshot.name || '').slice(0, 60)}`);
        const stateEntry = state.products[productId] || { attempts: 0 };
        stateEntry.attempts = (stateEntry.attempts || 0) + 1;
        stateEntry.lastAt = new Date().toISOString();
        state.products[productId] = stateEntry;

        // Phase 1 — recherche par image
        try {
          if (!snapshot.image) throw new Error('aucune image produit non vidéo');
          const imagePath = path.join(imagesDir, `${productId}.jpg`);
          entry.imageConversion = await downloadAndConvertImage(context, snapshot.image, imagePath);
          if (!firstSearch) await jitter(2500, 4500);
          firstSearch = false;
          const search = await searchImageByFile(context, imagePath, {
            limit,
            screenshotPath: path.join(imagesDir, `${productId}-search.png`),
          });
          entry.search = {
            imageId: search.imageId,
            searchUrl: search.searchUrl,
            totalCandidates: search.totalCandidates,
            elapsedMs: search.elapsedMs,
          };
          entry.searchUrl = search.searchUrl;
          entry.candidates = search.candidates;
          consecutiveSearchErrors = 0;
          errorStreakIds = [];
          if (search.totalCandidates === 0) {
            consecutiveEmptySearches += 1;
            emptyStreakIds.push(productId);
            if (consecutiveEmptySearches >= 2) console.log(`  attention: ${consecutiveEmptySearches} recherches vides d'affilée — session 1688 à surveiller`);
          } else {
            consecutiveEmptySearches = 0;
            emptyStreakIds = [];
          }
          console.log(`  recherche: ${search.totalCandidates} candidats`);
        } catch (error) {
          entry.error = String(error.message || error);
          consecutiveSearchErrors += 1;
          errorStreakIds.push(productId);
          consecutiveEmptySearches = 0;
          emptyStreakIds = [];
          stats.errors += 1;
          stateEntry.status = 'error';
          stateEntry.error = entry.error.slice(0, 200);
          writeState(statePath, state);
          writeChunkReport(chunkDir, report);
          console.log(`  recherche impossible: ${entry.error}`);
          if (consecutiveSearchErrors >= MAX_CONSECUTIVE_SEARCH_ERRORS) {
            aborted = true;
            refundStreak(errorStreakIds);
            writeState(statePath, state);
            console.log(`\nARRÊT DE SÉCURITÉ: ${MAX_CONSECUTIVE_SEARCH_ERRORS} recherches consécutives en échec — captcha persistant ou session morte. Tentatives de la série remboursées. Vérifie le Chrome debug avant de relancer.`);
            break;
          }
          continue;
        }

        // Phase 2 — verdicts LLM
        const candidates = [...(entry.candidates || [])]
          .sort((a, b) => (b.visualScore || 0) - (a.visualScore || 0))
          .slice(0, top);
        entry.candidates = candidates;
        if (candidates.length > 0) {
          try {
            await jitter(1500, 3000);
            const { verdicts, model } = await validate(snapshot, candidates);
            report.model = model || report.model;
            const byOffer = new Map(verdicts.map((v) => [String(v.offerId), v]));
            for (const c of candidates) c.validation = byOffer.get(String(c.offerId)) || null;
            const missing = candidates.filter((c) => !c.validation).length;
            if (missing > 0) console.log(`  attention: ${missing} candidats sans verdict`);
            entry.bestValidated = pickValidated(candidates);
            if (entry.bestValidated) {
              stats.validated += 1;
              console.log(`  validé: offre ${entry.bestValidated.offerId} ¥${entry.bestValidated.priceCny ?? '?'} (${entry.bestValidated.validation.verdict} ${entry.bestValidated.validation.confidence}%)`);
            } else {
              console.log('  aucun candidat valide');
            }
          } catch (error) {
            entry.validationError = String(error.message || error).slice(0, 200);
            console.log(`  validation LLM impossible: ${entry.validationError}`);
          }
        } else {
          console.log('  aucun candidat à juger');
        }

        // Phase 3 — prix de variante exact depuis la fiche du meilleur candidat
        if (entry.bestValidated) {
          const best = entry.bestValidated;
          try {
            await jitter(2500, 4500);
            const data = await extractOffer(context, best.offerUrl || `https://detail.1688.com/offer/${best.offerId}.html`);
            if (data.error && !(data.price1688 > 0)) throw new Error(data.error);
            best.offerDetail = summarizeOffer(data);
            best.priceReliability = reliability(best, best.offerDetail);
            console.log(`  fiche: ¥${best.offerDetail.pagePrice ?? '?'} · variantes ${best.offerDetail.variantMin ?? '?'}–${best.offerDetail.variantMax ?? '?'} · ${best.priceReliability}`);
          } catch (error) {
            best.offerDetail = { error: String(error.message || error).slice(0, 200) };
            best.priceReliability = 'inconnu';
            console.log(`  fiche illisible: ${best.offerDetail.error}`);
          }
        }

        stats.processed += 1;
        stateEntry.status = 'processed';
        writeState(statePath, state);
        writeChunkReport(chunkDir, report);
        if (consecutiveEmptySearches >= MAX_CONSECUTIVE_EMPTY_SEARCHES) {
          aborted = true;
          refundStreak(emptyStreakIds);
          writeState(statePath, state);
          console.log(`\nARRÊT DE SÉCURITÉ: ${MAX_CONSECUTIVE_EMPTY_SEARCHES} recherches vides d'affilée — la session 1688 est probablement morte (la recherche image exige une connexion). Tentatives de la série remboursées. Reconnecte-toi dans le Chrome debug puis relance.`);
          break;
        }
        await sleep(500);
      }

      // Versement du chunk — un run admin par chunk. Seules les entrées exploitables
      // en HITL sont versées : candidats présents ET validation LLM aboutie. Les erreurs
      // de recherche/validation restent locales et seront réessayées à la prochaine
      // exécution (elles ne sont pas marquées « uploaded »).
      const uploadable = report.entries.filter((e) => (e.candidates || []).length > 0 && !e.validationError);
      if (!options['no-upload'] && uploadable.length > 0) {
        try {
          const uploadReport = {
            generatedAt: report.generatedAt,
            model: report.model,
            summary: { entries: uploadable.length },
            entries: uploadable.map((e) => ({ ...e, candidates: e.candidates || [] })),
          };
          const uploaded = await uploadRun(base, cookie, uploadReport);
          stats.chunks += 1;
          stats.uploaded += uploadable.length;
          const uploadedIds = new Set(uploadable.map((e) => e.product.id));
          for (const id of uploadedIds) {
            const st = state.products[id];
            if (st) st.status = 'uploaded';
          }
          writeState(statePath, state);
          console.log(`chunk ${chunkIndex + 1} versé → run ${uploaded.runId} (${uploaded.summary?.total ?? '?'} entrées) — /admin/reconciliation`);
        } catch (error) {
          console.log(`versement du chunk ${chunkIndex + 1} impossible (non bloquant): ${error.message || error}`);
        }
      } else if (options['no-upload']) {
        console.log(`chunk ${chunkIndex + 1} non versé (--no-upload) — rapport local ${path.join(chunkDir, 'chunk-report.json')}`);
      }
      const retried = report.entries.length - uploadable.length;
      if (retried > 0) console.log(`  ${retried} produit(s) du chunk non versés (erreur ou sans verdict) — réessayés à la prochaine exécution`);
    }

    console.log(`\nterminé: ${stats.processed} produits traités, ${stats.validated} avec candidat validé, ${stats.errors} erreurs, ${stats.uploaded} entrées versées en ${stats.chunks} runs`);
    if (!aborted && stats.processed < eligible.length) {
      console.log('lot partiel — relancer la même commande reprend là où ça s est arrêté');
    }
  } finally {
    await browser.close().catch(() => {});
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('fatal:', error.message || error);
    process.exit(1);
  });
}

module.exports = {
  selectEligible,
  stateSkips,
  loadState,
  chunkBy,
  compactForRoute,
};
