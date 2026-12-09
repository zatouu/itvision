/**
 * Repricing à l'application d'une réconciliation 1688 — fonctions pures.
 *
 * Deux mécanismes distincts :
 *
 * 1. Mise à l'échelle du pricing volume (priceTiers, b2bPrice) : ces montants sont
 *    stockés en absolu et ne suivent pas la baisse du prix source. On les rescale
 *    du ratio coût nouveau/ancien — la structure de remises (l'intention commerciale)
 *    est préservée, l'incohérence palier > prix unitaire devient impossible.
 *    Produit ancré marché : le prix unitaire ne bouge pas, rien ne doit être rescale.
 *
 * 2. Mapping des prix variantes fournisseur → variantes DDM : le prix carte 1688 est
 *    souvent une variante-leurre ; les vrais prix sont par variante. Le moteur
 *    (computeEffectivePricing) applique déjà la marge sur le coût variante et met
 *    paliers/wholesale à l'échelle — il ne manque que la donnée. Le mapping de noms
 *    (chinois ↔ français) est fait par LLM, appliqué seulement si non ambigu.
 */

export interface VolumeRescaleInput {
  oldPriceCny?: number | null
  newPriceCny?: number | null
  priceTiers?: Array<{ minQty?: number; maxQty?: number; price?: number; discount?: number }> | null
  b2bPrice?: number | null
  /** Produit ancré sur le marché sénégalais : le prix unitaire est invariant — ne rien rescale r*/
  anchored: boolean
}

export interface VolumeRescaleResult {
  priceTiers?: Array<{ minQty?: number; maxQty?: number; price: number; discount?: number }>
  b2bPrice?: number
  ratio: number
}

/** Arrondi commercial : 10 F sous 1 000, 100 F au-delà — cohérent avec les prix catalogue. */
function roundTier(price: number): number {
  if (price >= 1000) return Math.round(price / 100) * 100
  return Math.max(10, Math.round(price / 10) * 10)
}

/**
 * Rescale paliers et prix wholesale du ratio coût. Symétrique (hausse comme baisse),
 * borné aux ratios plausibles — au-delà c'est une anomalie de données, pas un repricing.
 * Retourne null s'il n'y a rien à faire (ancre, données manquantes, ratio ~1).
 */
export function rescaleVolumePricing(input: VolumeRescaleInput): VolumeRescaleResult | null {
  const { oldPriceCny, newPriceCny, anchored } = input
  if (anchored) return null
  if (!(oldPriceCny! > 0) || !(newPriceCny! > 0)) return null
  const ratio = newPriceCny! / oldPriceCny!
  if (ratio < 0.05 || ratio > 20) return null
  if (Math.abs(ratio - 1) < 0.02) return null

  const out: VolumeRescaleResult = { ratio }
  let touched = false

  if (Array.isArray(input.priceTiers) && input.priceTiers.length > 0) {
    out.priceTiers = input.priceTiers
      .filter((t) => typeof t?.price === 'number' && t.price! > 0)
      .map((t) => ({
        ...(typeof t.minQty === 'number' ? { minQty: t.minQty } : {}),
        ...(typeof t.maxQty === 'number' ? { maxQty: t.maxQty } : {}),
        ...(typeof t.discount === 'number' ? { discount: t.discount } : {}),
        price: roundTier(t.price! * ratio),
      }))
    if (out.priceTiers.length > 0) touched = true
  }

  if (typeof input.b2bPrice === 'number' && input.b2bPrice > 0) {
    out.b2bPrice = roundTier(input.b2bPrice * ratio)
    touched = true
  }

  return touched ? out : null
}

/* ── Mapping des variantes ─────────────────────────────────────────────── */

export interface SupplierVariantPrice {
  group?: string
  name: string
  price: number
}

export interface DdmVariantRef {
  groupName: string
  variantName: string
}

