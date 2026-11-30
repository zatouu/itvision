/**
 * Pipeline 1688 → DDM — scrape une boutique (ou une liste d'offres) et importe en brouillons.
 *
 * Prérequis : Chrome lancé avec --remote-debugging-port=9222, connecté à 1688.com,
 * et à ddm.sn/admin (cookie auth-token réutilisé pour l'import).
 *
 * Usage :
 *   node scripts/1688/pipeline.js <shopUrl|fichier-urls.txt> [options]
 *     --limit N        max d'offres scrapées (défaut : tout)
 *     --no-import      scrape seulement, pas d'import
 *     --include-review importe aussi les produits « à revoir » (variantes normes mixtes)
 *     --out <dir>      dossier de sortie (défaut : data/scrape-1688/<horodatage>)
 *     --base <url>     base DDM (défaut https://ddm.sn)
 *
 * Reprise : les offres déjà scrapées dans le dossier ne sont pas re-téléchargées.
 */
const fs = require('fs');
const path = require('path');
const { connect, adminCookie, jitter } = require('./lib/cdp');
const { extractOffer, shopOfferLinksOnPage, searchOffers, searchAlibaba } = require('./lib/extract-offer');
const { classify } = require('./lib/filter');
const { transformProductForSmartApi } = require('./lib/transform');

const args = process.argv.slice(2);
const target = args.find(a => !a.startsWith('--'));
const opt = (name) => args.includes(name);
const optVal = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const BASE = optVal('--base', 'https://ddm.sn').replace(/\/$/, '');
const OUT = optVal('--out', path.join(__dirname, '..', '..', 'data', 'scrape-1688', new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16)));

async function listShopOffers(context, shopUrl) {
  // Accueil boutique + snowball recommandations des offres vedettes (profondeur 1).
  const seeds = new Set(await shopOfferLinksOnPage(context, shopUrl));
  console.log(`offres vedettes/accueil : ${seeds.size}`);
  const all = new Set(seeds);
  for (const seed of Array.from(seeds).slice(0, 12)) {
    await jitter(1500, 3000);
    for (const u of await shopOfferLinksOnPage(context, seed)) all.add(u);
  }
  console.log(`après snowball recommandations : ${all.size}`);
  return Array.from(all);
}

async function importBatch(cookie, products) {
  const res = await fetch(`${BASE}/api/admin/products/smart-import`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cookie },
    body: JSON.stringify({ products, options: { autoPublish: false } }),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

(async () => {
  if (!target) { console.error('Usage: node scripts/1688/pipeline.js <shopUrl|urls.txt> [options]'); process.exit(1); }
  fs.mkdirSync(OUT, { recursive: true });
  const { browser, context } = await connect();

  // 1. Liste des offres
  let urls;
  if (/^ali:/.test(target)) {
    const kw = target.slice(4);
    const pages = Number(optVal('--pages', '1'));
    console.log('recherche alibaba-fr: « ' + kw + ' » sur ' + pages + ' page(s)');
    urls = await searchAlibaba(context, kw, pages);
    console.log(urls.length + ' offres trouvées');
  } else if (/^search:/.test(target)) {
    const kw = target.slice(7);
    const pages = Number(optVal('--pages', '2'));
    console.log('recherche 1688: « ' + kw + ' » sur ' + pages + ' page(s)');
    urls = await searchOffers(context, kw, pages);
    console.log(urls.length + ' offres trouvées');
  } else if (/^https?:/.test(target)) urls = await listShopOffers(context, target);
  else urls = fs.readFileSync(target, 'utf8').split(/\r?\n/).map(l => l.trim()).filter(l => /^https?:/.test(l));
  const limit = Number(optVal('--limit', '0')) || urls.length;
  urls = urls.slice(0, limit);
  console.log(`${urls.length} offres à scraper`);

  // 2. Scraping séquentiel throttlé (anti-blocage), avec reprise
  const results = [];
  for (const [i, url] of urls.entries()) {
    const id = (url.match(/offer\/(\d+)/) || [])[1] || `x${i}`;
    const file = path.join(OUT, `${id}.json`);
    if (fs.existsSync(file)) {
      results.push(JSON.parse(fs.readFileSync(file, 'utf8')));
      console.log(`[${i + 1}/${urls.length}] ${id} — déjà scrapé`);
      continue;
    }
    const r = await extractOffer(context, url);
    fs.writeFileSync(file, JSON.stringify(r, null, 1));
    results.push(r);
    console.log(`[${i + 1}/${urls.length}] ${r.ok ? 'OK' : 'vide'} ${String(r.name || '').slice(0, 40)} | imgs ${r.imagesCount || 0} | variants ${r.variantsCount || 0}${r.error ? ' | ' + r.error.slice(0, 60) : ''}`);
    await jitter(2000, 4000);
  }
  // Cookie admin lu avant fermeture (le contexte meurt avec le navigateur)
  const cookie = opt('--no-import') ? null : await adminCookie(context, BASE).catch(() => null);
  await browser.close();

  // 3. Filtre métier
  const ok = [], review = [], rejected = [], failed = [];
  for (const r of results) {
    if (!r.ok) { failed.push(r); continue; }
    const c = classify(r);
    r.filterStatus = c.status; r.filterReason = c.reason;
    (c.status === 'ok' ? ok : c.status === 'review' ? review : rejected).push(r);
  }
  console.log(`\nrésultat : ${ok.length} ok · ${review.length} à revoir · ${rejected.length} rejetés · ${failed.length} échecs`);
  for (const r of rejected) console.log(`  rejeté: ${String(r.name || '').slice(0, 50)} — ${r.filterReason}`);

  // 4. Import en brouillons (cookie admin du même Chrome)
  let imported = 0, importErrors = 0;
  if (!opt('--no-import')) {
    if (!cookie) {
      console.log(`\n⚠ pas de cookie admin pour ${BASE} dans ce Chrome — connecte-toi à ${BASE}/admin puis relance avec le même --out ${OUT}`);
    } else {
      const toImport = opt('--include-review') ? [...ok, ...review] : ok;
      const mapItem = transformProductForSmartApi;
      for (let i = 0; i < toImport.length; i += 10) {
        const batch = toImport.slice(i, i + 10).map(mapItem);
        const { status, data } = await importBatch(cookie, batch);
        const good = (data.results || []).filter(x => x.success).length;
        imported += good; importErrors += batch.length - good;
        console.log(`import lot ${i / 10 + 1}: ${good}/${batch.length} (HTTP ${status})`);
        if (status === 401 || status === 403) { console.log('⚠ session admin expirée — reconnecte-toi sur /admin'); break; }
        await jitter(1000, 2000);
      }
    }
  }

  // 5. Rapport
  const report = { at: new Date().toISOString(), target, counts: { scraped: results.filter(r => r.ok).length, failed: failed.length, ok: ok.length, review: review.length, rejected: rejected.length, imported, importErrors }, results: results.map(r => ({ url: r.url, name: r.name, ok: r.ok, status: r.filterStatus, reason: r.filterReason })) };
  fs.writeFileSync(path.join(OUT, 'rapport.json'), JSON.stringify(report, null, 1));
  console.log(`\nrapport → ${path.join(OUT, 'rapport.json')}`);
})().catch(e => { console.error('fatal:', e.message); process.exit(1); });
