/**
 * Similarité catalogue — embeddings visuels (dHash bidirectionnel 128 bits +
 * histogramme couleur 8 bins, version 2) combinés à l'affinité catégorie/tags.
 *
 * Utilisé par :
 *  - GET /api/catalog/products/[id]   → produits similaires de la fiche (findSimilarProducts)
 *  - POST /api/catalog/compare-external → matching visuel/texte d'un produit externe
 *    (findVisualMatches / findTextMatches)
 *
 * Le score visuel réutilise `similarityScore` de lib/image-hash — la même formule
 * que la recherche par image (70 % forme / 30 % couleur, 0-100).
 *
 * Le catalogue fait ~860 produits : le scan en mémoire est acceptable, à condition
 * de ne projeter que les champs utiles (CATALOG_MATCH_PROJECTION).
 */

import mongoose from 'mongoose'
import Product from '@/lib/models/Product'
import { similarityScore, isValidEmbedding, type ImageEmbedding } from '@/lib/image-hash'
import { accentInsensitiveRegex, stripAccents } from '@/lib/search/accents'

/**
 * Filtre du catalogue public — reproduit exactement celui de la liste
 * /api/catalog/products (`isPublished: { $ne: false }` : un produit dont le
 * champ est absent est traité comme publié, seul `false` exclut).
 */
export const PUBLIC_CATALOG_FILTER: Record<string, unknown> = { isPublished: { $ne: false } }

/**
 * Projection minimale : tout ce que computeProductPricing, formatSimilarProducts
 * et le scoring consomment — jamais description/descriptionImages/specifications
 * (champs lourds inutiles ici).
 */
export const CATALOG_MATCH_PROJECTION: Record<string, 1> = {
  name: 1,
  tagline: 1,
  category: 1,
  condition: 1,
  tags: 1,
  image: 1,
  gallery: 1,
  features: 1,
  price: 1,
  baseCost: 1,
  marginRate: 1,
  currency: 1,
  price1688: 1,
  exchangeRate: 1,
  serviceFeeRate: 1,
  insuranceRate: 1,
  requiresQuote: 1,
  stockStatus: 1,
  stockQuantity: 1,
  leadTimeDays: 1,
  availabilityNote: 1,
  weightKg: 1,
  grossWeightKg: 1,
  netWeightKg: 1,
  lengthCm: 1,
  widthCm: 1,
  heightCm: 1,
  volumeM3: 1,
  minOrderQty: 1,
  priceTiers: 1,
  isFeatured: 1,
  createdAt: 1,
  sellerName: 1,
  sellerSlug: 1,
  sellerVerified: 1,
  sellerRating: 1,
  shopId: 1,
  'sourcing.platform': 1,
  shippingOverrides: 1,
  marketPriceFcfa: 1,
  marketPriceSource: 1,
  marketPriceUpdatedAt: 1,
  imageEmbedding: 1,
  imageEmbeddingVersion: 1,
  imageEmbeddingStatus: 1,
}

// ── Pondérations du scoring « produits similaires » ──
export const SIMILAR_CATEGORY_BONUS = 25
export const SIMILAR_TAG_BONUS = 5
export const SIMILAR_TAG_BONUS_MAX = 15
export const SIMILAR_MIN_SCORE = 20
export const SIMILAR_LIMIT = 4

/** Seuil de confiance visuelle pour le matching externe (aligné sur search-by-image). */
export const VISUAL_MATCH_MIN_SCORE = 40
export const VISUAL_HIGH_CONFIDENCE = 75
export const VISUAL_MEDIUM_CONFIDENCE = 55

export interface ScoredProduct {
  doc: any
  /** Score combiné final (visuel + bonus), 0-100+ */
  score: number
  /** Score purement visuel (null si l'un des deux embeddings est absent/invalide) */
  visualScore: number | null
}

function normalizeTags(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.map((t) => String(t ?? '').trim().toLowerCase()).filter(Boolean)
}

function countCommonTags(a: unknown, b: unknown): number {
  const tagsA = new Set(normalizeTags(a))
  if (tagsA.size === 0) return 0
  let common = 0
  for (const tag of new Set(normalizeTags(b))) {
    if (tagsA.has(tag)) common++
  }
  return common
}

function sameCategory(a: unknown, b: unknown): boolean {
  const ca = String(a ?? '').trim().toLowerCase()
  const cb = String(b ?? '').trim().toLowerCase()
  return ca.length > 0 && ca === cb
}

