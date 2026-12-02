/**
 * Extraction d'un produit externe (« vous l'avez vu ailleurs ? ») depuis une
 * page e-commerce publique — Jumia, AliExpress, Amazon…
 *
 * Contient :
 *  - le fetch SSRF-safe : validation DNS de chaque hop + pinning de la résolution
 *    à la connexion (l'adresse validée EST celle du socket — pas de rebinding
 *    TOCTOU), redirections manuelles, deadline globale, plafond de lecture.
 *    Utilisé pour la page HTML ET pour l'image externe, dont l'URL vient d'une
 *    page non maîtrisée ;
 *  - l'extraction produit du HTML (JSON-LD « Product » puis balises og:/twitter:,
 *    scanner linéaire par indexOf — pas de dépendance cheerio, pas de regex
 *    quadratique) ;
 *  - la déduction du marchand depuis le hostname ;
 *  - la conversion de devise vers le FCFA via les taux partagés existants.
 */

import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { Agent } from 'undici'

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

/** Deadline globale (chaîne de redirections + lecture du corps final). */
export const EXTERNAL_FETCH_DEADLINE_MS = 20000
export const EXTERNAL_HTML_MAX_BYTES = 1.5 * 1024 * 1024 // 1,5 Mo
export const EXTERNAL_IMAGE_MAX_BYTES = 10 * 1024 * 1024 // aligné sur fetchImageBuffer
export const EXTERNAL_MAX_REDIRECTS = 3

// ── Erreurs typées : la route les traduit en codes HTTP sans exposer de détail ──

export type ExternalFetchErrorKind = 'invalid_url' | 'blocked_host' | 'remote'

export class ExternalFetchError extends Error {
  kind: ExternalFetchErrorKind
  constructor(kind: ExternalFetchErrorKind, message: string) {
    super(message)
    this.kind = kind
  }
}

// ── SSRF : validation des IP ──

function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p))
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return true
  const [a, b] = parts
  if (a === 0) return true // « ce » réseau
  if (a === 10) return true // privé
  if (a === 127) return true // loopback
  if (a === 172 && b >= 16 && b <= 31) return true // privé
  if (a === 192 && b === 168) return true // privé
  if (a === 169 && b === 254) return true // link-local (dont metadata cloud)
  if (a === 100 && b >= 64 && b <= 127) return true // CGNAT
  if (a === 192 && b === 0) return true // IETF protocol assignments
  if (a === 198 && (b === 18 || b === 19)) return true // benchmark
  if (a >= 224) return true // multicast + réservé + broadcast
  return false
}

