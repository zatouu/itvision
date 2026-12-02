/**
 * Tests SSRF de lib/market/external-product.ts — réels, avec serveur local.
 *
 * Vérifie :
 *  - le filtrage IP v4/v6 (transitionnelles : IPv4-mapped/compatible, NAT64
 *    /96 + /48, 6to4, Teredo — décapsulage des IPv4 privées et metadata) ;
 *  - la restriction aux ports 80/443 ;
 *  - le blocage effectif des connexions vers 127.0.0.1 sous toutes ses formes
 *    (décimale, hexadécimale, IPv6 mapped/compatible, NAT64) — un serveur local
 *    NE DOIT JAMAIS être atteint (compteur de hits à zéro) ;
 *  - le contrôle positif : un vrai fetch public traverse le dispatcher épinglé
 *    (ignoré sans réseau) ;
 *  - le scanner JSON-LD linéaire (extraction correcte, cap 10 blocs).
 *
 * Exécution (poste Windows, node_modules Linux) :
 *   wsl -e sh -c "cd /mnt/d/itvision && node node_modules/tsx/dist/cli.mjs scripts/test-external-product-ssrf.ts"
 */

import http from 'node:http'
import { AddressInfo } from 'node:net'
import {
  isPrivateOrReservedIp,
  parsePublicUrl,
  fetchProtectedResource,
  extractProductFromHtml,
  canonicalizeExternalUrl,
  ExternalFetchError,
} from '../src/lib/market/external-product'

let failures = 0
function check(label: string, cond: boolean, detail = '') {
  if (cond) console.log(`  ok   ${label}`)
  else {
    failures++
    console.error(`  FAIL ${label}${detail ? ' — ' + detail : ''}`)
  }
}

// ── 1. Filtrage IP ──
console.log('— filtrage IP v4/v6')
const ipCases: Array<[string, boolean]> = [
  // v4 privées / réservées
  ['127.0.0.1', true], ['127.1.1.1', true], ['10.0.0.5', true], ['172.16.3.4', true],
  ['172.31.255.255', true], ['192.168.1.1', true], ['169.254.169.254', true],
  ['100.64.0.1', true], ['0.0.0.0', true], ['224.0.0.1', true], ['192.0.2.1', true],
  // v4 publiques
  ['8.8.8.8', false], ['1.1.1.1', false], ['104.16.0.1', false],
  // v6 loopback / non spécifiée
  ['::1', true], ['::', true],
  // IPv4-mapped, toutes écritures
  ['::ffff:127.0.0.1', true], ['::ffff:7f00:1', true], ['0::ffff:7f00:1', true],
  ['0:0:0:0:0:ffff:7f00:1', true], ['::ffff:a9fe:a9fe', true], // metadata
  ['::ffff:8.8.8.8', false], ['::ffff:808:808', false],
  // IPv4-compatible ::/96
  ['::7f00:1', true], ['::127.0.0.1', true], ['::a9fe:a9fe', true],
  ['::808:808', false],
  // NAT64 well-known 64:ff9b::/96 (IPv4 dans les 32 derniers bits)
  ['64:ff9b::7f00:1', true], ['64:ff9b::a9fe:a9fe', true], ['64:ff9b::808:808', false],
  // NAT64 local-use 64:ff9b:1::/48 (IPv4 aux hextets 4-5)
  ['64:ff9b:1:0:7f00:1::', true], ['64:ff9b:1::7f00:1', true], // 0.0.0.0 encapsulé
  ['64:ff9b:1:0:808:808::', false],
  // 6to4 2002::/16 (IPv4 aux hextets 1-2)
  ['2002:7f00:1::', true], ['2002:a9fe:a9fe::', true], ['2002:808:808::', false],
  // Teredo 2001:0000::/32 — bloc complet sans décapsuler
  ['2001::1', true], ['2001:0:ffff:ffff:ffff:ffff:ffff:ffff', true],
  ['2001:4860:4860::8888', false], // v6 publique hors préfixe Teredo
  // link-local / unique-local / multicast
  ['fe80::1', true], ['fe90::1', true], ['fc00::1', true], ['fd12::1', true], ['ff02::1', true],
  // v6 publiques ordinaires
  ['2606:4700:4700::1111', false],
]
for (const [ip, expected] of ipCases) {
  check(`isPrivateOrReservedIp(${ip}) === ${expected}`, isPrivateOrReservedIp(ip) === expected, `got ${isPrivateOrReservedIp(ip)}`)
}