/**
 * Filtre « embedding exploitable en matching visuel » — reproduit exactement
 * celui de la recherche par image en production (search-by-image) :
 * embedding présent, imageEmbeddingStatus ≠ 'failed' (ou absent),
 * imageEmbeddingVersion = 2 (ou absent — legacy non versionné).
 */
export function hasUsableVisualEmbedding(candidate: any): boolean {
  if (!isValidEmbedding(candidate?.imageEmbedding)) return false
  if (candidate?.imageEmbeddingStatus === 'failed') return false
  const version = candidate?.imageEmbeddingVersion
  if (version !== undefined && version !== null && version !== 2) return false
  return true
}

/**
 * Score combiné d'un candidat face au produit source :
 *  - score visuel 0-100 si les deux embeddings sont valides ET exploitables
 *    (même filtre version/status que la recherche par image en production) ;
 *  - +25 catégorie identique, +5 par tag commun (plafond +15) ;
 *  - sans embedding, le score se limite aux bonus catégorie/tags.
 */
export function scoreCandidateAgainst(sourceProduct: any, candidate: any): { score: number; visualScore: number | null } {
  let visualScore: number | null = null
  if (isValidEmbedding(sourceProduct?.imageEmbedding) && hasUsableVisualEmbedding(candidate)) {
    visualScore = similarityScore(sourceProduct.imageEmbedding as ImageEmbedding, candidate.imageEmbedding as ImageEmbedding)
  }

  let bonus = 0
  if (sameCategory(sourceProduct?.category, candidate?.category)) bonus += SIMILAR_CATEGORY_BONUS
  bonus += Math.min(countCommonTags(sourceProduct?.tags, candidate?.tags) * SIMILAR_TAG_BONUS, SIMILAR_TAG_BONUS_MAX)

  return { score: (visualScore ?? 0) + bonus, visualScore }
}

function sortScored(scored: ScoredProduct[]): ScoredProduct[] {
  return scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    const fa = a.doc?.isFeatured ? 1 : 0
    const fb = b.doc?.isFeatured ? 1 : 0
    if (fb !== fa) return fb - fa
    const timeA = a.doc?.createdAt ? new Date(a.doc.createdAt).getTime() : 0
    const timeB = b.doc?.createdAt ? new Date(b.doc.createdAt).getTime() : 0
    return timeB - timeA
  })
}

export interface SimilarProductsResult {
  products: any[]
  /** 'scored' = similarité réelle ; 'fallback' = ancien comportement (catégorie + featured) */
  mode: 'scored' | 'fallback'
  /** Score par id de produit (mode 'scored' uniquement — utile au debug) */
  scores: Map<string, number>
}

/**
 * Produits similaires d'une fiche : scan du catalogue public, scoring combiné,
 * 4 meilleurs au-dessus du seuil. Si aucun candidat n'atteint le seuil, repli
 * sur l'ancien comportement (même catégorie, featured d'abord, 6 max).
 */
export async function findSimilarProducts(
  product: any,
  opts: { limit?: number; minScore?: number; fallbackLimit?: number } = {}
): Promise<SimilarProductsResult> {
  const limit = opts.limit ?? SIMILAR_LIMIT
  const minScore = opts.minScore ?? SIMILAR_MIN_SCORE
  const fallbackLimit = opts.fallbackLimit ?? 6

  const candidates = await Product.find({
    ...PUBLIC_CATALOG_FILTER,
    _id: { $ne: product._id },
  })
    .select(CATALOG_MATCH_PROJECTION)
    .lean()

  const scored: ScoredProduct[] = []
  for (const candidate of candidates as any[]) {
    const { score, visualScore } = scoreCandidateAgainst(product, candidate)
    if (score >= minScore) scored.push({ doc: candidate, score, visualScore })
  }

  if (scored.length > 0) {
    const best = sortScored(scored).slice(0, limit)
    return {
      products: best.map((s) => s.doc),
      mode: 'scored',
      scores: new Map(best.map((s) => [String(s.doc._id), s.score])),
    }
  }

  // Repli : ancien comportement naïf (même catégorie, featured d'abord)
  const fallbackQuery: Record<string, unknown> = {
    ...PUBLIC_CATALOG_FILTER,
    _id: { $ne: product._id },
  }
  if (product.category) fallbackQuery.category = product.category

  const fallback = await Product.find(fallbackQuery)
    .select(CATALOG_MATCH_PROJECTION)
    .sort({ isFeatured: -1, createdAt: -1 })
    .limit(fallbackLimit)
    .lean()

  return { products: fallback as any[], mode: 'fallback', scores: new Map() }
}

/**
 * Matching visuel pur (comparaison externe) : compare un embedding requête aux
 * embeddings du catalogue public, retourne les meilleurs au-dessus du seuil.
 */
