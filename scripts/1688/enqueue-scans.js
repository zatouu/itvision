/**
 * Enfile des scans Alibaba en lot depuis un fichier texte (un mot-clé par ligne).
 *
 *   node scripts/1688/enqueue-scans.js mots-cles.txt [--limit 8]
 *
 * Prérequis : Chrome debug (9222) connecté à itvisionplus.sn/admin.
 * Les lignes vides et celles commençant par # sont ignorées.
 * Le daemon les traite en séquence (~5-8 min chacun — 50 scans ≈ 5 h, à lancer la nuit).
 */
const fs = require('fs');
const { connect, adminCookie } = require('./lib/cdp');

const file = process.argv[2];
if (!file) {
  console.error('usage: node scripts/1688/enqueue-scans.js mots-cles.txt [--limit 8]');
  process.exit(1);
}
const limitArg = process.argv.indexOf('--limit');
const limit = limitArg > -1 ? Number(process.argv[limitArg + 1]) || 8 : 8;

const keywords = fs.readFileSync(file, 'utf8')
  .split(/\r?\n/)
  .map(l => l.trim())
  .filter(l => l && !l.startsWith('#'));

(async () => {
  const probe = await connect();
  const token = await adminCookie(probe.context, 'https://itvisionplus.sn').catch(() => null);
  await probe.browser.close().catch(() => {});
  if (!token) { console.error('Pas de session admin dans le Chrome debug.'); process.exit(1); }
  let ok = 0, dup = 0, err = 0;
  for (const kw of keywords) {
    try {
      const res = await fetch('https://itvisionplus.sn/api/internal/scrape-jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ keywords: kw, platform: 'alibaba', limit }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.job) { ok++; console.log('ENFILE  ' + kw); }
      else if (data.duplicate) { dup++; console.log('DOUBLON ' + kw); }
      else { err++; console.log('ECHEC   ' + kw + '  ' + JSON.stringify(data).slice(0, 60)); }
    } catch (e) {
      err++;
      console.log('ECHEC   ' + kw + '  ' + String(e.message || e).slice(0, 60));
    }
    await new Promise(r => setTimeout(r, 300));
  }
  console.log(`\n${ok} enfilés, ${dup} doublons ignorés, ${err} échecs — le daemon traite en séquence.`);
})();
