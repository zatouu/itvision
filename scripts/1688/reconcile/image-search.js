const fs = require('fs');
const path = require('path');
const { connect, sleep, jitter } = require('../lib/cdp');

const IMAGE_SEARCH_HOME = 'https://s.1688.com/youyuan/index.htm?tab=imageSearch';
const RESULT_CARD_SELECTOR = '[data-renderkey][data-aplus-report]';

function parseChineseCount(raw) {
  const m = String(raw || '').match(/([0-9]+(?:\.[0-9]+)?)(万)?/);
  if (!m) return null;
  return Math.round(parseFloat(m[1]) * (m[2] ? 10000 : 1));
}

function normalizeCandidate(raw, index) {
  const priceCny = raw.priceText ? parseFloat(raw.priceText) : null;
  const moq = raw.moqText ? parseInt(raw.moqText, 10) : null;
  return {
    rank: index + 1,
    offerId: raw.offerId,
    offerUrl: raw.offerId ? `https://detail.1688.com/offer/${raw.offerId}.html` : null,
    title: raw.title || null,
    priceCny: Number.isFinite(priceCny) ? priceCny : null,
    moq: Number.isFinite(moq) ? moq : null,
    salesCount: parseChineseCount(raw.salesText),
    salesText: raw.salesText || null,
    shopName: raw.shopName || null,
    imageUrl: raw.imageUrl || null,
    visualScore: raw.visualScore,
    normalizationScore: raw.normalizationScore,
    cropBox: raw.cropBox || null,
    rawText: raw.rawText || null,
  };
}

function extractImageSearchCardsInPage() {
  const norm = (value) => String(value || '').replace(/\s+/g, ' ').trim();
  const textOf = (root, selector) => {
    const el = root.querySelector(selector);
    return el ? norm(el.innerText || el.textContent) : '';
  };
  const metric = (report, key) => {
    const m = String(report || '').match(new RegExp(key + '[^0-9]{0,24}([0-9]+(?:\\.[0-9]+)?)'));
    return m ? Number(m[1]) : null;
  };
  const cards = Array.from(document.querySelectorAll('[data-renderkey][data-aplus-report]'));
  const seen = new Set();
  return cards.map((el) => {
    const report = el.getAttribute('data-aplus-report') || '';
    const renderKey = el.getAttribute('data-renderkey') || '';
    const offerId = (report.match(/object_id@(\d+)/) || [])[1]
      || (renderKey.match(/_(\d{9,})(?:_|$)/) || [])[1]
      || null;
    if (!offerId || seen.has(offerId)) return null;
    seen.add(offerId);
    const rawText = norm(el.innerText);
    const priceText = (rawText.match(/¥\s*([0-9]+(?:\.[0-9]+)?)/) || [])[1] || null;
    const moqText = (rawText.match(/([0-9]+)\s*件起批/) || [])[1] || null;
    const salesText = (rawText.match(/([0-9]+(?:\.[0-9]+)?万?\+件)/) || [])[1] || null;
    const img = el.querySelector('img[class*="mainImg--"]') || el.querySelector('img');
    return {
      offerId,
      title: textOf(el, '[class*="titleText--"]') || null,
      priceText,
      moqText,
      salesText,
      shopName: textOf(el, '[class*="shopName--"]') || null,
      imageUrl: img && img.src ? img.src.replace(/^\/\//, 'https://') : null,
      visualScore: metric(report, 'upSimScore') || metric(report, 'cosScore'),
      normalizationScore: metric(report, 'normalizationScore'),
      cropBox: (report.match(/cropssd_region:([0-9_]+)/) || [])[1] || null,
      rawText: rawText.slice(0, 500),
    };
  }).filter(Boolean);
}

async function waitOutCaptcha(page) {
  for (let i = 0; i < 72; i++) {
    const title = await page.title().catch(() => '');
    if (!/CAPTCHA|punish|_____tmd_____/i.test(title)) return true;
    if (i === 0) console.log('   CAPTCHA — glisse le curseur dans le Chrome debug, reprise automatique (5 min max)…');
    await sleep(5000);
  }
  return false;
}

async function clickImageSearchButton(page) {
  return page.evaluate(() => {
    const exact = (el) => String(el.innerText || el.textContent || '').replace(/\s+/g, '') === '搜索图片';
    const candidates = Array.from(document.querySelectorAll('button,[role="button"],div,span'))
      .filter((el) => exact(el) && (el.offsetWidth || el.offsetHeight));
    if (!candidates.length) return false;
    candidates[candidates.length - 1].click();
    return true;
  });
}

async function waitForResultCards(page, timeoutMs) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const count = await page.locator(RESULT_CARD_SELECTOR).count().catch(() => 0);
    if (count > 0) return count;
    await sleep(900);
  }
  return 0;
}

async function readCards(page) {
  const raw = await page.evaluate(extractImageSearchCardsInPage);
  const deduped = [];
  const seen = new Set();
  for (const item of raw) {
    if (!item.offerId || seen.has(item.offerId)) continue;
    seen.add(item.offerId);
    deduped.push(normalizeCandidate(item, deduped.length));
  }
  return deduped;
}