export function buildVariantMappingPrompt(
  productName: string,
  ddmVariants: DdmVariantRef[],
  supplierVariants: SupplierVariantPrice[]
): string {
  const ddmLines = ddmVariants.map((v) => `- [${v.groupName}] ${v.variantName}`).join('\n')
  const supLines = supplierVariants
    .filter((v) => v.price > 0)
    .map((v) => `- [${v.group || '?'}] ${v.name} — ¥${v.price}`)
    .join('\n')
  return `Tu es expert sourcing Chine-Afrique. On réconcilie les prix d'un produit avec sa fiche fournisseur 1688. Les noms de variantes fournisseur sont en chinois, ceux du catalogue DDM en français — mais ils décrivent les MEMES options (capacité, couleur, taille, modèle).

PRODUIT: ${productName}

VARIANTES CATALOGUE DDM:
${ddmLines}

VARIANTES FOURNISSEUR 1688 (avec prix réels en yuan):
${supLines}

Pour chaque variante DDM, trouve la variante fournisseur qui correspond EXACTEMENT (meme capacite, meme couleur, meme taille). Ne devine pas : si la correspondance est douteuse (plusieurs candidats plausibles, information manquante), ne mets pas de correspondance.

Réponds UNIQUEMENT en JSON valide, sans commentaire:
{"mappings": [{"ddm": "<nom exact variante DDM>", "fournisseur": "<nom exact variante 1688>", "confiance": 0-100, "raison": "courte"}]}`
}

export interface VariantMapping {
  ddm: string
  fournisseur: string
  confiance: number
}

/** Extraction tolérante du JSON de mapping — même philosophie que extractVerdicts. */
export function extractVariantMapping(text: string): VariantMapping[] {
  const m = text.match(/\{[\s\S]*"mappings"[\s\S]*\}/)
  if (!m) return []
  try {
    const parsed = JSON.parse(m[0])
    if (!Array.isArray(parsed?.mappings)) return []
    return parsed.mappings
      .filter((x: any) => typeof x?.ddm === 'string' && typeof x?.fournisseur === 'string')
      .map((x: any) => ({ ddm: x.ddm, fournisseur: x.fournisseur, confiance: Number(x.confiance) || 0 }))
  } catch {
    return []
  }
}

export interface VariantPriceUpdate {
  /** index groupe / index variante dans les variantGroups du produit */
  groupIndex: number
  variantIndex: number
  priceCny: number
  supplierVariantName: string
  confidence: number
}

/**
 * Résout le mapping LLM en mises à jour de prix variantes, avec garde-fous :
 * correspondance 1:1 stricte (une variante DDM = une seule variante fournisseur,
 * et réciproquement), confiance >= seuil, prix fournisseur positif.
 * Tout ce qui est ambigu est écarté — le prix produit global reste le repli.
 */
export function resolveVariantPriceUpdates(
  variantGroups: any[],
  supplierVariants: SupplierVariantPrice[],
  mappings: VariantMapping[],
  minConfidence = 80
): { updates: VariantPriceUpdate[]; skipped: string[] } {
  const updates: VariantPriceUpdate[] = []
  const skipped: string[] = []
  const priceByName = new Map<string, number>()
  for (const sv of supplierVariants) {
    if (sv.price > 0 && !priceByName.has(sv.name)) priceByName.set(sv.name, sv.price)
  }

  const confident = mappings.filter((m) => m.confiance >= minConfidence)
  const ddmCount = new Map<string, number>()
  const supCount = new Map<string, number>()
  for (const m of confident) {
    ddmCount.set(m.ddm, (ddmCount.get(m.ddm) || 0) + 1)
    supCount.set(m.fournisseur, (supCount.get(m.fournisseur) || 0) + 1)
  }

  const usedSupplier = new Set<string>()
  for (const m of confident) {
    if (ddmCount.get(m.ddm)! > 1 || supCount.get(m.fournisseur)! > 1) {
      skipped.push(`${m.ddm} (ambigu)`)
      continue
    }
    if (usedSupplier.has(m.fournisseur)) continue
    const price = priceByName.get(m.fournisseur)
    if (!(price! > 0)) {
      skipped.push(`${m.ddm} (prix fournisseur introuvable)`)
      continue
    }
    let found: { groupIndex: number; variantIndex: number } | null = null
    ;(variantGroups || []).forEach((g: any, gIdx: number) => {
      ;(Array.isArray(g?.variants) ? g.variants : []).forEach((v: any, vIdx: number) => {
        if (v?.name === m.ddm) found = { groupIndex: gIdx, variantIndex: vIdx }
      })
    })
    if (!found) {
      skipped.push(`${m.ddm} (introuvable catalogue)`)
      continue
    }
    usedSupplier.add(m.fournisseur)
    updates.push({
      groupIndex: (found as any).groupIndex,
      variantIndex: (found as any).variantIndex,
      priceCny: price!,
      supplierVariantName: m.fournisseur,
      confidence: m.confiance,
    })
  }
  for (const m of mappings.filter((x) => x.confiance < minConfidence)) {
    skipped.push(`${m.ddm} (confiance ${m.confiance}%)`)
  }
  return { updates, skipped }
}