function ipv4FromHextets(hi: number, lo: number): string {
  return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`
}

/**
 * Expansion d'une IPv6 en 8 hextets — gère la compression « :: » et la forme
 * mixte à IPv4 pointillée (« ::ffff:127.0.0.1 »). null si illisible : le seul
 * moyen fiable de classifier toutes les écritures équivalentes d'une adresse
 * (les regex sur la forme compressée laissaient passer « 0::ffff:… »).
 */
function parseIPv6Hextets(input: string): number[] | null {
  let rest = input.toLowerCase().trim()
  if (!/^[0-9a-f:.]+$/.test(rest)) return null
  // IPv4 pointillée embarquée dans les 32 derniers bits → convertie en hextets
  const v4 = rest.match(/(\d{1,3}(?:\.\d{1,3}){3})$/)
  if (v4) {
    const idx = rest.length - v4[1].length
    if (idx > 0 && rest[idx - 1] !== ':') return null
    const octets = v4[1].split('.').map(Number)
    if (octets.some((o) => o > 255)) return null
    const hi = ((octets[0] << 8) | octets[1]).toString(16)
    const lo = ((octets[2] << 8) | octets[3]).toString(16)
    rest = rest.slice(0, idx) + hi + ':' + lo
  }
  const halves = rest.split('::')
  if (halves.length > 2) return null
  const parsePart = (part: string): number[] | null => {
    if (part === '') return []
    const out: number[] = []
    for (const piece of part.split(':')) {
      if (!/^[0-9a-f]{1,4}$/.test(piece)) return null
      out.push(parseInt(piece, 16))
    }
    return out
  }
  const head = parsePart(halves[0])
  const tail = halves.length === 2 ? parsePart(halves[1]) : []
  if (!head || !tail) return null
  if (halves.length === 1) return head.length === 8 ? head : null
  const missing = 8 - head.length - tail.length
  if (missing < 1) return null
  return [...head, ...new Array(missing).fill(0), ...tail]
}

function isPrivateIPv6(ip: string): boolean {
  const h = parseIPv6Hextets(ip)
  if (!h) return true // illisible : par prudence, bloquer
  const zeros = (n: number) => h.slice(0, n).every((x) => x === 0)
  const embeddedV4IsPrivate = (hi: number, lo: number) => isPrivateIPv4(ipv4FromHextets(hi, lo))

  if (h.every((x) => x === 0)) return true // :: non spécifiée
  if (zeros(7) && h[7] === 1) return true // ::1 loopback

  // IPv4-mapped ::ffff:0:0/96 — l'IPv4 est aux bits 96-127.
  if (h[5] === 0xffff && zeros(5)) return embeddedV4IsPrivate(h[6], h[7])
  // IPv4-compatible ::/96 (dépréciée, :: et ::1 déjà traités) — décapsulée :
  // une IPv4 privée ou metadata encapsulée est bloquée pareil.
  if (zeros(6)) return embeddedV4IsPrivate(h[6], h[7])
  // NAT64 well-known 64:ff9b::/96 — IPv4 dans les 32 derniers bits. Légitime
  // sur les réseaux IPv6-only (DNS64) : seule l'IPv4 encapsulée décide.
  if (h[0] === 0x0064 && h[1] === 0xff9b && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0) {
    return embeddedV4IsPrivate(h[6], h[7])
  }
  // NAT64 local-use 64:ff9b:1::/48 — IPv4 aux bits 64-95 (hextets 4-5).
  if (h[0] === 0x0064 && h[1] === 0xff9b && h[2] === 0x0001) {
    return embeddedV4IsPrivate(h[4], h[5])
  }
  // 6to4 2002::/16 — IPv4 aux bits 16-47 (hextets 1-2).
  if (h[0] === 0x2002) return embeddedV4IsPrivate(h[1], h[2])
  // Teredo 2001:0000::/32 — l'IPv4 y est inversée XOR : bloc complet, sans
  // décapsuler, plus sûr.
  if (h[0] === 0x2001 && h[1] === 0x0000) return true

  if (h[0] >= 0xfe80 && h[0] <= 0xfebf) return true // link-local fe80::/10
  if (h[0] >= 0xfc00 && h[0] <= 0xfdff) return true // unique-local fc00::/7
  if (h[0] >= 0xff00) return true // multicast ff00::/8
  return false
}

/** true si l'IP (v4 ou v6) est privée, loopback, link-local ou réservée. */
export function isPrivateOrReservedIp(ip: string): boolean {
  const family = isIP(ip)
  if (family === 4) return isPrivateIPv4(ip)
  if (family === 6) return isPrivateIPv6(ip)
  return true // entrée non-IP : par prudence, bloquer
}

// ── SSRF : pinning de la résolution à la connexion (anti-rebinding TOCTOU) ──

const SSRF_BLOCK_CODE = 'SSRF_BLOCKED_HOST'

function ssrfBlockedError(): NodeJS.ErrnoException {
  const err = new Error('Adresse IP privée bloquée') as NodeJS.ErrnoException
  err.code = SSRF_BLOCK_CODE
  return err
}

/** true si la chaîne de cause d'une erreur fetch contient un blocage SSRF du lookup. */
function isSsrfBlock(error: unknown): boolean {
  let current: unknown = error
  for (let depth = 0; depth < 8 && current && typeof current === 'object'; depth++) {
    if ((current as { code?: unknown }).code === SSRF_BLOCK_CODE) return true
    current = (current as { cause?: unknown }).cause
  }
  return false
}

/**
 * Lookup de connexion : la résolution validée EST celle utilisée pour ouvrir
 * le socket — un DNS qui change entre validation et connexion (rebinding) est
 * re-validé ici à chaque connexion. UNE SEULE adresse interdite dans la
 * réponse bloque la connexion entière, sinon la première adresse validée est
 * retournée (net n'appelle pas lookup pour les littéraux IP — contrôlés avant).
 */
function pinningLookup(
  hostname: string,
  options: unknown,
  // net/undici attendent soit (err, adresse, famille), soit (err, tableau) si all:true
  callback: (err: NodeJS.ErrnoException | null, address?: any, family?: number) => void
): void {
  // undici/net appellent le lookup avec all:true — le tableau complet est alors
  // attendu (chaque adresse retournée a déjà été validée ici, le pinning est
  // préservé quel que soit le choix final de net).
  const wantsAll = !!(options && typeof options === 'object' && (options as { all?: unknown }).all)
  if (isIP(hostname)) {
    // Défense en profondeur : ne devrait jamais arriver (net court-circuite
    // lookup pour les littéraux), mais si ça arrive on applique le même filtre.
    if (isPrivateOrReservedIp(hostname)) {
      callback(ssrfBlockedError())
      return
    }
    const family = isIP(hostname) as number
    if (wantsAll) callback(null, [{ address: hostname, family }])
    else callback(null, hostname, family)
    return
  }
  lookup(hostname, { all: true, verbatim: true }).then(
    (addresses) => {
      if (!addresses || addresses.length === 0) {
        callback(new Error('Nom de domaine introuvable') as NodeJS.ErrnoException)
        return
      }
      for (const entry of addresses) {
        if (isPrivateOrReservedIp(entry.address)) {
          callback(ssrfBlockedError())
          return
        }
      }
      if (wantsAll) callback(null, addresses)
      else callback(null, addresses[0].address, addresses[0].family)
    },
    (err) => callback((err instanceof Error ? err : new Error('Nom de domaine introuvable')) as NodeJS.ErrnoException)
  )
}

let ssrfAgent: Agent | null = null

/**
 * Agent undici dédié au fetch externe : chaque nouvelle connexion passe par le
 * lookup épinglé ci-dessus, y compris pour les hops de redirection. Le pool de
 * connexions ne réutilise que des sockets déjà validés.
 */
function getSsrfAgent(): Agent {
  if (!ssrfAgent) {
    ssrfAgent = new Agent({
      connect: { lookup: pinningLookup },
      keepAliveTimeout: 10_000,
      keepAliveMaxTimeout: 30_000,
    })
  }
  return ssrfAgent
}

/**
 * Résout le hostname et vérifie qu'AUCUNE adresse n'est privée/loopback/link-local.
 * Bloque aussi les hostnames locaux évidents avant même la résolution.
 *
 * Pré-validation : le contrôle décisif est refait à la connexion par le lookup
 * épinglé du dispatcher (cette résolution-ci n'est pas celle du socket).
 */
export async function assertPublicHostname(hostname: string): Promise<void> {
  const host = hostname.trim().toLowerCase().replace(/\.$/, '')
  if (!host) throw new ExternalFetchError('invalid_url', 'URL invalide')
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new ExternalFetchError('blocked_host', 'Hôte local bloqué')
  }

  // Littéral IP direct dans l'URL — pas de résolution nécessaire (le lookup
  // n'est jamais appelé pour eux : c'est le seul contrôle, il est décisif)
  const bare = host.replace(/^\[|\]$/g, '')
  if (isIP(bare)) {
    if (isPrivateOrReservedIp(bare)) throw new ExternalFetchError('blocked_host', 'Adresse IP privée bloquée')
    return
  }

  let addresses: { address: string; family: number }[]
  try {
    addresses = await lookup(host, { all: true, verbatim: true })
  } catch {
    throw new ExternalFetchError('remote', 'Nom de domaine introuvable')
  }
  if (!addresses || addresses.length === 0) {
    throw new ExternalFetchError('remote', 'Nom de domaine introuvable')
  }
  for (const entry of addresses) {
    if (isPrivateOrReservedIp(entry.address)) {
      throw new ExternalFetchError('blocked_host', 'Adresse IP privée bloquée')
    }
  }
}

/**
 * URL http(s) valide syntaxiquement — la validation DNS reste à faire hop par hop.
 * Seuls les ports 80/443 sont acceptés (pas de scan de ports internes déguisé).
 */
export function parsePublicUrl(raw: string): URL {
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    throw new ExternalFetchError('invalid_url', 'URL invalide')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ExternalFetchError('invalid_url', 'Seuls les liens http(s) sont acceptés')
  }
  if (parsed.username || parsed.password) {
    throw new ExternalFetchError('invalid_url', 'URL invalide')
  }
  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw new ExternalFetchError('invalid_url', 'Seuls les ports 80 et 443 sont acceptés')
  }
  return parsed
}

async function readCapped(res: Response, maxBytes: number): Promise<Buffer> {
  const body = res.body as any
  if (!body || typeof body.getReader !== 'function') {
    const ab = await res.arrayBuffer()
    const buf = Buffer.from(ab)
    return buf.length > maxBytes ? buf.subarray(0, maxBytes) : buf
  }
  const reader = body.getReader()
  const chunks: Buffer[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      const chunk = Buffer.from(value)
      const remaining = maxBytes - total
      if (chunk.length >= remaining) {
        chunks.push(chunk.subarray(0, Math.max(remaining, 0)))
        total = maxBytes
        try { await reader.cancel() } catch { /* ignore */ }
        break
      }
      chunks.push(chunk)
      total += chunk.length
    }
  } finally {
    try { reader.releaseLock() } catch { /* ignore */ }
  }
  return Buffer.concat(chunks)
}

export interface ProtectedFetchResult {
  buffer: Buffer
  finalUrl: string
  status: number
  contentType: string
}

/**
 * Fetch SSRF-safe : redirections suivies à la main (max 3), chaque hop est
 * re-validé (schéma + ports 80/443 + résolution épinglée à la connexion), et
 * une deadline GLOBALE couvre toute la chaîne — redirections comprises —
 * jusqu'à la fin de la lecture du corps final. Les corps des redirections et
 * des réponses d'erreur ne sont jamais lus (annulés immédiatement).
 */
export async function fetchProtectedResource(
  initialUrl: string,
  opts: { maxBytes: number; accept: string; timeoutMs?: number; maxRedirects?: number }
): Promise<ProtectedFetchResult> {
  const deadlineMs = opts.timeoutMs ?? EXTERNAL_FETCH_DEADLINE_MS
  const maxRedirects = opts.maxRedirects ?? EXTERNAL_MAX_REDIRECTS
  let current = initialUrl

  const controller = new AbortController()
  const deadline = setTimeout(() => controller.abort(), deadlineMs)
  try {
    for (let hop = 0; hop <= maxRedirects; hop++) {
      const parsed = parsePublicUrl(current)
      await assertPublicHostname(parsed.hostname)

      let res: Response
      try {
        res = await fetch(parsed.toString(), {
          redirect: 'manual',
          signal: controller.signal,
          cache: 'no-store',
          dispatcher: getSsrfAgent(),
          headers: {
            'user-agent': BROWSER_UA,
            accept: opts.accept,
            'accept-language': 'fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7',
          },
        } as RequestInit)
      } catch (error) {
        if (error instanceof ExternalFetchError) throw error
        if (isSsrfBlock(error)) throw new ExternalFetchError('blocked_host', 'Adresse IP privée bloquée')
        throw new ExternalFetchError('remote', 'Site distant inaccessible')
      }

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location')
        // Jamais de lecture du corps d'une redirection : annulation immédiate.
        await res.body?.cancel().catch(() => {})
        if (!location) throw new ExternalFetchError('remote', 'Redirection invalide du site distant')
        if (hop === maxRedirects) throw new ExternalFetchError('remote', 'Trop de redirections')
        let next: URL
        try {
          next = new URL(location, parsed)
        } catch {
          throw new ExternalFetchError('remote', 'Redirection invalide du site distant')
        }
        current = next.toString()
        continue
      }

      if (!res.ok) {
        // Jamais de lecture du corps d'une erreur : annulation immédiate.
        await res.body?.cancel().catch(() => {})
        throw new ExternalFetchError('remote', `Le site distant a répondu ${res.status}`)
      }

      const contentType = (res.headers.get('content-type') || '').toLowerCase()
      let buffer: Buffer
      try {
        buffer = await readCapped(res, opts.maxBytes)
      } catch (error) {
        if (error instanceof ExternalFetchError) throw error
        throw new ExternalFetchError(
          'remote',
          controller.signal.aborted ? 'Site distant trop lent à répondre' : 'Lecture du site distant interrompue'
        )
      }
      return { buffer, finalUrl: parsed.toString(), status: res.status, contentType }
    }

    throw new ExternalFetchError('remote', 'Trop de redirections')
  } finally {
    clearTimeout(deadline)
  }
}

// ── Décodage minimal des entités HTML ──

const HTML_ENTITIES: Record<string, string> = {
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&nbsp;': ' ',
}

export function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&(amp|lt|gt|quot|apos|nbsp);|&#39;/g, (entity) => HTML_ENTITIES[entity] ?? entity)
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code)
      return Number.isInteger(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ''
    })
}

// ── Extraction HTML (scanner léger — pas de cheerio) ──

function metaTagAttr(tag: string, name: string): string | null {
  const doubleQuoted = tag.match(new RegExp(`${name}\\s*=\\s*"([^"]*)"`, 'i'))
  if (doubleQuoted) return doubleQuoted[1]
  const singleQuoted = tag.match(new RegExp(`${name}\\s*=\\s*'([^']*)'`, 'i'))
  if (singleQuoted) return singleQuoted[1]
  return null
}

