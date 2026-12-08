import { NextRequest, NextResponse } from 'next/server'
import { verifyAuthServer } from '@/lib/auth-server'
import { applyRateLimit, apiRateLimiter } from '@/lib/rate-limiter'
import { qwenChat, type ChatMessage } from '@/lib/ai/qwen'
import {
  buildValidationPrompt,
  extractVerdicts,
  type ReconcileCandidateInput,
  type ReconcileProductInput,
} from '@/lib/reconcile/verdicts'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const ALLOWED_ROLES = ['ADMIN', 'SUPER_ADMIN', 'PRODUCT_MANAGER']
const MAX_CANDIDATES = 10

/**
 * Validation d'équivalence produit DDM ↔ candidats 1688 par le LLM serveur,
 * SANS passer par l'agent ReAct (qui gaspille des itérations outils et enveloppe
 * la réponse). Route dédiée au traitement en lot — cf. scripts/1688/reconcile/CHANTIER.md.
 *
 * Entrée : { product: { name, platform?, sourceUrl?, price1688?, priceFcfa? },
 *            candidates: [{ offerId, rank?, title?, priceCny?, moq?, salesCount?, shopName?, visualScore?, excerpt? }] }
 * Sortie : { success, model, source, verdicts: [{ offerId, verdict, confidence, reason, priceNote }] }
 */

function cleanText(value: unknown, max: number): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined
}

function cleanNum(value: unknown): number | undefined {
  const n = Number(value)
  return Number.isFinite(n) ? n : undefined
}

function sanitizeProduct(raw: unknown): ReconcileProductInput | null {
  if (!raw || typeof raw !== 'object') return null
  const p = raw as Record<string, unknown>
  const name = cleanText(p.name, 300)
  if (!name) return null
  return {
    name,
    platform: cleanText(p.platform, 30),
    sourceUrl: cleanText(p.sourceUrl, 300),
    price1688: cleanNum(p.price1688),
    priceFcfa: cleanNum(p.priceFcfa),
  }
}

function sanitizeCandidate(raw: unknown): ReconcileCandidateInput | null {
  if (!raw || typeof raw !== 'object') return null
  const c = raw as Record<string, unknown>
  const offerId = cleanText(c.offerId, 30)
  if (!offerId) return null
  return {
    offerId,
    rank: cleanNum(c.rank),
    title: cleanText(c.title, 300),
    priceCny: cleanNum(c.priceCny),
    moq: cleanNum(c.moq),
    salesCount: cleanNum(c.salesCount),
    shopName: cleanText(c.shopName, 150),
    visualScore: cleanNum(c.visualScore),
    excerpt: cleanText(c.excerpt, 300),
  }
}

export async function POST(request: NextRequest) {
  const rateLimitResponse = await applyRateLimit(request, apiRateLimiter)
  if (rateLimitResponse) return rateLimitResponse
  const auth = await verifyAuthServer(request)
  if (!auth.isAuthenticated || !auth.user) {
    return NextResponse.json({ error: auth.error || 'Non authentifié' }, { status: 401 })
  }
  if (!ALLOWED_ROLES.includes(String(auth.user.role || '').toUpperCase())) {
    return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  }

  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Payload invalide' }, { status: 400 })
  }
  const raw = body as Record<string, unknown>
  const product = sanitizeProduct(raw.product)
  if (!product) return NextResponse.json({ error: 'product.name requis' }, { status: 400 })
  const candidates = (Array.isArray(raw.candidates) ? raw.candidates : [])
    .slice(0, MAX_CANDIDATES)
    .map(sanitizeCandidate)
    .filter(Boolean) as ReconcileCandidateInput[]
  if (candidates.length === 0) return NextResponse.json({ error: 'Aucun candidat valide' }, { status: 400 })

  const messages: ChatMessage[] = [{ role: 'user', content: buildValidationPrompt(product, candidates) }]

  let result
  let verdicts
  let lastParseError: Error | null = null
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      result = await qwenChat(messages, 1500)
    } catch (error) {
      console.error('[reconcile-1688/validate] LLM indisponible:', (error as Error)?.message)
      return NextResponse.json({ error: 'Service LLM indisponible' }, { status: 503 })
    }
    try {
      verdicts = extractVerdicts(result.text)
      break
    } catch (error) {
      lastParseError = error as Error
      // Une seule relance, avec instruction de réparation explicite.
      messages.push(
        { role: 'assistant', content: result.text.slice(0, 2000) },
        { role: 'user', content: 'Ta réponse n\'est pas un JSON exploitable. Renvoie UNIQUEMENT le tableau JSON demandé, sans markdown ni texte autour.' },
      )
    }
  }
  if (!verdicts) {
    console.error('[reconcile-1688/validate] extraction impossible:', lastParseError?.message)
    return NextResponse.json({ error: 'Réponse LLM non exploitable' }, { status: 502 })
  }

  return NextResponse.json({
    success: true,
    model: result!.model,
    source: result!.source,
    verdicts,
  })
}
