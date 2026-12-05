/**
 * POST /api/catalog/compare-external — « vous l'avez vu ailleurs ? »
 *
 * Le client colle un lien produit externe (Jumia, AliExpress, Amazon…) :
 *  1. fetch SSRF-safe de la page (résolution épinglée à la connexion, ports 80/443,
 *     max 3 redirections re-validées, deadline globale 20 s, 1,5 Mo lus,
 *     user-agent navigateur) ;
 *  2. extraction du produit (JSON-LD @type Product, fallback balises og:/twitter:) ;
 *  3. conversion du prix en FCFA via les taux partagés existants ;
 *  4. matching catalogue : visuel (embedding de l'image externe vs embeddings
 *     catalogue, top 3 score ≥ 40) + texte (mots significatifs, top 3) —
 *     fusion dédupliquée, le visuel prime ;
 *  5. une ExternalPriceObservation est persistée par appel réussi, même sans
 *     match — c'est de la data marché gratuite pour les relevés Dakar.
 *
 * Sécurité : rate-limit 6/min/IP, aucune donnée interne exposée, pas de stack
 * trace dans les erreurs. Publique par nature (comparaison vitrine).
 */

import { NextRequest, NextResponse } from 'next/server'
import sharp from 'sharp'
import { connectMongoose } from '@/lib/mongoose'
import { applyRateLimit, RateLimiter } from '@/lib/rate-limiter'
import { computeImageEmbedding, type ImageEmbedding } from '@/lib/image-hash'
import {
  findVisualMatches,
  findTextMatches,
  VISUAL_HIGH_CONFIDENCE,
  VISUAL_MEDIUM_CONFIDENCE,
} from '@/lib/market/similar-products'
import { formatSimilarProducts } from '@/lib/catalog-format'
import { readSharedPricing, configuredShippingRates } from '@/lib/pricing/shared-settings'
import { BASE_SHIPPING_RATES, type ShippingMethodId, type ShippingRate } from '@/lib/logistics'
import { SOURCE_CURRENCY_RATES } from '@/lib/pricing/constants'
import type { PricingDefaults } from '@/lib/pricing/settings'
import ExternalPriceObservation from '@/lib/models/ExternalPriceObservation'
import PriceMatchRequest from '@/lib/models/PriceMatchRequest'
import Product from '@/lib/models/Product'
import { evaluatePriceMatch } from '@/lib/market/price-match'
import {
  fetchProtectedResource,
  parsePublicUrl,
  assertPublicHostname,
  extractProductFromHtml,
  merchantFromHostname,
  convertToFcfa,
  normalizeCurrencyCode,
  canonicalizeExternalUrl,
  ExternalFetchError,
  EXTERNAL_HTML_MAX_BYTES,
  EXTERNAL_IMAGE_MAX_BYTES,
} from '@/lib/market/external-product'

export const maxDuration = 30
export const dynamic = 'force-dynamic'

const compareLimiter = new RateLimiter(60 * 1000, 6, true) // 6 / min / IP seule — keyByIpOnly, sinon contournable en variant le User-Agent
const MAX_MATCHES = 5

type Confidence = 'high' | 'medium' | 'low' | 'none'

const errorResponse = (status: number, error: string) =>
  NextResponse.json({ success: false, error }, { status })

/** Contexte tarifaire : réglages partagés si disponibles, repli statique sinon. */
async function loadPricingContext(): Promise<{
  rates: Record<string, number>
  shippingRates: Record<ShippingMethodId, ShippingRate>
  defaults: PricingDefaults | undefined
}> {
  try {
    const snapshot = await readSharedPricing()
    return {
      rates: snapshot.config.sourceCurrencyRates as Record<string, number>,
      shippingRates: configuredShippingRates(snapshot.config),
      defaults: snapshot.config.defaults,
    }
  } catch (error) {
    console.warn('[compare-external] tarifs partagés illisibles, repli statique', error instanceof Error ? error.message : error)
    return { rates: SOURCE_CURRENCY_RATES, shippingRates: BASE_SHIPPING_RATES, defaults: undefined }
  }
}

