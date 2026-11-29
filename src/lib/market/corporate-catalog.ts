/**
 * Catalogue B2B « IT Vision » — règle métier unique.
 *
 * ⚠️ RÈGLE : les clients entreprises ne voient QUE les produits IT Vision.
 * Un produit de vendeur tiers (`shopId` renseigné, créé via /api/vendor/products)
 * est EXCLU du catalogue corporate, même s'il est taggé `corporateVisible` :
 * l'exposer reviendrait à mettre les clients B2B d'IT Vision face à la
 * concurrence directe des vendeurs DDM+.
 *
 * La curation ITV reste possible sur ses propres produits :
 *   - `corporateVisible: true`  → mis en avant B2B
 *   - `channels: ['corporate']` → publié aussi sur le canal corporate
 *   - fallback : produits ITV des catégories tech avec un prix (historique)
 *
 * Utilisé par la vitrine publique (/corporate-produits) et l'API
 * (/api/corporate/products) — une seule source pour éviter les divergences.
 */
import { CATEGORY_TREE_SLUGS } from '../catalog/category-tree'

/** Termes de recherche des catégories tech ITV (fallback historique, textes libres). */
export const CORPORATE_CATEGORY_TERMS = Array.from(new Set([
  'camera', 'caméra', 'videosurveillance', 'vidéosurveillance', 'cctv', 'hikvision', 'dahua', 'nvr', 'dvr',
  "contrôle d'accès", "controle d'acces", 'biométrique', 'biometrique', 'badge', 'rfid', 'serrure', 'empreinte', 'pointeuse', 'badgeuse',
  'alarme', 'alarm', 'détecteur', 'detecteur', 'sirène', 'sirene', 'intrusion', 'capteur',
  'réseau', 'reseau', 'wifi', 'wi-fi', 'switch', 'poe', 'routeur', 'câble', 'cable', 'onduleur', 'ups', 'serveur',
  'domotique', 'smart home', 'maison intelligente', 'automatisation', 'tuya', 'zigbee', 'sonoff',
  'gadget', 'objet connecté', 'support', 'adaptateur',
  'incendie', 'fumée', 'fumee', 'extincteur', 'détection incendie',
]))

/**
 * Slugs de l'arborescence catalogue relevant du métier ITV (sécurité, réseau,
 * domotique, énergie technique). Les produits reclassés portent ces slugs.
 */
export const CORPORATE_CATEGORY_SLUGS = [
  'securite', 'videosurveillance', 'controle-acces', 'alarme-intrusion', 'interphones', 'serrures-connectees', 'incendie', 'traceurs-gps',
  'domotique', 'eclairage-connecte', 'prises-interrupteurs', 'capteurs', 'assistants-vocaux', 'motorisation',
  'reseau-informatique', 'cables', 'onduleurs', 'racks-baies', 'mobilier-technique',
]

export function corporateCategoryRegexes(): RegExp[] {
  return CORPORATE_CATEGORY_TERMS.map(t => new RegExp(escapeRegex(t), 'i'))
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Boutiques ITV (si un jour la boutique officielle est un Shop DDM+). */
export function itvShopIds(): string[] {
  return (process.env.ITV_SHOP_IDS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
}

/** Clause « produit ITV » : pas de shopId (produit ITV) ou boutique ITV déclarée. */
export function itvOwnProductClause(): Record<string, unknown> {
  const ids = itvShopIds()
  return {
    $or: [
      { shopId: { $exists: false } },
      { shopId: null },
      ...(ids.length > 0 ? [{ shopId: { $in: ids } }] : []),
    ],
  }
}

export interface CorporateCatalogParams {
  /** Recherche texte sur le nom (optionnelle). */
  search?: string
  /** Filtre catégorie exacte (optionnel). */
  category?: string
  /** Inclure le fallback catégories tech (défaut true — comportement vitrine). */
  includeCategoryFallback?: boolean
}

/**
 * Filtre Mongo du catalogue corporate. Retourne un filtre prêt pour
 * `Product.find(...)`.
 */
export function corporateCatalogFilter(params: CorporateCatalogParams = {}): Record<string, unknown> {
  const { search, category, includeCategoryFallback = true } = params

  const and: Record<string, unknown>[] = [itvOwnProductClause()]

  const curated = { $or: [{ corporateVisible: true }, { channels: { $in: ['corporate'] } }] }
  if (includeCategoryFallback) {
    const fallback = {
      $and: [
        {
          $or: [
            { category: { $in: CORPORATE_CATEGORY_SLUGS } },
            // Textes libres hors arborescence (produits non encore reclassés)
            { category: { $nin: CATEGORY_TREE_SLUGS, $in: corporateCategoryRegexes() } },
          ],
        },
        { $or: [{ b2bPrice: { $gt: 0 } }, { price: { $gt: 0 } }] },
      ],
    }
    and.push({ $or: [curated, fallback] })
  } else {
    and.push(curated)
  }

  if (search) and.push({ name: new RegExp(escapeRegex(search), 'i') })
  if (category) and.push({ category: new RegExp(`^${escapeRegex(category)}$`, 'i') })

  return { isPublished: { $ne: false }, $and: and }
}

/**
 * Le corporate ne révèle jamais que le produit vient du sourcing import : ni plateforme, ni « sourcé »,
 * ni origine Chine dans les textes visibles. Un produit y est un produit IT Vision, avec son prix.
 */
const SOURCING_RE = /1688|taobao|aliexpress|alibaba|sourc[ée]|sourcing|import\s+chine|catalogue\s+import|\bchine\b|\bchinois\b|\bexw\b|dongguan|guangzhou/i

/** Slogan/accroche : supprimé entièrement s'il trahit le sourcing (souvent « Sourcé 1688 • fournisseur »). */
export function corporateTagline(tagline?: string): string | undefined {
  const t = (tagline || '').trim()
  return t && !SOURCING_RE.test(t) ? t : undefined
}

/** Description : les phrases qui trahissent le sourcing sont retirées, le reste est conservé. */
export function corporateDescription(text?: string): string | undefined {
  const t = (text || '').trim()
  if (!t) return undefined
  if (SOURCING_RE.test(t)) {
    const kept = t.split(/(?<=[.!?…])\s+|\n+/).map(s => s.trim()).filter(s => s && !SOURCING_RE.test(s)).join(' ')
    return kept || undefined
  }
  return t
}

/** Caractéristiques : celles qui trahissent le sourcing sont retirées. */
export function corporateFeatures(features?: unknown): string[] {
  if (!Array.isArray(features)) return []
  return features.filter((f): f is string => typeof f === 'string' && !!f.trim() && !SOURCING_RE.test(f))
}

/** Catégorie brute : masquée si elle nomme le sourcing (« Import Chine », « Catalogue import Chine »). */
export function corporateCategory(category?: string): string | undefined {
  const c = (category || '').trim()
  return c && !SOURCING_RE.test(c) ? c : undefined
}
