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
    await sleep(3000);
    // Injection idempotente (garde interne au script), puis extraction complète
    await page.evaluate(source);
    const data = await page.evaluate(() => window.itVisionScrape ? window.itVisionScrape() : null);
    if (!data) return { url, ok: false, error: 'itVisionScrape absent après injection' };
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
    await sleep(3500);
    return await page.evaluate(walkOfferLinks);
  } catch { return []; } finally { await page.close().catch(() => {}); }
}

/** Parcours récursif des shadow roots : les listes boutique sont en web components. */
function walkOfferLinks() {
  const out = new Set();
  const walk = (root) => {
    const all = root.querySelectorAll('a[href]');
    for (const a of all) {
      const m = (a.href || '').match(/(?:detail\.)?1688\.com\/offer\/(\d+)\.html/);
      if (m) out.add(`https://detail.1688.com/offer/${m[1]}.html`);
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

module.exports = { extractOffer, shopOfferLinksOnPage, walkOfferLinks };
