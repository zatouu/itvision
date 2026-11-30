/**
 * Extraction d'une offre 1688 : injection de extension/content.js dans la page réelle,
 * puis appel de window.itVisionScrape — un seul extracteur pour l'extension et le pipeline.
 */
const fs = require('fs');
const path = require('path');
const { sleep } = require('./cdp');

const CONTENT_JS = path.join(__dirname, '..', '..', '..', 'extension', 'content.js');
let source = null;

async function extractOffer(context, url) {
  if (!source) source = fs.readFileSync(CONTENT_JS, 'utf8');
  const page = await context.newPage();
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    if (!(await waitOutCaptcha(page))) return { url, ok: false, error: 'captcha non résolu' };
    await sleep(3000);
    // Injection idempotente (garde interne au script), puis extraction complète
    await page.evaluate(source);
    const data = await page.evaluate(() => window.itVisionScrape ? window.itVisionScrape() : null);
    if (!data) return { url, ok: false, error: 'itVisionScrape absent après injection' };
    // Repli prix Alibaba : tarifs en paliers (« 54,24 MAD 1-99 pièces ») non couverts par
    // l'extracteur — on prend le 1er palier trouvé + la devise ISO (conversion côté serveur).
    if (!(data.price1688 > 0)) {
      const fb = await page.evaluate(() => {
        for (const el of document.querySelectorAll('[class*="price" i]')) {
          const t = (el.textContent || '');
          const m = t.match(/(\d[\d\s.,]*?\d)\s*(MAD|USD|EUR|CNY|GBP|XOF|FCFA|Dh|US\$|\$|€)/i);
          if (!m) continue;
          const num = parseFloat(m[1].replace(/\s/g, '').replace(',', '.'));
          if (!(num > 0)) continue;
          let cur = m[2].toUpperCase();
          if (cur.indexOf('$') >= 0) cur = 'USD';
          else if (cur === '€') cur = 'EUR';
          else if (cur === 'FCFA') cur = 'XOF';
          else if (cur === 'DH') cur = 'MAD';
          return { price: num, currency: cur };
        }
        return null;
      }).catch(() => null);
      if (fb) {
        data.price1688 = fb.price;
        data.price1688Currency = fb.currency;
      }
    }
    const images = (data.gallery || []).length;
    const variants = (data.variantGroups || []).reduce((n, g) => n + (g.variants || []).length, 0);
    return { url, ok: images >= 3 && !!(data.price1688 > 0), ...data, imagesCount: images, variantsCount: variants };
  } catch (e) {
    return { url, ok: false, error: String(e.message || e).slice(0, 200) };
  } finally {
    await page.close().catch(() => {});
  }
}

/** Liens d'offres recommandées de la même boutique (snowball) — extraction légère. */
async function shopOfferLinksOnPage(context, url) {
  const page = await context.newPage();
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    if (!(await waitOutCaptcha(page))) return [];
    await sleep(3500);
    // scroll pour déclencher le lazy-load
    for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 1200).catch(() => {}); await sleep(700); }
    // le contenu boutique est souvent dans des iframes cross-origin (xstore…) :
    // inaccessible au DOM principal mais visible pour Playwright — on agrège toutes les frames
    const all = new Set();
    for (const frame of page.frames()) {
      for (const u of await frame.evaluate(walkOfferLinks).catch(() => [])) all.add(u);
    }
    return Array.from(all);
  } catch { return []; } finally { await page.close().catch(() => {}); }
}

/** CAPTCHA intermittent de 1688 : attend que l'utilisateur glisse le curseur dans le Chrome debug. */
async function waitOutCaptcha(page) {
  for (let i = 0; i < 72; i++) {
    const title = await page.title().catch(() => '');
    if (!/CAPTCHA|punish|_____tmd_____/i.test(title)) return true;
    if (i === 0) console.log('   ⚠ CAPTCHA — glisse le curseur dans le Chrome debug, reprise automatique (5 min max)…');
    await sleep(5000);
  }
  console.log('   ✗ CAPTCHA non résolu en 5 minutes');
  return false;
}

/** Parcours récursif des shadow roots : les listes boutique sont en web components. */
function walkOfferLinks() {
  const out = new Set();
  const walk = (root) => {
    const all = root.querySelectorAll('a[href]');
    for (const a of all) {
      const m = (a.href || '').match(/(?:detail\.)?1688\.com\/offer\/(\d+)\.html/);
      if (m) out.add(`https://detail.1688.com/offer/${m[1]}.html`);
      // Alibaba : liens /product-detail/<slug>_<id>.html — on garde le href d'origine sans paramètres
      if (!m && /alibaba\.com\/product-detail\//.test(a.href || '')) out.add(a.href.split('?')[0]);
    }
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) walk(el.shadowRoot);
    }
  };
  walk(document);
  for (const f of document.querySelectorAll('iframe')) {
    try { if (f.contentDocument) walk(f.contentDocument); } catch { /* cross-origin */ }
  }
  return Array.from(out);
}

/** Recherche 1688 par mots-clés — ciblage automatique des produits par catégorie.
 *  Les pages s.1688.com sont moins protégées que les catalogues boutique. */
async function searchOffers(context, keywords, pages) {
  const all = new Set();
  for (let pg = 1; pg <= (pages || 1); pg++) {
    const page = await context.newPage();
    try {
      const url = 'https://s.1688.com/selloffer/offer_search.htm?keywords=' + encodeURIComponent(keywords) + '&beginPage=' + pg;
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      if (!(await waitOutCaptcha(page))) continue;
      await sleep(3500);
      for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 1200).catch(() => {}); await sleep(700); }
      for (const frame of page.frames()) {
        for (const u of await frame.evaluate(walkOfferLinks).catch(() => [])) all.add(u);
      }
    } catch { /* page ignorée */ } finally { await page.close().catch(() => {}); }
    await sleep(1500);
  }
  return Array.from(all);
}

/** Recherche Alibaba — résultats dans la langue du navigateur (français si le Chrome est en français). */
async function searchAlibaba(context, keywords, pages) {
  const all = new Set();
  for (let pg = 1; pg <= (pages || 1); pg++) {
    const page = await context.newPage();
    try {
      const url = 'https://www.alibaba.com/trade/search?SearchText=' + encodeURIComponent(keywords) + '&page=' + pg;
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      if (!(await waitOutCaptcha(page))) continue;
      await sleep(3500);
      for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 1200).catch(() => {}); await sleep(700); }
      for (const frame of page.frames()) {
        for (const u of await frame.evaluate(walkOfferLinks).catch(() => [])) {
          if (/alibaba\.com\/product-detail\//.test(u)) all.add(u);
        }
      }
    } catch { /* page ignorée */ } finally { await page.close().catch(() => {}); }
    await sleep(1500);
  }
  return Array.from(all);
}

module.exports = { extractOffer, shopOfferLinksOnPage, walkOfferLinks, searchOffers, searchAlibaba };