/** Balises <meta> property/name → content (première occurrence, entités décodées). */
export function extractMetaTags(html: string): Map<string, string> {
  const map = new Map<string, string>()
  const re = /<meta\b[^>]*>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(html))) {
    const tag = m[0]
    const key = metaTagAttr(tag, 'property') || metaTagAttr(tag, 'name')
    const content = metaTagAttr(tag, 'content')
    if (key && content) {
      const normalized = key.trim().toLowerCase()
      if (!map.has(normalized)) map.set(normalized, decodeHtmlEntities(content.trim()))
    }
  }
  return map
}

const MAX_JSONLD_BLOCKS = 10

/**
 * Scanner linéaire des blocs <script type="application/ld+json"> : indexOf
 * insensible à la casse pour les ouvertures, extraction bornée jusqu'au
 * prochain « > », fermeture via indexOf('</script') — la regex « [\s\S]*? »
 * rescanner le document à chaque balise <script> (quadratique). Max 10 blocs
 * traités ; sans fermeture, arrêt net.
 */
function extractJsonLdBlocks(html: string): unknown[] {
  const blocks: unknown[] = []
  const lower = html.toLowerCase()
  let pos = 0
  let scanned = 0
  while (scanned < MAX_JSONLD_BLOCKS) {
    const openIdx = lower.indexOf('<script', pos)
    if (openIdx === -1) break
    const tagEnd = lower.indexOf('>', openIdx)
    if (tagEnd === -1) break
    pos = tagEnd + 1
    const openTag = html.slice(openIdx, tagEnd + 1)
    if (!/\btype\s*=\s*["'][^"']*application\/ld\+json/i.test(openTag)) continue
    const closeIdx = lower.indexOf('</script', pos)
    if (closeIdx === -1) break
    const raw = html.slice(pos, closeIdx).trim()
    pos = closeIdx + '</script'.length
    scanned++
    if (!raw || raw.length > 400_000) continue
    try {
      blocks.push(JSON.parse(raw))
    } catch {
      // Nettoyage léger : commentaires et virgules traînantes fréquents sur les pages produit
      const cleaned = raw
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/,(\s*[}\]])/g, '$1')
        .trim()
      try {
        blocks.push(JSON.parse(cleaned))
      } catch { /* bloc illisible — ignorer */ }
    }
  }
  return blocks
}

