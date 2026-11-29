/** Connexion au Chrome piloté (lancé avec --remote-debugging-port=9222, session 1688 connectée). */
const { chromium } = require('playwright');

const CDP_URL = process.env.CDP_URL || 'http://localhost:9222';

async function connect() {
  try {
    const browser = await chromium.connectOverCDP(CDP_URL);
    const context = browser.contexts()[0];
    if (!context) throw new Error('aucun contexte');
    return { browser, context };
  } catch (e) {
    console.error(`Impossible de joindre Chrome sur ${CDP_URL}.
Lance Chrome avec : chrome.exe --remote-debugging-port=9222 --user-data-dir="%USERPROFILE%\chrome-1688" puis connecte-toi sur 1688.com (et ddm.sn/admin pour l'import).`);
    process.exit(1);
  }
}

/** Cookie admin ddm.sn lu dans le même Chrome — aucun secret à gérer. */
async function adminCookie(context, baseUrl) {
  // ddm.sn et itvisionplus.sn sont la même app : le JWT de l'un authentifie l'autre.
  const cookies = await context.cookies();
  const hit = cookies.find(c => c.name === 'auth-token' && /ddm.sn|itvisionplus.sn/.test(c.domain))
    || cookies.find(c => c.name === 'auth-token')
    || cookies.find(c => c.name === 'admin-auth-token');
  return hit ? `${hit.name}=${hit.value}` : null;
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const jitter = (min, max) => sleep(min + Math.random() * (max - min));

module.exports = { connect, adminCookie, sleep, jitter };