export async function findVisualMatches(
  embedding: ImageEmbedding,
  opts: { limit?: number; minScore?: number } = {}
): Promise<ScoredProduct[]> {
  const limit = opts.limit ?? 3
  const minScore = opts.minScore ?? VISUAL_MATCH_MIN_SCORE

  // Même filtre que la recherche par image en production : statut ≠ 'failed'
  // (ou absent) et version = 2 (ou absente — legacy non versionné).
  const candidates = await Product.find({
    ...PUBLIC_CATALOG_FILTER,
    imageEmbedding: { $exists: true, $ne: null },
    $and: [
      {
        $or: [
          { imageEmbeddingStatus: { $ne: 'failed' } },
          { imageEmbeddingStatus: { $exists: false } },
        ],
      },
      {
        $or: [
          { imageEmbeddingVersion: 2 },
          { imageEmbeddingVersion: { $exists: false } },
        ],
      },
    ],
  })
    .select(CATALOG_MATCH_PROJECTION)
    .lean()

  const scored: ScoredProduct[] = []
  for (const candidate of candidates as any[]) {
    if (!isValidEmbedding(candidate.imageEmbedding)) continue
    const visualScore = similarityScore(embedding, candidate.imageEmbedding as ImageEmbedding)
    if (visualScore >= minScore) scored.push({ doc: candidate, score: visualScore, visualScore })
  }

  return sortScored(scored).slice(0, limit)
}

// Mots vides fr/en écartés du matching texte (les mots significatifs portent le sens)
const TEXT_MATCH_STOPWORDS = new Set([
  'avec', 'pour', 'dans', 'plus', 'sans', 'sous', 'sur', 'une', 'des', 'les', 'aux', 'ces', 'ses',
  'the', 'and', 'with', 'for', 'from', 'pcs', 'piece', 'pieces', 'pièce', 'pièces', 'pack', 'unit', 'units',
])

/**
 * Mots significatifs d'un nom de produit externe : plus de 3 lettres, hors mots
 * vides, dédupliqués (forme désaccentuée pour le regroupement).
 */
export function significantTerms(name: string, maxTerms = 6): string[] {
  const seen = new Set<string>()
  const terms: string[] = []
  for (const raw of name.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    const word = raw.trim()
    if (word.length <= 3) continue
    if (!/[\p{L}]/u.test(word)) continue // au moins une lettre (écarte les nombres purs)
    if (TEXT_MATCH_STOPWORDS.has(word) || TEXT_MATCH_STOPWORDS.has(stripAccents(word))) continue
    const key = stripAccents(word)
    if (seen.has(key)) continue
    seen.add(key)
    terms.push(word)
    if (terms.length >= maxTerms) break
  }
  return terms
}

/**
 * Matching texte simple : regex OU des mots significatifs sur nom/tags/catégorie
 * du catalogue public. Classement naïf par nombre de termes distincts matchés.
 */
export async function findTextMatches(
  name: string,
  opts: { limit?: number; excludeIds?: string[] } = {}
): Promise<any[]> {
  const limit = opts.limit ?? 3
  const terms = significantTerms(name)
  if (terms.length === 0) return []

  const or = terms.flatMap((term) => {
    const rx = accentInsensitiveRegex(term)
    return [
      { name: { $regex: rx, $options: 'i' } },
      { tags: { $regex: rx, $options: 'i' } },
      { category: { $regex: rx, $options: 'i' } },
    ]
  })

  const query: Record<string, unknown> = { ...PUBLIC_CATALOG_FILTER, $or: or }
  if (opts.excludeIds && opts.excludeIds.length > 0) {
    // _id est ObjectId en base : une exclusion par chaîne ne matcherait jamais
    const objectIds = opts.excludeIds
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id))
    if (objectIds.length > 0) query._id = { $nin: objectIds }
  }

  const hits = await Product.find(query)
    .select(CATALOG_MATCH_PROJECTION)
    .limit(40)
    .lean()

  // Classement en mémoire : nombre de termes distincts retrouvés dans nom+catégorie+tags
  const ranked = (hits as any[])
    .map((doc) => {
      const haystack = stripAccents(
        [String(doc.name ?? ''), String(doc.category ?? ''), ...normalizeTags(doc.tags)].join(' ').toLowerCase()
      )
      let matched = 0
      for (const term of terms) {
        if (haystack.includes(stripAccents(term))) matched++
      }
      return { doc, matched }
    })
    .filter((r) => r.matched > 0)
    .sort((a, b) => b.matched - a.matched)

  return ranked.slice(0, limit).map((r) => r.doc)
}
