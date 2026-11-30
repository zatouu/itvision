/** Connexion au Chrome piloté (lancé avec --remote-debugging-port=9222, session 1688 connectée). */
const { chromium } = require('playwright');

const CDP_URL = process.env.CDP_URL || 'http://localhost:9222';

/** Ferme les onglets via l'API HTTP CDP — contournement du bug playwright :
 *  connectOverCDP attend que TOUS les onglets préexistants répondent ; un seul
 *  onglet endormi/figé (pub lourde, captcha, longue inactivité) bloque la connexion.
 *  Les sessions sont dans les cookies, fermer les onglets ne déconnecte rien. */
async function closeAllPages() {
  try {
    const res = await fetch(CDP_URL + '/json/list');
    const targets = await res.json();
    for (const t of targets.filter(t => t.type === 'page')) {
      await fetch(CDP_URL + '/json/close/' + t.id).catch(() => {});
    }
  } catch {}
}

async function tryConnect(timeout) {
  const browser = await chromium.connectOverCDP(CDP_URL, { timeout });
  const context = browser.contexts()[0];
  if (!context) throw new Error('aucun contexte');
  return { browser, context };
}

async function connect() {
  try {
    return await tryConnect(15000);
  } catch (e1) {
    // Un onglet préexistant ne répond plus au protocole → on ferme les onglets et on retente.
    console.log('connexion bloquée par un onglet figé — fermeture des onglets du Chrome debug et nouvelle tentative…');
    await closeAllPages();
    await sleep(1500);
    try {
      return await tryConnect(15000);
    } catch (e2) {
      console.error(`Impossible de joindre Chrome sur ${CDP_URL}.
Lance Chrome depuis Git Bash avec :
  cmd //c start "" chrome.exe --remote-debugging-port=9222 --user-data-dir="%USERPROFILE%\\chrome-1688"
puis connecte-toi sur la plateforme (1688.com / alibaba.com) et sur itvisionplus.sn/admin.`);
      process.exit(1);
    }
  }
}

/** Cookie admin ddm.sn lu dans le même Chrome — aucun secret à gérer. */
async function adminCookie(context, baseUrl) {
  // ddm.sn et itvisionplus.sn sont la même app : le JWT de l'un authentifie l'autre.
  const cookies = await context.cookies();
  const hit = cookies.find(c => c.name === 'auth-token' && /ddm.sn|itvisionplus.sn/.test(c.domain))
    || cookies.find(c => c.name === 'auth-token')
    || cookies.find(c => c.name === 'admin-auth-token');
  return hit ? hit.value : null;
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const jitter = (min, max) => sleep(min + Math.random() * (max - min));

module.exports = { connect, adminCookie, sleep, jitter };