function jsonLdTypeIncludes(node: any, type: string): boolean {
  const value = node?.['@type']
  const list = Array.isArray(value) ? value : [value]
  return list.some((entry) => typeof entry === 'string' && entry.toLowerCase() === type.toLowerCase())
}

/** Recherche profonde du premier nœud @type Product (tableaux, @graph, nesting). */
function findJsonLdProduct(node: unknown, depth = 0): any | null {
  if (!node || typeof node !== 'object' || depth > 8) return null
  if (Array.isArray(node)) {
    for (const item of node) {
      const hit = findJsonLdProduct(item, depth + 1)
      if (hit) return hit
    }
    return null
  }
  const obj = node as Record<string, unknown>
  if (jsonLdTypeIncludes(obj, 'Product')) return obj
  for (const value of Object.values(obj)) {
    if (value && typeof value === 'object') {
      const hit = findJsonLdProduct(value, depth + 1)
      if (hit) return hit
    }
  }
  return null
}

/**
 * Montant prix robuste : number ou string « 12 990 FCFA », « 12,990.00 »,
 * « 12.990,00 », « 19.99 »… Heuristique séparateurs : le dernier séparateur
 * suivi de 1-2 chiffres est décimal ; des groupes de 3 chiffres sont des milliers.
 */
export function parsePriceAmount(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : null
  }
  if (typeof value !== 'string') return null
  let s = value.replace(/[\s   ]/g, '').replace(/[^\d.,-]/g, '')
  if (!s || !/\d/.test(s)) return null

  const lastComma = s.lastIndexOf(',')
  const lastDot = s.lastIndexOf('.')
  if (lastComma > -1 && lastDot > -1) {
    // Les deux présents : le dernier est le séparateur décimal
    if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.')
    else s = s.replace(/,/g, '')
  } else if (lastComma > -1) {
    const commaCount = (s.match(/,/g) || []).length
    const digitsAfter = s.length - lastComma - 1
    if (commaCount === 1 && digitsAfter >= 1 && digitsAfter <= 2) s = s.replace(',', '.')
    else s = s.replace(/,/g, '')
  } else if (lastDot > -1) {
    const dotCount = (s.match(/\./g) || []).length
    const digitsAfter = s.length - lastDot - 1
    if (dotCount > 1) s = s.replace(/\./g, '')
    else if (digitsAfter === 3 && /^\d{1,3}\.\d{3}$/.test(s)) s = s.replace('.', '')
    // sinon : point décimal classique (« 19.99 »)
  }

  const n = Number.parseFloat(s)
  return Number.isFinite(n) && n > 0 ? n : null
}