async function searchImageByFile(context, imagePath, options = {}) {
  const limit = Number(options.limit || 0);
  const timeoutMs = Number(options.timeoutMs || 30000);
  const keepOpen = !!options.keepOpen;
  const page = await context.newPage();
  const started = Date.now();
  try {
    if (options.imageId) {
      const target = `${IMAGE_SEARCH_HOME}&imageId=${encodeURIComponent(options.imageId)}&imageIdList=${encodeURIComponent(options.imageId)}`;
      await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 60000 });
    } else {
      if (!imagePath || !fs.existsSync(imagePath)) throw new Error(`image introuvable: ${imagePath || '(absente)'}`);
      await page.goto(IMAGE_SEARCH_HOME, { waitUntil: 'domcontentloaded', timeout: 60000 });
      if (!(await waitOutCaptcha(page))) throw new Error('captcha non résolu');
      await page.waitForSelector('#img-search-upload', { timeout: 20000 });
      await page.setInputFiles('#img-search-upload', path.resolve(imagePath));
      await page.waitForFunction(() => (document.body.innerText || '').includes('已上传'), null, { timeout: 20000 });
      await sleep(1200);
      if (!(await clickImageSearchButton(page))) throw new Error('bouton « 搜索图片 » introuvable après upload');
    }
    if (!(await waitOutCaptcha(page))) throw new Error('captcha non résolu');
    const found = await waitForResultCards(page, timeoutMs);
    if (found > 0) await sleep(1800);
    const allCandidates = await readCards(page);
    const candidates = limit > 0 ? allCandidates.slice(0, limit) : allCandidates;
    const url = new URL(page.url());
    if (options.screenshotPath) {
      await page.screenshot({ path: options.screenshotPath, fullPage: false }).catch(() => {});
    }
    return {
      ok: candidates.length > 0,
      imageId: url.searchParams.get('imageId') || options.imageId || null,
      searchUrl: page.url(),
      totalCandidates: allCandidates.length,
      candidates,
      elapsedMs: Date.now() - started,
      page: keepOpen ? page : null,
    };
  } catch (error) {
    if (!keepOpen) await page.close().catch(() => {});
    throw error;
  } finally {
    if (!keepOpen) {
      await sleep(300);
      await page.close().catch(() => {});
    }
  }
}

function parseArgs(argv) {
  const positional = [];
  const options = {};
  const booleanFlags = new Set(['--help', '--keep-open', '--no-screenshot']);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    if (booleanFlags.has(arg)) {
      options[arg.slice(2)] = true;
    } else {
      options[arg.slice(2)] = argv[++i];
    }
  }
  return { positional, options };
}

function usage() {
  console.log(`Usage:
  node scripts/1688/reconcile/image-search.js <image> [options]

Options:
  --limit N           nombre maximum de candidats conservés
  --out <dir>         dossier du rapport (défaut: data/scrape-1688/reconcile-prototype/<horodatage>)
  --image-id <id>     réutilise une recherche image déjà uploadée, sans nouvel upload
  --expect-offer <id> échoue si l'offre attendue n'est pas dans les candidats
  --keep-open         conserve l'onglet ouvert pour inspection manuelle
  --no-screenshot     ne sauvegarde pas la capture d'écran`);
}

async function main() {
  const { positional, options } = parseArgs(process.argv.slice(2));
  if (options.help || (!positional[0] && !options['image-id'])) {
    usage();
    process.exit(options.help ? 0 : 1);
  }
  const imagePath = positional[0] ? path.resolve(positional[0]) : null;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
  const outDir = path.resolve(options.out || path.join(__dirname, '..', '..', '..', 'data', 'scrape-1688', 'reconcile-prototype', stamp));
  fs.mkdirSync(outDir, { recursive: true });
  const limit = Number(options.limit || 0);
  const screenshotPath = options['no-screenshot'] ? null : path.join(outDir, 'screenshot.png');
  const { browser, context } = await connect();
  let result;
  try {
    result = await searchImageByFile(context, imagePath, {
      imageId: options['image-id'],
      limit,
      keepOpen: !!options['keep-open'],
      screenshotPath,
    });
  } finally {
    await browser.close().catch(() => {});
  }
  const report = {
    generatedAt: new Date().toISOString(),
    sourceImage: imagePath,
    imageId: result.imageId,
    searchUrl: result.searchUrl,
    elapsedMs: result.elapsedMs,
    totalCandidates: result.totalCandidates,
    candidates: result.candidates,
  };
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 1));
  console.log(`imageId ${result.imageId || 'inconnu'} — ${result.totalCandidates} offres candidates en ${Math.round(result.elapsedMs / 1000)} s`);
  for (const candidate of result.candidates.slice(0, 8)) {
    console.log(`  ${candidate.rank}. ¥${candidate.priceCny ?? '?'} · MOQ ${candidate.moq ?? '?'} · score ${candidate.visualScore ?? '?'} · ${candidate.title} · ${candidate.shopName} · ${candidate.offerId}`);
  }
  console.log(`rapport → ${path.join(outDir, 'report.json')}`);
  if (options['expect-offer']) {
    const hit = result.candidates.find((candidate) => candidate.offerId === String(options['expect-offer']));
    if (!hit) {
      console.error(`offre attendue absente: ${options['expect-offer']}`);
      process.exit(2);
    }
    console.log(`offre attendue trouvée au rang ${hit.rank}: ${hit.offerUrl}`);
  }
  if (!result.ok) process.exit(2);
  await jitter(1000, 2000);
}

if (require.main === module) {
  main().catch((error) => {
    console.error('fatal:', error.message || error);
    process.exit(1);
  });
}

module.exports = {
  searchImageByFile,
  extractImageSearchCardsInPage,
  normalizeCandidate,
  parseChineseCount,
};