function confidenceForVisualScore(score: number): Confidence {
  if (score >= VISUAL_HIGH_CONFIDENCE) return 'high'
  if (score >= VISUAL_MEDIUM_CONFIDENCE) return 'medium'
  return 'low'
}

async function handlePost(request: NextRequest): Promise<Response> {
  // 1. Rate limit
  const limited = await applyRateLimit(request, compareLimiter)
  if (limited) return limited

  // 2. Entrée { url, contact? } — contact optionnel pour la réponse garantie prix
  let rawUrl: string | null = null
  let contact: string | undefined
  try {
    const body = await request.json()
    if (typeof body?.url === 'string') rawUrl = body.url.trim()
    if (typeof body?.contact === 'string' && body.contact.trim()) contact = body.contact.trim().slice(0, 120)
  } catch {
    return errorResponse(400, 'Requête invalide')
  }
  if (!rawUrl || rawUrl.length < 10 || rawUrl.length > 2000) {
    return errorResponse(400, 'URL invalide')
  }

  // 3. Validation URL + résolution DNS publique (avant tout fetch)
  let inputUrl: string
  try {
    const parsed = parsePublicUrl(rawUrl)
    await assertPublicHostname(parsed.hostname)
    inputUrl = parsed.toString()
  } catch (error) {
    if (error instanceof ExternalFetchError && error.kind === 'remote') {
      return errorResponse(502, 'Site distant inaccessible')
    }
    return errorResponse(400, 'URL invalide')
  }

  // 4. Fetch de la page (chaîne de redirections re-validée hop par hop)
  let page
  try {
    page = await fetchProtectedResource(inputUrl, {
      maxBytes: EXTERNAL_HTML_MAX_BYTES,
      accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    })
  } catch (error) {
    if (error instanceof ExternalFetchError) {
      if (error.kind === 'invalid_url' || error.kind === 'blocked_host') return errorResponse(400, 'URL invalide')
      return errorResponse(502, 'Site distant inaccessible')
    }
    return errorResponse(502, 'Site distant inaccessible')
  }

  if (page.contentType && !page.contentType.includes('html')) {
    return errorResponse(422, 'Impossible de lire cette page')
  }

  // 5. Extraction produit (JSON-LD puis balises meta)
  const html = page.buffer.toString('utf8')
  const extracted = extractProductFromHtml(html, page.finalUrl)
  const name = extracted.name?.slice(0, 300) ?? null
  // Une page exploitable = un nom, et au moins un prix ou une image —
  // sinon ce n'est vraisemblablement pas une page produit (ou un anti-bot).
  if (!name || (extracted.price === null && !extracted.image)) {
    return errorResponse(422, 'Impossible de lire cette page')
  }

  const merchant = merchantFromHostname(new URL(page.finalUrl).hostname)
  const currency = normalizeCurrencyCode(extracted.currency)

  // 6. Contexte tarifaire + conversion FCFA
  await connectMongoose()
  const pricingContext = await loadPricingContext()
  const priceFcfa = extracted.price !== null ? convertToFcfa(extracted.price, currency, pricingContext.rates) : null

  // 7. Matching visuel : embedding de l'image externe vs embeddings catalogue.
  //    L'URL de l'image vient d'une page non maîtrisée → même fetch protégé
  //    (validation DNS + redirections contrôlées) que la page elle-même.
  interface MatchEntry {
    doc: any
    visualScore: number | null
    confidence: Confidence
  }
  const visualEntries: MatchEntry[] = []
  if (extracted.image) {
    try {
      parsePublicUrl(extracted.image) // validation syntaxique avant fetch
      const imageFetch = await fetchProtectedResource(extracted.image, {
        maxBytes: EXTERNAL_IMAGE_MAX_BYTES,
        accept: 'image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.5',
      })
      const clearlyNotImage =
        imageFetch.contentType.startsWith('text/') || imageFetch.contentType.includes('json')
      if (!clearlyNotImage) {
        // Décodage hostile : validation stricte AVANT l'embedding — sharp sans
        // failOn 'none', format raster connu (SVG toujours rejeté), 25 Mpx max,
        // une seule page. computeImageEmbedding redécode ensuite en mode borné.
        const probe = sharp(imageFetch.buffer, { limitInputPixels: 25_000_000 })
        const meta = await probe.metadata()
        const formatOk = typeof meta.format === 'string' && ['jpeg', 'png', 'webp', 'avif'].includes(meta.format)
        const pixels = (meta.width ?? 0) * (meta.height ?? 0)
        if (!formatOk || !meta.width || !meta.height || pixels > 25_000_000 || (meta.pages ?? 1) > 1) {
          throw new Error('Image externe non supportée (format, dimensions ou pages)')
        }
        const { embedding } = await computeImageEmbedding(imageFetch.buffer, { maxInputPixels: 25_000_000 })
        const visualMatches = await findVisualMatches(embedding as ImageEmbedding, { limit: 3, minScore: 40 })
        for (const match of visualMatches) {
          visualEntries.push({
            doc: match.doc,
            visualScore: match.visualScore,
            confidence: match.visualScore !== null ? confidenceForVisualScore(match.visualScore) : 'low',
          })
        }
      }
    } catch (error) {
      // Image hotlink-protégée, illisible ou inaccessible : le matching texte prend le relais
      console.warn('[compare-external] image externe inexploitable:', error instanceof Error ? error.message : error)
    }
  }

  // 8. Matching texte (mots significatifs), hors produits déjà matchés visuellement
  const visualIds = visualEntries.map((entry) => String(entry.doc._id))
  let textDocs: any[] = []
  try {
    textDocs = await findTextMatches(name, { limit: 3, excludeIds: visualIds })
  } catch (error) {
    console.warn('[compare-external] matching texte indisponible:', error instanceof Error ? error.message : error)
  }
  const textEntries: MatchEntry[] = textDocs.map((doc) => ({ doc, visualScore: null, confidence: 'low' as Confidence }))

  // 9. Fusion dédupliquée — le visuel prime
  const merged: MatchEntry[] = []
  const seen = new Set<string>()
  for (const entry of [...visualEntries, ...textEntries]) {
    const id = String(entry.doc._id)
    if (seen.has(id)) continue
    seen.add(id)
    merged.push(entry)
    if (merged.length >= MAX_MATCHES) break
  }

  // 10. Formatage tarifé des matches — mêmes montants que la fiche/similaires
  const formatted = formatSimilarProducts(
    merged.map((entry) => entry.doc),
    pricingContext.shippingRates,
    pricingContext.defaults
  )
  const matches = formatted.map((f: any, index: number) => ({
    id: f.id,
    name: f.name,
    image: f.image,
    priceAmount: f.priceAmount,
    deliveredTotal: f.deliveredTotal,
    deliveredDuration: f.deliveredDuration,
    visualScore: merged[index].visualScore,
    confidence: merged[index].confidence,
  }))

  const best = merged[0] ?? null
  const matchConfidence: Confidence = best ? best.confidence : 'none'
  const bestVisualScore = best?.visualScore ?? null

  // 11. Persistance de l'observation — une insertion par appel réussi, même
  //     sans match (data marché gratuite). Ne doit jamais faire échouer la réponse.
  const observation = {
    // URL canonique : paramètres de tracking retirés, les autres conservés
    // (certains sites en ont besoin pour identifier le produit).
    url: canonicalizeExternalUrl(inputUrl).slice(0, 2000),
    merchant: merchant.slice(0, 120),
    name,
    originalPrice: extracted.price ?? undefined,
    currency: currency ?? undefined,
    priceFcfa,
    imageUrl: extracted.image?.slice(0, 1000),
    // Lien produit persisté seulement si la confiance le justifie — un match
    // faible ne doit pas polluer la data marché avec une association douteuse.
    productId: (matchConfidence === 'high' || matchConfidence === 'medium') && best ? (best.doc._id as any) : null,
    confidence: matchConfidence,
    matchScore: bestVisualScore,
  }
  await ExternalPriceObservation.create(observation).catch((error: unknown) => {
    console.warn('[compare-external] observation non persistée:', error instanceof Error ? error.message : error)
  })

  // 12. Garantie meilleur prix — le lien client est moins cher que notre total
  //     livré sur un match confiant : on évalue l'alignement (plancher de marge)
  //     et on crée une demande HITL pour l'admin. Jamais de données de marge
  //     exposées au public — seulement l'accusé de réception.
  let priceMatch: { outcome: string; message: string } | undefined
  if ((matchConfidence === 'high' || matchConfidence === 'medium') && best && priceFcfa && priceFcfa > 0) {
    try {
      const productDoc = await Product.findById(best.doc._id).select('name price price1688 price1688Currency').lean() as any
      const ourTotal = matches[0]?.deliveredTotal ?? productDoc?.price ?? 0
      if (productDoc && ourTotal > 0 && priceFcfa < ourTotal) {
        const LOCAL_MERCHANTS = /jumia\.sn|senego|dakar|\.sn$/i
        const externalIncludesShipping = LOCAL_MERCHANTS.test(merchant) || LOCAL_MERCHANTS.test(new URL(page.finalUrl).hostname)
        const verdict = evaluatePriceMatch({
          productId: String(productDoc._id),
          productName: productDoc.name,
          salePriceFcfa: ourTotal,
          price1688: productDoc.price1688,
          price1688Currency: productDoc.price1688Currency,
          externalPriceFcfa: priceFcfa,
          externalMerchant: merchant,
          externalIncludesShipping,
        })
        // Dédupe : un seul pending par (produit, url canonique)
        const canonicalUrl = canonicalizeExternalUrl(inputUrl).slice(0, 2000)
        const existing = await PriceMatchRequest.findOne({
          productId: productDoc._id,
          url: canonicalUrl,
          status: 'pending',
        })
        if (!existing) {
          await PriceMatchRequest.create({
            url: canonicalUrl,
            merchant: merchant.slice(0, 120),
            externalName: name?.slice(0, 300),
            externalPriceFcfa: priceFcfa,
            externalIncludesShipping,
            productId: productDoc._id,
            productName: productDoc.name,
            salePriceFcfa: ourTotal,
            price1688: productDoc.price1688,
            confidence: matchConfidence,
            matchScore: bestVisualScore,
            verdict: {
              outcome: verdict.outcome,
              floorPriceFcfa: verdict.floorPriceFcfa,
              suggestedPriceFcfa: verdict.suggestedPriceFcfa,
              marginPctAtSuggested: verdict.marginPctAtSuggested,
              deltaPct: verdict.deltaPct,
              explanation: verdict.explanation?.slice(0, 400),
            },
            contact,
          })
        }
        priceMatch = {
          outcome: verdict.outcome,
          message: verdict.outcome === 'matchable'
            ? 'Bonne nouvelle — ce lien est moins cher. Nous vérifions et revenons vers vous très vite avec une meilleure offre.'
            : verdict.outcome === 'already_cheaper'
              ? 'Notre prix livré est déjà inférieur ou égal à ce lien.'
              : 'Lien bien reçu — nous vérifions la comparabilité (transport inclus ou non) et revenons vers vous.',
        }
      } else if (productDoc && ourTotal > 0 && priceFcfa >= ourTotal) {
        priceMatch = {
          outcome: 'already_cheaper',
          message: 'Notre prix livré à Dakar est déjà inférieur ou égal à ce lien.',
        }
      }
    } catch (error) {
      console.warn('[compare-external] évaluation price-match impossible:', error instanceof Error ? error.message : error)
    }
  }

  return NextResponse.json({
    success: true,
    external: {
      url: inputUrl,
      merchant,
      name,
      image: extracted.image,
      originalPrice: extracted.price,
      currency,
      priceFcfa,
    },
    matches,
    matchConfidence,
    priceMatch,
  })
}

export async function POST(request: NextRequest) {
  try {
    return await handlePost(request)
  } catch (error) {
    // Jamais de stack trace exposée — le détail reste dans les logs serveur
    console.error('[compare-external] erreur inattendue:', error)
    return errorResponse(500, 'La comparaison est temporairement indisponible')
  }
}