function firstString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return decodeHtmlEntities(value.trim())
  }
  return null
}

function extractJsonLdImage(image: unknown): string | null {
  if (!image) return null
  if (typeof image === 'string') return image.trim() || null
  if (Array.isArray(image)) {
    for (const entry of image) {
      const hit = extractJsonLdImage(entry)
      if (hit) return hit
    }
    return null
  }
  if (typeof image === 'object') {
    const obj = image as Record<string, unknown>
    return firstString(obj.url, obj.contentUrl)
  }
  return null
}

function extractOfferPricing(offers: unknown): { price: number | null; currency: string | null } {
  if (!offers) return { price: null, currency: null }
  const list = Array.isArray(offers) ? offers : [offers]
  for (const offer of list) {
    if (!offer || typeof offer !== 'object') continue
    const node = offer as Record<string, any>
    const spec = Array.isArray(node.priceSpecification) ? node.priceSpecification[0] : node.priceSpecification
    const price =
      parsePriceAmount(node.price) ??
      parsePriceAmount(node.lowPrice) ??
      parsePriceAmount(spec?.price)
    const currency = firstString(node.priceCurrency, spec?.priceCurrency)
    if (price !== null) return { price, currency: currency ? currency.toUpperCase() : null }
  }
  return { price: null, currency: null }
}

