const fs = require('fs');
const path = require('path');
const { connect, adminCookie, sleep, jitter } = require('../lib/cdp');
const { searchImageByFile } = require('./image-search');

const VIDEO_RE = /\.(?:mp4|webm|ogg|ogv|mov|m4v|m3u8)(?:[?#]|$)|(?:cloud\.video\.taobao\.com|video\.aliexpress-media\.com|video\.alibaba\.com)\/play\//i;
const IMPORTED_PLATFORMS = new Set(['alibaba', 'aliexpress']);

function isVideoUrl(url) {
  return VIDEO_RE.test(String(url || '')) || /(?:youtu\.be|youtube(?:-nocookie)?\.com)\//i.test(String(url || ''));
}

function firstProductImage(product) {
  const media = [product.image, ...(Array.isArray(product.gallery) ? product.gallery : [])];
  return media.find((url) => typeof url === 'string' && url.length > 0 && !isVideoUrl(url)) || null;
}

function absoluteUrl(url, base) {
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('//')) return `https:${url}`;
  return new URL(url, `${base}/`).href;
}

async function fetchProducts(cookie, base) {
  const all = [];
  let total = Infinity;
  for (let skip = 0; skip < total; skip += 100) {
    const res = await fetch(`${base}/api/products?limit=100&skip=${skip}`, {
      headers: { Authorization: `Bearer ${cookie}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(`API produits HTTP ${res.status}`);
    total = Number(data.total || 0);
    all.push(...(data.items || []));
    if ((data.items || []).length === 0) break;
  }
  return all;
}

function selectProducts(products, options) {
  const requestedIds = String(options.ids || '').split(',').map((id) => id.trim()).filter(Boolean);
  if (requestedIds.length) {
    const byId = new Map(products.map((product) => [String(product._id), product]));
    return requestedIds.map((id) => byId.get(id)).filter(Boolean);
  }
  let eligible = products.filter((product) => IMPORTED_PLATFORMS.has(product.sourcing?.platform) && firstProductImage(product));
  if (options.platform) eligible = eligible.filter((product) => product.sourcing?.platform === options.platform);
  if (options['published-only']) eligible = eligible.filter((product) => product.isPublished);
  const count = Math.min(Number(options.count || 5), eligible.length);
  if (options.strategy === 'first' || count >= eligible.length) return eligible.slice(0, count);
  const picked = [];
  const used = new Set();
  for (let i = 0; i < count; i++) {
    let index = count === 1 ? 0 : Math.round((i * (eligible.length - 1)) / (count - 1));
    while (used.has(index) && index + 1 < eligible.length) index += 1;
    used.add(index);
    picked.push(eligible[index]);
  }
  return picked.filter(Boolean);
}

function sniffImageMime(buffer, fallback) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buffer.length >= 12 && /^ftyp(avif|avis)/.test(buffer.toString('ascii', 4, 12))) return 'image/avif';
  if (buffer.length >= 6 && /^GIF8[79]a/.test(buffer.toString('ascii', 0, 6))) return 'image/gif';
  if (buffer.length >= 2 && buffer.toString('ascii', 0, 2) === 'BM') return 'image/bmp';
  return fallback && fallback.startsWith('image/') ? fallback : 'application/octet-stream';
}

async function downloadAndConvertImage(context, url, outPath) {
  const res = await fetch(url, {
    headers: {
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
      referer: 'https://ddm.sn/',
    },
  });
  if (!res.ok) throw new Error(`image HTTP ${res.status}`);
  const headerMime = (res.headers.get('content-type') || 'application/octet-stream').split(';')[0].trim();
  const input = Buffer.from(await res.arrayBuffer());
  const mime = sniffImageMime(input, headerMime);
  if (!input.length) throw new Error('image vide');
  if (input.length > 8 * 1024 * 1024) throw new Error(`image trop lourde (${Math.round(input.length / 1024 / 1024)} Mo)`);
  const page = await context.newPage();
  try {
    const converted = await page.evaluate(async ({ base64, mimeType, maxDim }) => {
      const img = new Image();
      img.src = `data:${mimeType};base64,${base64}`;
      await img.decode();
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      const width = Math.max(1, Math.round(img.naturalWidth * scale));
      const height = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      return {
        dataUrl: canvas.toDataURL('image/jpeg', 0.88),
        width: img.naturalWidth,
        height: img.naturalHeight,
        outputWidth: width,
        outputHeight: height,
      };
    }, { base64: input.toString('base64'), mimeType: mime, maxDim: 1200 });
    const base64 = converted.dataUrl.split(',')[1];
    fs.writeFileSync(outPath, Buffer.from(base64, 'base64'));
    return {
      sourceUrl: url,
      sourceMime: mime,
      sourceBytes: input.length,
      width: converted.width,
      height: converted.height,
      outputWidth: converted.outputWidth,
      outputHeight: converted.outputHeight,
      outputBytes: fs.statSync(outPath).size,
    };
  } finally {
    await page.close().catch(() => {});
  }
}

function median(values) {
  const nums = values.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (!nums.length) return null;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

function summarizeCandidates(product, candidates) {
  const priced = candidates.filter((candidate) => Number.isFinite(candidate.priceCny) && candidate.priceCny > 0);
  const bestVisual = [...candidates].sort((a, b) => (b.visualScore || 0) - (a.visualScore || 0))[0] || null;
  const lowest = [...priced].sort((a, b) => a.priceCny - b.priceCny)[0] || null;
  const medianPrice = median(priced.map((candidate) => candidate.priceCny));
  const current = Number(product.price1688) || null;
  const reference = bestVisual && Number.isFinite(bestVisual.priceCny) ? bestVisual.priceCny : null;
  const warnings = ['le prix carte 1688 est le prix minimum affiché, souvent une variante — à confirmer sur la fiche'];
  if (reference && current && reference < current * 0.45) warnings.push('écart très fort vers le bas : possible accessoire, acompte ou variante non équivalente');
  if (bestVisual && (bestVisual.visualScore || 0) < 0.65) warnings.push('score visuel faible : pas de candidat convaincant');
  const score = bestVisual?.visualScore || 0;
  return {
    candidateCount: candidates.length,
    visualConfidence: score >= 0.9 ? 'fort' : score >= 0.7 ? 'à vérifier' : 'faible',
    bestVisualOfferId: bestVisual?.offerId || null,
    bestVisualTitle: bestVisual?.title || null,
    bestVisualShopName: bestVisual?.shopName || null,
    bestVisualPriceCny: bestVisual?.priceCny ?? null,
    bestVisualScore: bestVisual?.visualScore ?? null,
    lowestPriceOfferId: lowest?.offerId || null,
    lowestPriceTitle: lowest?.title || null,
    lowestPriceCny: lowest?.priceCny ?? null,
    medianPriceCny: medianPrice,
    deltaBestVisualVsCurrentPct: reference && current ? Math.round(((reference - current) / current) * 1000) / 10 : null,
    warnings,
  };
}

function productSnapshot(product, base) {
  const image = firstProductImage(product);
  return {
    id: String(product._id),
    name: product.name,
    platform: product.sourcing?.platform || null,
    sourceUrl: product.sourcing?.productUrl || null,
    sourceExternalId: product.sourcing?.externalId || null,
    image: image ? absoluteUrl(image, base) : null,
    priceFcfa: product.price ?? null,
    price1688: product.price1688 ?? null,
    price1688Currency: product.price1688Currency || null,
    sourcePrice: product.sourcing?.sourcePrice ?? null,
    sourceCurrency: product.sourcing?.sourceCurrency || null,
    inlandTransportCny: product.sourcing?.inlandTransportCny ?? null,
    isPublished: !!product.isPublished,
  };
}

function markdownReport(report) {
  const lines = [
    '# Échantillon réconciliation 1688',
    '',
    `Généré le ${report.generatedAt} — ${report.summary.success}/${report.summary.selected} recherches abouties.`,
    '',
  ];
  for (const entry of report.entries) {
    lines.push(`## ${entry.product.name}`);
    lines.push('');
    lines.push(`- Produit: ${entry.product.id} · ${entry.product.platform} · ${entry.product.sourceUrl || 'sans URL source'}`);
    lines.push(`- Prix actuel: ¥${entry.product.price1688 ?? '?'} · vente ${entry.product.priceFcfa ?? '?'} FCFA`);
    if (entry.error) {
      lines.push(`- Erreur: ${entry.error}`);
      lines.push('');
      continue;
    }
    lines.push(`- Recherche: imageId ${entry.search.imageId} · ${entry.search.totalCandidates} candidats · ${entry.search.searchUrl}`);
    lines.push(`- Meilleur candidat visuel (${entry.analysis.visualConfidence}): ${entry.analysis.bestVisualTitle || '?'} — ¥${entry.analysis.bestVisualPriceCny ?? '?'} · score ${entry.analysis.bestVisualScore ?? '?'} · ${entry.analysis.bestVisualShopName || '?'} · offre ${entry.analysis.bestVisualOfferId || '?'}`);
    lines.push(`- Lecture prix: médiane ¥${entry.analysis.medianPriceCny ?? '?'} · plus bas ¥${entry.analysis.lowestPriceCny ?? '?'} · écart meilleur visuel / actuel ${entry.analysis.deltaBestVisualVsCurrentPct ?? '?'} %`);
    for (const warning of entry.analysis.warnings) lines.push(`- ⚠ ${warning}`);
    lines.push('');
    lines.push('| Rang 1688 | Prix ¥ | MOQ | Score | Titre | Vendeur | Offre |');
    lines.push('|---:|---:|---:|---:|---|---|---|');
    const tableRows = [...entry.candidates].sort((a, b) => (b.visualScore || 0) - (a.visualScore || 0)).slice(0, 8);
    for (const candidate of tableRows) {
      lines.push(`| ${candidate.rank} | ${candidate.priceCny ?? '?'} | ${candidate.moq ?? '?'} | ${candidate.visualScore ?? '?'} | ${String(candidate.title || '').replace(/\|/g, ' ')} | ${String(candidate.shopName || '').replace(/\|/g, ' ')} | ${candidate.offerId} |`);
    }
    lines.push('');
  }
  return `${lines.join('\n')}\n`;
}

function parseArgs(argv) {
  const positional = [];
  const options = {};
  const booleanFlags = new Set(['--help', '--published-only']);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    if (booleanFlags.has(arg)) options[arg.slice(2)] = true;
    else options[arg.slice(2)] = argv[++i];
  }
  return { positional, options };
}

function usage() {
  console.log(`Usage:
  node scripts/1688/reconcile/sample.js [options]

Options:
  --count N              nombre de produits échantillonnés (défaut 5)
  --limit N              candidats conservés par produit (défaut 60)
  --strategy first|spread first = premiers produits, spread = échantillon réparti (défaut spread)
  --ids id1,id2          force une liste de produits Mongo
  --platform alibaba|aliexpress
  --published-only       ignore les brouillons / produits non publiés
  --base <url>           base DDM (défaut https://ddm.sn)
  --out <dir>            dossier de sortie`);
}

function writeReports(outDir, report) {
  fs.writeFileSync(path.join(outDir, 'sample-report.json'), JSON.stringify(report, null, 1));
  fs.writeFileSync(path.join(outDir, 'sample-report.md'), markdownReport(report));
}

async function main() {
  const { options } = parseArgs(process.argv.slice(2));
  if (options.help) {
    usage();
    return;
  }
  const base = String(options.base || 'https://ddm.sn').replace(/\/$/, '');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
  const outDir = path.resolve(options.out || path.join(__dirname, '..', '..', '..', 'data', 'scrape-1688', 'reconcile-sample', stamp));
  const imagesDir = path.join(outDir, 'images');
  fs.mkdirSync(imagesDir, { recursive: true });
  const { browser, context } = await connect();
  const report = {
    generatedAt: new Date().toISOString(),
    base,
    options: {
      count: Number(options.count || 5),
      limit: Number(options.limit || 60),
      strategy: options.strategy || 'spread',
      platform: options.platform || null,
      publishedOnly: !!options['published-only'],
      ids: options.ids || null,
    },
    summary: { selected: 0, success: 0, failed: 0 },
    entries: [],
  };
  try {
    const cookie = await adminCookie(context, base).catch(() => null);
    if (!cookie) throw new Error(`pas de cookie admin pour ${base} dans le Chrome debug`);
    const products = await fetchProducts(cookie, base);
    const selected = selectProducts(products, options);
    report.summary.selected = selected.length;
    console.log(`${products.length} produits catalogues — ${selected.length} produits échantillonnés`);
    for (const [index, product] of selected.entries()) {
      const snapshot = productSnapshot(product, base);
      const entry = { product: snapshot };
      report.entries.push(entry);
      console.log(`[${index + 1}/${selected.length}] ${snapshot.name}`);
      try {
        if (!snapshot.image) throw new Error('aucune image produit non vidéo');
        const imagePath = path.join(imagesDir, `${snapshot.id}.jpg`);
        entry.imageConversion = await downloadAndConvertImage(context, snapshot.image, imagePath);
        if (index > 0) await jitter(2500, 4500);
        const search = await searchImageByFile(context, imagePath, {
          limit: Number(options.limit || 60),
          screenshotPath: path.join(imagesDir, `${snapshot.id}-search.png`),
        });
        entry.search = {
          imageId: search.imageId,
          searchUrl: search.searchUrl,
          totalCandidates: search.totalCandidates,
          elapsedMs: search.elapsedMs,
        };
        entry.candidates = search.candidates;
        entry.analysis = summarizeCandidates(snapshot, search.candidates);
        report.summary.success += 1;
        console.log(`  → ${search.totalCandidates} candidats, meilleur visuel ¥${entry.analysis.bestVisualPriceCny ?? '?'} (score ${entry.analysis.bestVisualScore ?? '?'})`);
      } catch (error) {
        entry.error = String(error.message || error);
        report.summary.failed += 1;
        console.log(`  → erreur: ${entry.error}`);
      }
      writeReports(outDir, report);
      await sleep(500);
    }
  } finally {
    await browser.close().catch(() => {});
  }
  report.generatedAt = new Date().toISOString();
  writeReports(outDir, report);
  console.log(`terminé: ${report.summary.success}/${report.summary.selected} réussies, ${report.summary.failed} erreurs`);
  console.log(`rapport → ${path.join(outDir, 'sample-report.md')}`);
  if (report.summary.success === 0) process.exit(2);
}

if (require.main === module) {
  main().catch((error) => {
    console.error('fatal:', error.message || error);
    process.exit(1);
  });
}

module.exports = {
  firstProductImage,
  selectProducts,
  summarizeCandidates,
  downloadAndConvertImage,
  fetchProducts,
  productSnapshot,
  IMPORTED_PLATFORMS,
};
