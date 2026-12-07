/**
 * Démon local de sourcing — exécute les jobs créés depuis /admin/sourcing.
 *
 *   npm run scrape:daemon
 *
 * Prérequis : Chrome lancé avec --remote-debugging-port=9222 (profil dédié), connecté
 * à 1688.com/Alibaba et à itvisionplus.sn/admin. Le démon interroge la file toutes les
 * 30 s et travaille en arrière-plan ; le CAPTCHA éventuel se résout dans le Chrome debug.
 * Authentification : la session admin du Chrome (Bearer) — aucun secret à copier.
 */
const fs = require('fs');
const path = require('path');
const { connect, adminCookie, jitter, sleep } = require('./lib/cdp');
const { extractOffer, searchOffers, searchAlibaba } = require('./lib/extract-offer');
const { classify } = require('./lib/filter');
const { transformProductForSmartApi } = require('./lib/transform');

const BASE = (process.env.SCRAPE_BASE || 'https://itvisionplus.sn').replace(/\/$/, '');

// Session admin lue dans le Chrome au démarrage — sert pour la file ET pour l'import.
let TOKEN = null;

async function api(method, body) {
  const res = await fetch(`${BASE}/api/internal/scrape-jobs`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + TOKEN },
    body: body ? JSON.stringify(body) : undefined,
    // Timeout obligatoire : une connexion figee (reboot serveur, reseau coupe
    // au milieu d'un poll) bloquerait la boucle pour toujours sans ce signal —
    // process vivant mais zombie, invisible pour tout watchdog de processus.
    signal: AbortSignal.timeout(20000),
  });
  return res.json().catch(() => ({}));
}

async function report(id, patch) {
  await api('PATCH', { id, ...patch }).catch(() => {});
}

async function importBatch(token, items) {
  const res = await fetch(`${BASE}/api/admin/products/smart-import`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ products: items, options: { autoPublish: false } }),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, results: data.results || [] };
}

async function runJob(context, job) {
  const progress = { found: 0, scraped: 0, ok: 0, review: 0, rejected: 0, failed: 0, imported: 0 };
  await report(job._id, { progress, status: 'running' });
  try {
    const directUrls = Array.isArray(job.urls) ? job.urls.filter(u => /^https?:/.test(u)) : [];
    const urls = directUrls.length > 0
      ? directUrls.slice(0, job.limit || 30)
      : (await (job.platform === '1688' ? searchOffers : searchAlibaba)(context, job.keywords, 1)).slice(0, job.limit || 10);
    progress.found = urls.length;
    await report(job._id, { progress });

    const products = [];
    for (const url of urls) {
      const r = await extractOffer(context, url);
      progress.scraped += 1;
      if (r.ok) {
        const c = classify(r);
        if (c.status === 'ok') progress.ok += 1;
        else if (c.status === 'review') progress.review += 1;
        else progress.rejected += 1;
        if (c.status === 'ok' || (c.status === 'review' && job.includeReview)) products.push({ r, mixed: c.status === 'review' });
      } else progress.failed += 1;
      progress.currentLabel = String(r.name || '').slice(0, 60);
      await report(job._id, { progress });
      await jitter(2000, 4000);
    }

    // Import par lots de 10 (brouillons) — token admin du même Chrome
    const productIds = [];
    if (products.length > 0) {
      const token = TOKEN;
      if (!token) {
        await report(job._id, { status: 'error', error: 'Pas de session admin dans le Chrome debug — connecte-toi à ' + BASE + '/admin', progress });
        return;
      }
      for (let i = 0; i < products.length; i += 10) {
        const batch = products.slice(i, i + 10).map(p => transformProductForSmartApi(p.r));
        const { status, results } = await importBatch(token, batch);
        if (status === 401 || status === 403) {
          await report(job._id, { status: 'error', error: `Import refusé (HTTP ${status}) — session admin expirée`, progress });
          return;
        }
        for (const x of results) if (x.success && x.productId) productIds.push(x.productId);
        progress.imported += results.filter(x => x.success).length;
        await report(job._id, { progress });
        await jitter(1000, 2000);
      }
    }
    await report(job._id, { status: 'done', progress, productIds });
    console.log(`[job] ${job.keywords} terminé — ${progress.imported} importés, ${progress.rejected} rejetés, ${progress.failed} échecs`);
  } catch (e) {
    await report(job._id, { status: 'error', error: String(e.message || e).slice(0, 300), progress });
  }
}

(async () => {
  const probe = await connect();
  TOKEN = await adminCookie(probe.context, BASE).catch(() => null);
  await probe.browser.close().catch(() => {});
  if (!TOKEN) {
    console.error('Pas de session admin dans le Chrome debug — connecte-toi à ' + BASE + '/admin puis relance le démon.');
    process.exit(1);
  }
  console.log('session admin trouvée — démon sourcing démarré, file sur ' + BASE + ', poll 30 s. Ctrl+C pour arrêter.');
  for (;;) {
    try {
      const { job } = await api('GET');
      if (job) {
        console.log(`[job] ${job.platform}:${job.keywords} (limite ${job.limit})`);
        const { browser, context } = await connect();
        await runJob(context, job);
        await browser.close().catch(() => {});
      }
    } catch (e) {
      console.error('poll erreur:', String(e.message || e).slice(0, 120));
    }
    await sleep(30000);
  }
})();