/** Normalise une URL d'image extraite (//cdn… → https:, relatives ignorées). */
export function normalizeExternalImageUrl(raw: string | null, pageUrl: string): string | null {
  if (!raw) return null
  let value = raw.trim()
  if (!value || value.startsWith('data:')) return null
  if (value.startsWith('//')) value = 'https:' + value
  try {
    const resolved = new URL(value, pageUrl)
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return null
    return resolved.toString()
  } catch {
    return null
  }
}

export interface ExtractedExternalProduct {
  name: string | null
  price: number | null
  currency: string | null
  image: string | null
  /** 'jsonld' | 'meta' — provenance de l'extraction (debug) */
  extractor: 'jsonld' | 'meta' | null
}

/**
 * Extraction produit depuis le HTML : JSON-LD @type Product en priorité
 * (Jumia, AliExpress, Amazon en embarquent), sinon balises og:/product:/twitter:.
 */
export function extractProductFromHtml(html: string, pageUrl: string): ExtractedExternalProduct {
  // 1. JSON-LD
  for (const block of extractJsonLdBlocks(html)) {
    const product = findJsonLdProduct(block)
    if (!product) continue
    const name = firstString(product.name)
    const image = normalizeExternalImageUrl(extractJsonLdImage(product.image), pageUrl)
    const { price, currency } = extractOfferPricing(product.offers)
    if (name || price !== null || image) {
      return { name, price, currency, image, extractor: 'jsonld' }
    }
  }

  // 2. Balises og:/product:/twitter:
  const meta = extractMetaTags(html)
  const name = firstString(meta.get('og:title'), meta.get('twitter:title'))
  const image = normalizeExternalImageUrl(
    firstString(meta.get('og:image'), meta.get('og:image:url'), meta.get('twitter:image')),
    pageUrl
  )
  const price = parsePriceAmount(meta.get('product:price:amount')) ?? parsePriceAmount(meta.get('og:price:amount'))
  const currency = firstString(meta.get('product:price:currency'), meta.get('og:price:currency'))
  if (name || price !== null || image) {
    return {
      name,
      price,
      currency: currency ? currency.toUpperCase() : null,
      image,
      extractor: 'meta',
    }
  }

  return { name: null, price: null, currency: null, image: null, extractor: null }
}