// ── 2. Restriction des ports ──
console.log('— restriction ports 80/443')
const portCases: Array<[string, boolean]> = [
  ['http://example.com:8080/', false], ['https://example.com:8080/', false],
  ['http://example.com:22/', false], ['https://example.com:22/', false],
  ['http://example.com:1/', false], ['http://example.com:65535/', false],
  ['http://example.com/', true], ['https://example.com/', true],
  ['http://example.com:80/', true], ['https://example.com:443/', true],
  ['http://example.com:443/', true], ['https://example.com:80/', true], // ports croisés : acceptés (dans la whitelist)
]
for (const [url, ok] of portCases) {
  let accepted = false
  try { parsePublicUrl(url); accepted = true } catch { /* rejeté */ }
  check(`parsePublicUrl(${url}) ${ok ? 'acceptée' : 'rejetée'}`, accepted === ok)
}

// ── 3. Serveur local jamais atteint ──
async function testLocalServerUnreachable() {
  console.log('— blocage effectif des connexions locales (serveur réel)')
  let hits = 0
  const server = http.createServer((req, res) => {
    hits++
    res.end('should never be served')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as AddressInfo).port

  // Note : le port local n'est ni 80 ni 443 — le filtrage des ports frappe
  // avant même le filtrage IP. Pour tester le filtrage IP lui-même, on vérifie
  // le KIND d'erreur : 'invalid_url' (port) ne prouve rien, il faut
  // 'blocked_host'. On teste donc les deux couches séparément.
  const forms = [
    `http://127.0.0.1:${port}/`,
    `http://[::1]:${port}/`,
    `http://[::ffff:127.0.0.1]:${port}/`,
    `http://[64:ff9b::7f00:1]:${port}/`,
    `http://2130706433:${port}/`,
    `http://0x7f000001:${port}/`,
  ]
  for (const url of forms) {
    let err: any = null
    try {
      await fetchProtectedResource(url, { maxBytes: 1024, accept: '*/*', timeoutMs: 3000 })
    } catch (e) { err = e }
    check(
      `${url} rejeté`,
      err instanceof ExternalFetchError,
      err ? `got ${err.message}` : 'aucune erreur — connexion réussie !'
    )
  }

  // Les mêmes formes sur le port 80 (pour isoler le filtrage IP du filtrage
  // de port) — la connexion ne doit jamais aboutir, l'erreur doit être
  // blocked_host ou invalid_url.
  const forms80 = [
    'http://127.0.0.1/',
    'http://[::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://[64:ff9b::7f00:1]/',
    'http://[64:ff9b:1:0:7f00:1::]/',
    'http://[2002:7f00:1::]/',
    'http://[2001::1]/',
    'http://[::7f00:1]/',
    'http://2130706433/',
    'http://0x7f000001/',
    'http://localhost/',
  ]
  for (const url of forms80) {
    let err: any = null
    try {
      await fetchProtectedResource(url, { maxBytes: 1024, accept: '*/*', timeoutMs: 3000 })
    } catch (e) { err = e }
    const blocked = err instanceof ExternalFetchError && (err.kind === 'blocked_host' || err.kind === 'invalid_url')
    check(
      `${url} → blocked_host/invalid_url`,
      blocked,
      err ? `kind=${(err as any).kind ?? '?'} msg=${err.message}` : 'aucune erreur — connexion réussie !'
    )
  }

  // Ports non standards sur un domaine public : rejet AVANT toute résolution.
  for (const url of ['http://example.com:8080/', 'http://example.com:22/']) {
    let err: any = null
    try {
      await fetchProtectedResource(url, { maxBytes: 1024, accept: '*/*', timeoutMs: 3000 })
    } catch (e) { err = e }
    check(
      `${url} → invalid_url (port)`,
      err instanceof ExternalFetchError && err.kind === 'invalid_url',
      err ? `kind=${(err as any).kind ?? '?'}` : 'aucune erreur'
    )
  }

  server.close()
  check('serveur local jamais contacté (0 hit)', hits === 0, `${hits} hit(s)`)
}

// ── 4. Contrôle positif : vrai fetch public à travers le dispatcher épinglé ──
async function testPositiveFetch() {
  console.log('— contrôle positif (fetch public réel, ignoré hors-ligne)')
  try {
    const res = await fetchProtectedResource('http://example.com/', {
      maxBytes: 64 * 1024,
      accept: 'text/html',
      timeoutMs: 12000,
    })
    const body = res.buffer.toString('utf8')
    check('http://example.com/ atteint (status 200)', res.status === 200, `status ${res.status}`)
    check('contenu example.com lu', /example/i.test(body), `${body.length} octets`)
  } catch (e) {
    if (e instanceof ExternalFetchError && (e.kind === 'blocked_host' || e.kind === 'invalid_url')) {
      check('example.com ne doit PAS être bloqué par le filtre', false, `${e.kind}: ${e.message}`)
    } else {
      console.log(`  skip hors-ligne ? (${e instanceof Error ? e.message : e})`)
    }
  }
  try {
    const res = await fetchProtectedResource('https://example.com/', {
      maxBytes: 64 * 1024,
      accept: 'text/html',
      timeoutMs: 12000,
    })
    check('https://example.com/ atteint (TLS via lookup épinglé)', res.status === 200, `status ${res.status}`)
  } catch (e) {
    if (e instanceof ExternalFetchError && (e.kind === 'blocked_host' || e.kind === 'invalid_url')) {
      check('example.com (https) ne doit PAS être bloqué par le filtre', false, `${e.kind}: ${e.message}`)
    } else {
      console.log(`  skip hors-ligne ? (${e instanceof Error ? e.message : e})`)
    }
  }
}

// ── 5. Scanner JSON-LD linéaire ──
function testJsonLdScanner() {
  console.log('— scanner JSON-LD linéaire')
  const product = { '@type': 'Product', name: 'Produit test', offers: { price: '19.99', priceCurrency: 'EUR' } }
  // Balise type avant d'autres attributs, majuscules mélangées
  const html1 = `<html><head><SCRIPT TYPE="application/ld+json">${JSON.stringify(product)}</SCRIPT></head></html>`
  const r1 = extractProductFromHtml(html1, 'https://x.test/')
  check('extraction case-insensitive', r1.name === 'Produit test' && r1.extractor === 'jsonld', JSON.stringify(r1))

  // Scripts non-ld+json avant / entre les blocs
  const noise = '<script type="text/javascript">var a = 1;</script>'.repeat(50)
  const html2 = noise + `<script type="application/ld+json">${JSON.stringify(product)}</script>` + noise
  const r2 = extractProductFromHtml(html2, 'https://x.test/')
  check('extraction après bruit (50 scripts)', r2.name === 'Produit test', JSON.stringify(r2))

  // Cap 10 blocs : la 11e occurrence n'est pas traitée
  const filler = JSON.stringify({ '@type': 'WebPage', name: 'filler' })
  const html3 = Array.from({ length: 10 }, () => `<script type="application/ld+json">${filler}</script>`).join('')
    + `<script type="application/ld+json">${JSON.stringify(product)}</script>`
  const r3 = extractProductFromHtml(html3, 'https://x.test/')
  check('cap 10 blocs : 11e bloc JSON-LD ignoré', r3.extractor !== 'jsonld', `extractor=${r3.extractor}`)

  // 9 fillers + produit en 10e : traité
  const html4 = Array.from({ length: 9 }, () => `<script type="application/ld+json">${filler}</script>`).join('')
    + `<script type="application/ld+json">${JSON.stringify(product)}</script>`
  const r4 = extractProductFromHtml(html4, 'https://x.test/')
  check('10e bloc encore traité', r4.name === 'Produit test', JSON.stringify(r4))

  // JSON-LD non fermé : arrêt net, pas de crash, fallback meta
  const html5 = '<script type="application/ld+json">{"@type":"Product","name":"tronqué"'
    + '<meta property="og:title" content="Fallback Meta">'
  const r5 = extractProductFromHtml(html5, 'https://x.test/')
  check('json-ld non fermé → fallback meta', r5.name === 'Fallback Meta', JSON.stringify(r5))

  // Performance : document avec beaucoup de scripts vides doit être traité en temps linéaire
  const heavy = '<script>x</script>'.repeat(20000) + `<script type="application/ld+json">${JSON.stringify(product)}</script>`
  const start = Date.now()
  const r6 = extractProductFromHtml(heavy, 'https://x.test/')
  const elapsed = Date.now() - start
  check('20 000 scripts scannés en < 500 ms', r6.name === 'Produit test' && elapsed < 500, `${elapsed} ms`)
}

// ── 6. Canonicalisation URL (m12) ──
function testCanonicalize() {
  console.log('— canonicalisation URL tracking')
  const cases: Array<[string, string]> = [
    ['https://shop.sn/p?utm_source=x&utm_medium=y&fbclid=abc&gclid=def&ref=z&aff_id=1&aff_sub=2&scm=3&spm=4&id=42&color=red',
      'https://shop.sn/p?id=42&color=red'],
    ['https://shop.sn/p?id=42', 'https://shop.sn/p?id=42'],
    ['https://shop.sn/p?UTM_SOURCE=x&Ref=y&id=7', 'https://shop.sn/p?id=7'],
  ]
  for (const [input, expected] of cases) {
    const got = canonicalizeExternalUrl(input)
    check(`canonicalize ${input.slice(0, 60)}…`, got === expected, `got ${got}`)
  }
}

async function main() {
  testJsonLdScanner()
  testCanonicalize()
  await testLocalServerUnreachable()
  await testPositiveFetch()
  console.log(failures === 0 ? '\nTOUS LES TESTS PASSENT' : `\n${failures} ÉCHEC(S)`)
  process.exit(failures === 0 ? 0 : 1)
}

main().catch((e) => { console.error(e); process.exit(1) })
