/**
 * Validation d'équivalence DDM ↔ candidats 1688 — prompt et extraction des verdicts.
 *
 * Source unique côté serveur pour la route /api/admin/reconcile-1688/validate.
 * Le prompt reprend tel quel celui validé dans le prototype scripts/1688/reconcile/validate.js
 * (cf. scripts/1688/reconcile/CHANTIER.md, 04/12/2026) — toute évolution doit être
 * répercutée sur le repli « agent » du script tant qu'il existe.
 */

export type ReconcileVerdict = 'meme_modele' | 'meme_type' | 'different'

export const VERDICTS: ReconcileVerdict[] = ['meme_modele', 'meme_type', 'different']

export interface ReconcileProductInput {
  name: string
  platform?: string
  sourceUrl?: string
  price1688?: number
  priceFcfa?: number
}

export interface ReconcileCandidateInput {
  offerId: string
  rank?: number
  title?: string
  priceCny?: number
  moq?: number
  salesCount?: number
  shopName?: string
  visualScore?: number
  excerpt?: string
}

export interface ReconcileVerdictResult {
  offerId: string
  verdict: ReconcileVerdict
  confidence: number
  reason: string
  priceNote: string
}

export function buildValidationPrompt(product: ReconcileProductInput, candidates: ReconcileCandidateInput[]): string {
  const lines = candidates.map((c, i) => [
    `### Candidat ${i + 1} — offre ${c.offerId}`,
    `Titre: ${c.title || '?'}`,
    `Prix carte: ¥${c.priceCny ?? '?'} · MOQ ${c.moq ?? '?'} · ventes ${c.salesCount ?? '?'} · vendeur ${c.shopName || '?'}`,
    `Score visuel 1688: ${c.visualScore ?? '?'} · rang recherche: ${c.rank ?? '?'}`,
    `Extrait fiche: ${c.excerpt || ''}`,
  ].join('\n')).join('\n\n')

  return `Tu es expert sourcing electronique/grand public Chine-Afrique. Un produit du catalogue DDM doit etre retrouve sur 1688 pour y reconcilier son prix d'achat. Juge si chaque candidat 1688 est LE MEME PRODUIT que la reference.

PRODUIT DE REFERENCE DDM
Nom: ${product.name}
Plateforme source actuelle: ${product.platform || '?'} (${product.sourceUrl || 'url inconnue'})
Prix d'achat actuel: ¥${product.price1688 ?? '?'} · prix de vente: ${product.priceFcfa ?? '?'} FCFA

CANDIDATS 1688 (recherche par image)
${lines}

REGLES DE JUGEMENT
- "meme_modele": meme produit, meme fonction, specs compatibles (capacite, puissance, connectique, modele). Le prix carte 1688 est souvent celui d'une variante minimale : signale-le dans priceNote mais ne penalise pas le verdict pour ca.
- "meme_type": meme famille/fonction mais modele ou specs incertains (capacite differente, version differente, variante non confirmable).
- "different": accessoire, piece, produit d'une autre famille, ou fonction differente — meme si la photo est proche (un PLC n'est pas une passerelle Modbus ; une coque/cable n'est pas un Raspberry Pi).
- Mefie-toi des prix aberrants dans les deux sens : tres bas = souvent accessoire ou variante minimale ; tres haut = souvent autre produit.
- confidence: 0-100. En dessous de 70 en meme_modele, precise ce qui manque dans reason.

FORMAT STRICT — reponds avec UNIQUEMENT ce tableau JSON, sans markdown ni texte autour:
[{"offerId":"<id>","verdict":"meme_modele|meme_type|different","confidence":<0-100>,"reason":"<15 mots max>","priceNote":"<fiabilite prix carte, 10 mots max>"}]
Un objet par candidat, dans l'ordre, tous les offerId presents.`
}

/** Extraction tolérante du tableau JSON de verdicts (mêmes règles que le prototype validé). */
export function extractVerdicts(text: string): ReconcileVerdictResult[] {
  const cleaned = String(text || '').replace(/```(?:json)?/g, '')
  const start = cleaned.indexOf('[')
  const end = cleaned.lastIndexOf(']')
  if (start === -1 || end <= start) throw new Error('pas de tableau JSON dans la réponse')
  const parsed: unknown = JSON.parse(cleaned.slice(start, end + 1))
  if (!Array.isArray(parsed) || parsed.length === 0) throw new Error('tableau verdicts vide')
  return parsed.map((v) => {
    const raw = (v || {}) as Record<string, unknown>
    return {
      offerId: String(raw.offerId || ''),
      verdict: VERDICTS.includes(raw.verdict as ReconcileVerdict) ? (raw.verdict as ReconcileVerdict) : 'different',
      confidence: Math.max(0, Math.min(100, Number(raw.confidence) || 0)),
      reason: String(raw.reason || '').slice(0, 200),
      priceNote: String(raw.priceNote || '').slice(0, 140),
    }
  })
}

/** Meilleur candidat validé : meme_modele d'abord, puis confiance décroissante. */
export function pickValidated<T extends { validation?: ReconcileVerdictResult | null }>(candidates: T[]): T | null {
  const scored = candidates
    .filter((c) => c.validation && c.validation.verdict !== 'different')
    .sort((a, b) => {
      const rank = (x: T) => (x.validation?.verdict === 'meme_modele' ? 0 : 1)
      return rank(a) - rank(b) || (b.validation?.confidence || 0) - (a.validation?.confidence || 0)
    })
  return scored[0] || null
}