// ── Marchand depuis le hostname ──

const KNOWN_MERCHANTS: Array<[RegExp, string]> = [
  [/(^|\.)jumia\.[a-z.]+$/i, 'Jumia'],
  [/(^|\.)aliexpress\.[a-z.]+$/i, 'AliExpress'],
  [/(^|\.)amazon\.[a-z.]+$/i, 'Amazon'],
  [/(^|\.)alibaba\.[a-z.]+$/i, 'Alibaba'],
  [/(^|\.)1688\.com$/i, '1688'],
  [/(^|\.)(taobao|tmall)\.com$/i, 'Taobao'],
  [/(^|\.)temu\.com$/i, 'Temu'],
  [/(^|\.)shein\.[a-z.]+$/i, 'Shein'],
]

export function merchantFromHostname(hostname: string): string {
  const host = hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '')
  for (const [re, label] of KNOWN_MERCHANTS) {
    if (re.test(host)) return label
  }
  return host
}

// ── Conversion devise → FCFA ──

/** Normalise le code devise (FCFA/CFA → XOF). */
export function normalizeCurrencyCode(currency: string | null | undefined): string | null {
  if (!currency) return null
  const code = currency.trim().toUpperCase().replace(/^FCFA$|^CFA$/, 'XOF')
  return /^[A-Z]{3}$/.test(code) ? code : null
}

/**
 * Convertit un montant dans une devise source vers le FCFA via les taux
 * existants (`sourceCurrencyRates` partagés, FCFA par unité de devise).
 * null si la devise est inconnue — le prix d'origine reste alors affiché tel quel.
 */
export function convertToFcfa(amount: number, currency: string | null | undefined, rates: Record<string, number>): number | null {
  if (!(amount > 0)) return null
  const code = normalizeCurrencyCode(currency)
  if (!code) return null
  const rate = rates[code]
  if (!(typeof rate === 'number' && rate > 0)) return null
  return Math.round(amount * rate)
}

/**
 * URL canonique pour la persistance : retire les paramètres de tracking
 * (utm_*, fbclid, gclid, ref, aff_*, scm, spm) mais conserve les autres —
 * certains sites en ont besoin pour identifier le produit.
 */
const TRACKING_PARAMS_EXACT = new Set(['fbclid', 'gclid', 'dclid', 'ref', 'scm', 'spm'])

export function canonicalizeExternalUrl(raw: string): string {
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    return raw
  }
  for (const key of [...parsed.searchParams.keys()]) {
    const lower = key.toLowerCase()
    if (lower.startsWith('utm_') || lower.startsWith('aff_') || TRACKING_PARAMS_EXACT.has(lower)) {
      parsed.searchParams.delete(key)
    }
  }
  return parsed.toString()
}
