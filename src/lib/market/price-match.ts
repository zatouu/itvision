/**
 * Garantie meilleur prix — moteur de décision « peut-on s'aligner ? ».
 *
 * Entrées : produit DDM (coût ¥, prix de vente), prix externe total FCFA.
 * Règles métier :
 *  - on ne s'aligne JAMAIS sous le plancher = coût importé × (1 + marge plancher dégressive,
 *    même grille que importUnitMarginFloor) — vendre à perte n'est pas une option ;
 *  - si l'écart est couvrable, proposition = prix externe −2 % (on fait mieux, pas juste pareil),
 *    sans jamais descendre sous le plancher ni remonter au-dessus du prix public actuel ;
 *  - la décision finale reste HUMAINE (HITL) : ce module produit une recommandation
 *    et les chiffres qui la fondent, pas une application automatique.
 *  - honnêteté de comparaison : un prix externe hors transport/douane n'est pas comparable
 *    à notre prix tout compris — `externalIncludesShipping=false` dégrade la confiance.
 */

import { importUnitMarginFloor, sourceCurrencyRate } from '@/lib/pricing/constants'

export interface PriceMatchInput {
  productId: string
  productName: string
  /** Prix de vente public actuel TTC FCFA. */
  salePriceFcfa: number
  /** Coût d'achat en ¥ (transport Chine inclus, déjà converti le cas échéant). */
  price1688?: number
  price1688Currency?: string
  /** Prix externe observé, converti en FCFA. */
  externalPriceFcfa: number
  externalMerchant?: string
  /** true si le prix externe inclut livraison jusqu'au Sénégal (rare hors Jumia/local). */
  externalIncludesShipping?: boolean
}

export interface PriceMatchVerdict {
  outcome: 'matchable' | 'already_cheaper' | 'floor_too_high' | 'not_comparable'
  /** Prix plancher absolu en FCFA (coût × marge plancher). */
  floorPriceFcfa: number
  /** Prix proposé si matchable (externe −2 %, borné plancher/prix actuel). */
  suggestedPriceFcfa?: number
  /** Marge nette conservée au prix proposé, en % du coût. */
  marginPctAtSuggested?: number
  externalPriceFcfa: number
  salePriceFcfa: number
  /** Écart externe vs prix actuel : négatif = l'externe est moins cher que nous. */
  deltaPct: number
  explanation: string
}

export function evaluatePriceMatch(input: PriceMatchInput, exchangeRate = 100): PriceMatchVerdict {
  const { salePriceFcfa, externalPriceFcfa } = input
  const rate = input.price1688Currency ? sourceCurrencyRate(input.price1688Currency) : exchangeRate
  const costFcfa = input.price1688 && input.price1688 > 0 ? input.price1688 * (rate || exchangeRate) : 0
  // Plancher : coût + marge plancher dégressive (100/75/50 %). Sans coût connu, plancher = 60 % du prix public.
  const marginFloor = costFcfa > 0 ? importUnitMarginFloor(costFcfa) : 0.5
  const floorPriceFcfa = costFcfa > 0 ? Math.round(costFcfa * (1 + marginFloor)) : Math.round(salePriceFcfa * 0.6)

  const deltaPct = salePriceFcfa > 0 ? Math.round(((externalPriceFcfa - salePriceFcfa) / salePriceFcfa) * 1000) / 10 : 0

  if (externalPriceFcfa >= salePriceFcfa) {
    return {
      outcome: 'already_cheaper',
      floorPriceFcfa,
      externalPriceFcfa,
      salePriceFcfa,
      deltaPct,
      explanation: 'Notre prix est déjà inférieur ou égal au lien posté — le client n\'a pas trouvé moins cher.',
    }
  }

  if (input.externalIncludesShipping === false) {
    return {
      outcome: 'not_comparable',
      floorPriceFcfa,
      externalPriceFcfa,
      salePriceFcfa,
      deltaPct,
      explanation: 'Le prix externe semble hors transport/douane — pas comparable à notre prix tout compris livré à Dakar. À vérifier manuellement avant toute réponse.',
    }
  }

  if (externalPriceFcfa < floorPriceFcfa) {
    return {
      outcome: 'floor_too_high',
      floorPriceFcfa,
      externalPriceFcfa,
      salePriceFcfa,
      deltaPct,
      explanation: `S'aligner à ${externalPriceFcfa} F passerait sous le plancher de marge (${floorPriceFcfa} F). Déclin possible avec explication honnête, ou révision du coût d'achat via réconciliation 1688.`,
    }
  }

  const suggested = Math.min(salePriceFcfa, Math.max(floorPriceFcfa, Math.round(externalPriceFcfa * 0.98)))
  const marginPct = costFcfa > 0 ? Math.round(((suggested - costFcfa) / costFcfa) * 1000) / 10 : undefined
  return {
    outcome: 'matchable',
    floorPriceFcfa,
    suggestedPriceFcfa: suggested,
    marginPctAtSuggested: marginPct,
    externalPriceFcfa,
    salePriceFcfa,
    deltaPct,
    explanation: `Alignement possible : proposer ${suggested} F (−2 % sous le concurrent) en gardant ${marginPct ?? '?'} % de marge sur coût.`,
  }
}
