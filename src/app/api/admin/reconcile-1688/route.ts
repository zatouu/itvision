import { NextRequest, NextResponse } from 'next/server'
import { verifyAuthServer } from '@/lib/auth-server'
import { connectMongoose } from '@/lib/mongoose'
import { applyRateLimit, apiRateLimiter } from '@/lib/rate-limiter'
import ReconcileRun, { type IReconcileEntry } from '@/lib/models/ReconcileRun'
import Product from '@/lib/models/Product'
import { qwenChat } from '@/lib/ai/qwen'
import {
  buildVariantMappingPrompt,
  extractVariantMapping,
  rescaleVolumePricing,
  resolveVariantPriceUpdates,
} from '@/lib/reconcile/reprice'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const ALLOWED_ROLES = ['ADMIN', 'SUPER_ADMIN', 'PRODUCT_MANAGER']
const MAX_ENTRIES = 200
const MAX_CANDIDATES = 15

async function requireStaff(request: NextRequest) {
  const rateLimitResponse = await applyRateLimit(request, apiRateLimiter)
  if (rateLimitResponse) return { response: rateLimitResponse }
  const auth = await verifyAuthServer(request)
  if (!auth.isAuthenticated || !auth.user) {
    return { response: NextResponse.json({ error: auth.error || 'Non authentifié' }, { status: 401 }) }
  }
  if (!ALLOWED_ROLES.includes(String(auth.user.role || '').toUpperCase())) {
    return { response: NextResponse.json({ error: 'Accès refusé' }, { status: 403 }) }
  }
  return { auth }
}

function cleanText(value: unknown, max: number): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined
}

function cleanNum(value: unknown): number | undefined {
  const n = Number(value)
  return Number.isFinite(n) ? n : undefined
}

function sanitizeEntry(raw: unknown): IReconcileEntry | null {
  if (!raw || typeof raw !== 'object') return null
  const e = raw as Record<string, unknown>
  const productId = cleanText(e.productId, 40)
  const name = cleanText(e.name, 300)
  if (!productId || !name) return null
  const candidates = (Array.isArray(e.candidates) ? e.candidates : [])
    .slice(0, MAX_CANDIDATES)
    .map((c: unknown) => {
      if (!c || typeof c !== 'object') return null
      const o = c as Record<string, unknown>
      const offerId = cleanText(o.offerId, 30)
      if (!offerId) return null
      const verdict = ['meme_modele', 'meme_type', 'different'].includes(String(o.verdict)) ? o.verdict as IReconcileEntry['candidates'][number]['verdict'] : undefined
      return {
        offerId,
        offerUrl: cleanText(o.offerUrl, 300),
        title: cleanText(o.title, 300),
        priceCny: cleanNum(o.priceCny),
        moq: cleanNum(o.moq),
        salesCount: cleanNum(o.salesCount),
        shopName: cleanText(o.shopName, 150),
        imageUrl: cleanText(o.imageUrl, 400),
        visualScore: cleanNum(o.visualScore),
        rank: cleanNum(o.rank),
        verdict,
        confidence: cleanNum(o.confidence),
        reason: cleanText(o.reason, 250),
        priceNote: cleanText(o.priceNote, 180),
        priceReliability: cleanText(o.priceReliability, 40),
        offerDetail: o.offerDetail && typeof o.offerDetail === 'object' ? {
          pagePrice: cleanNum((o.offerDetail as Record<string, unknown>).pagePrice),
          variantMin: cleanNum((o.offerDetail as Record<string, unknown>).variantMin),
          variantMax: cleanNum((o.offerDetail as Record<string, unknown>).variantMax),
          variantCount: cleanNum((o.offerDetail as Record<string, unknown>).variantCount),
          variantUniform: (o.offerDetail as Record<string, unknown>).variantUniform === true,
          variantPrices: Array.isArray((o.offerDetail as Record<string, unknown>).variantPrices)
            ? ((o.offerDetail as Record<string, unknown>).variantPrices as unknown[])
                .slice(0, 60)
                .map((vp) => {
                  if (!vp || typeof vp !== 'object') return null
                  const v = vp as Record<string, unknown>
                  const name = cleanText(v.name, 120)
                  const price = cleanNum(v.price)
                  if (!name || !(price! > 0)) return null
                  return { group: cleanText(v.group, 80), name, price: price! }
                })
                .filter(Boolean) as Array<{ group?: string; name: string; price: number }>
            : undefined,
        } : undefined,
      }
    })
    .filter(Boolean) as IReconcileEntry['candidates']
  return {
    productId,
    name,
    platform: cleanText(e.platform, 30),
    sourceUrl: cleanText(e.sourceUrl, 300),
    image: cleanText(e.image, 400),
    priceFcfa: cleanNum(e.priceFcfa),
    price1688: cleanNum(e.price1688),
    searchUrl: cleanText(e.searchUrl, 500),
    imageId: cleanText(e.imageId, 40),
    candidates,
    error: cleanText(e.error, 300),
    status: 'pending',
  }
}

function recomputeSummary(run: { entries: IReconcileEntry[]; summary: { total: number; withCandidates: number; validated: number; errors: number; applied: number } }) {
  const entries = run.entries || []
  run.summary.total = entries.length
  run.summary.withCandidates = entries.filter((e) => e.candidates.length > 0).length
  run.summary.validated = entries.filter((e) => e.candidates.some((c) => c.verdict === 'meme_modele')).length
  run.summary.errors = entries.filter((e) => e.error).length
  run.summary.applied = entries.filter((e) => e.status === 'applied').length
}

export async function GET(request: NextRequest) {
  const staff = await requireStaff(request)
  if (staff.response) return staff.response
  await connectMongoose()

  const runId = request.nextUrl.searchParams.get('runId')
  if (runId) {
    if (!/^[a-f0-9]{24}$/i.test(runId)) return NextResponse.json({ error: 'runId invalide' }, { status: 400 })
    const run = await ReconcileRun.findById(runId).lean()
    if (!run) return NextResponse.json({ error: 'Run introuvable' }, { status: 404 })

    // Hydratation : l'image figée au moment du run peut être morte depuis
    // (re-localisation, nettoyage) — on sert toujours l'image ACTUELLE du
    // produit quand elle existe, en repli sur l'image figée sinon.
    try {
      const { default: Product } = await import('@/lib/models/Product')
      const { firstImage } = await import('@/lib/media')
      const ids = (run.entries || []).map((e: any) => e.productId).filter((x: any) => /^[a-f0-9]{24}$/i.test(x || ''))
      if (ids.length) {
        const products = await Product.find({ _id: { $in: ids } }, { image: 1, gallery: 1, name: 1, price: 1, price1688: 1, marketPriceFcfa: 1 }).lean() as any[]
        const liveImage = new Map<string, string>()
        const liveProduct = new Map<string, any>()
        for (const p of products) {
          const img = firstImage([p.image, ...(Array.isArray(p.gallery) ? p.gallery : [])])
          if (img) liveImage.set(String(p._id), img)
          liveProduct.set(String(p._id), {
            name: p.name,
            price: p.price,
            price1688: p.price1688,
            marketPriceFcfa: p.marketPriceFcfa,
          })
        }
        for (const e of (run.entries || []) as any[]) {
          const live = liveImage.get(e.productId)
          if (live) e.image = live
          const lp = liveProduct.get(e.productId)
          if (lp) e.liveProduct = lp
        }
      }
    } catch (err) {
      console.warn('[reconcile-1688] hydratation images:', (err as Error)?.message)
    }
    return NextResponse.json({ success: true, run })
  }

  // include=productIds : les productIds de chaque run sans les entrées complètes —
  // utilisé par le traitement en lot pour ne pas retraiter un produit déjà versé.
  if (request.nextUrl.searchParams.get('include') === 'productIds') {
    const runs = await ReconcileRun.find({}, { 'entries.productId': 1 }).sort({ createdAt: -1 }).limit(30).lean()
    const light = runs.map((run) => {
      const { entries, ...rest } = run as unknown as { entries?: { productId?: string }[] } & Record<string, unknown>
      return { ...rest, productIds: (entries || []).map((e) => e.productId).filter(Boolean) }
    })
    return NextResponse.json({ success: true, runs: light })
  }

  const runs = await ReconcileRun.find({}, { entries: 0 }).sort({ createdAt: -1 }).limit(30).lean()
  return NextResponse.json({ success: true, runs })
}

export async function POST(request: NextRequest) {
  const staff = await requireStaff(request)
  if (staff.response) return staff.response
  const auth = staff.auth!

  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Payload invalide' }, { status: 400 })
  const raw = body as Record<string, unknown>
  const action = typeof raw.action === 'string' ? raw.action : 'upload'

  await connectMongoose()

  if (action === 'upload') {
    const entries = (Array.isArray(raw.entries) ? raw.entries : [])
      .slice(0, MAX_ENTRIES)
      .map(sanitizeEntry)
      .filter(Boolean) as IReconcileEntry[]
    if (entries.length === 0) return NextResponse.json({ error: 'Aucune entrée valide' }, { status: 400 })
    const run = new ReconcileRun({
      label: cleanText(raw.label, 200),
      llmModel: cleanText(raw.llmModel ?? raw.model, 100),
      entries,
      summary: { total: 0, withCandidates: 0, validated: 0, errors: 0, applied: 0 },
    })
    recomputeSummary(run)
    await run.save()
    return NextResponse.json({ success: true, runId: String(run._id), summary: run.summary })
  }

  if (action === 'delete') {
    const runId = String(raw.runId || '')
    if (!/^[a-f0-9]{24}$/i.test(runId)) return NextResponse.json({ error: 'runId invalide' }, { status: 400 })
    const res = await ReconcileRun.deleteOne({ _id: runId })
    if (!res.deletedCount) return NextResponse.json({ error: 'Run introuvable' }, { status: 404 })
    return NextResponse.json({ success: true })
  }

  if (action === 'apply') {
    const runId = String(raw.runId || '')
    const productId = String(raw.productId || '')
    if (!/^[a-f0-9]{24}$/i.test(runId)) return NextResponse.json({ error: 'runId invalide' }, { status: 400 })
    const run = await ReconcileRun.findById(runId)
    if (!run) return NextResponse.json({ error: 'Run introuvable' }, { status: 404 })
    const entry = run.entries.find((e: IReconcileEntry) => e.productId === productId)
    if (!entry) return NextResponse.json({ error: 'Entrée introuvable' }, { status: 404 })
    if (entry.status !== 'approved') return NextResponse.json({ error: 'Entrée non approuvée' }, { status: 400 })
    const candidate = entry.candidates.find((c: { offerId: string }) => c.offerId === entry.approvedOfferId)
    if (!candidate || !(candidate.priceCny! > 0)) return NextResponse.json({ error: 'Candidat approuvé sans prix' }, { status: 400 })
    // Prix conservateur : le prix carte est souvent celui d'une variante leurre.
    // Si la fiche a été ouverte (phase 2), on applique le minimum des vraies variantes.
    const effectivePrice = candidate.offerDetail?.variantMin && candidate.offerDetail.variantMin > (candidate.priceCny || 0)
      ? candidate.offerDetail.variantMin
      : candidate.priceCny

    // Application = mise à jour produit par la route existante (recalcul pricing compris) :
    // on lui forward l'authentification du staff pour conserver ses contrôles.
    // Le prix 1688 est domestique : pas de majoration transport 15 ¥/article (inlandTransportCny: 0),
    // le transport intérieur ~5 ¥/commande est couvert par le taux fixe (cf. CHANTIER.md).
    //
    // Repricing associé (reprice.ts) :
    // — les paliers quantité et le prix wholesale, stockés en absolu, sont rescalés du
    //   ratio coût nouveau/ancien (sinon ils restent figés au-dessus du nouveau prix
    //   unitaire et la dégression volume devient incohérente) — sauf produit ancré
    //   marché, dont le prix unitaire ne bouge pas ;
    // — les vrais prix par variante de la fiche 1688 (le prix carte est souvent une
    //   variante-leurre) sont mappés sur les variantes DDM par LLM, appliqués seulement
    //   si non ambigus : computeEffectivePricing applique ensuite la marge automatiquement.
    const pricingExtras: Record<string, unknown> = {}
    const extraNotes: string[] = []
    const current = await Product.findById(productId).lean() as Record<string, any> | null
    if (current) {
      const rescale = rescaleVolumePricing({
        oldPriceCny: typeof current.price1688 === 'number' ? current.price1688 : null,
        newPriceCny: effectivePrice,
        priceTiers: Array.isArray(current.priceTiers) ? current.priceTiers : null,
        b2bPrice: typeof current.b2bPrice === 'number' ? current.b2bPrice : null,
        anchored: typeof current.marketPriceFcfa === 'number' && current.marketPriceFcfa > 0,
      })
      if (rescale) {
        if (rescale.priceTiers) pricingExtras.priceTiers = rescale.priceTiers
        if (typeof rescale.b2bPrice === 'number') pricingExtras.b2bPrice = rescale.b2bPrice
        extraNotes.push(`paliers/prix wholesale rescalés ×${rescale.ratio.toFixed(2)} (nouveau coût/ancien)`)
      }

      const supplierVps = Array.isArray(candidate.offerDetail?.variantPrices) ? candidate.offerDetail!.variantPrices! : []
      const groups = Array.isArray(current.variantGroups) ? current.variantGroups : []
      if (supplierVps.length > 0 && groups.length > 0) {
        try {
          const ddmVariants = groups.flatMap((g: any) =>
            (Array.isArray(g?.variants) ? g.variants : []).map((v: any) => ({ groupName: g.name, variantName: v.name }))
          )
          const prompt = buildVariantMappingPrompt(String(current.name || entry.name), ddmVariants, supplierVps)
          const llm = await qwenChat([{ role: 'user', content: prompt }], 1200)
          const mappings = extractVariantMapping(llm.text)
          const { updates, skipped } = resolveVariantPriceUpdates(groups, supplierVps, mappings)
          if (updates.length > 0) {
            const patchedGroups = JSON.parse(JSON.stringify(groups))
            for (const u of updates) {
              const variant = patchedGroups[u.groupIndex]?.variants?.[u.variantIndex]
              if (!variant) continue
              variant.price1688 = u.priceCny
              // priceFCFA prime sur price1688 × taux dans la résolution panier : il doit
              // disparaître pour que le coût réconcilié pilote le prix (marge automatique).
              delete variant.priceFCFA
            }
            pricingExtras.variantGroups = patchedGroups
            extraNotes.push(
              `${updates.length} prix variantes réels appliqués (¥ fournisseur → marge auto)` +
              (skipped.length ? `, ${skipped.length} non mappés laissés au prix produit` : '')
            )
          } else if (skipped.length > 0) {
            extraNotes.push(`prix variantes non mappés (${skipped.length} ambigus/incertains) — prix produit conservé`)
          }
        } catch (err) {
          // Le mapping variantes est best-effort : jamais bloquant pour l'application.
          console.warn('[reconcile-1688/apply] mapping variantes LLM indisponible:', (err as Error)?.message)
        }
      }
    }

    const patchPayload = {
      id: productId,
      price1688: effectivePrice,
      price1688Currency: 'CNY',
      ...pricingExtras,
      sourcing: {
        platform: '1688',
        externalId: candidate.offerId,
        productUrl: candidate.offerUrl || `https://detail.1688.com/offer/${candidate.offerId}.html`,
        supplierName: candidate.shopName,
        sourcePrice: effectivePrice,
        sourceCurrency: 'CNY',
        inlandTransportCny: 0,
        notes: `Réconcilié visuel+LLM depuis ${entry.platform || 'import initial'} — verdict ${candidate.verdict || '?'} confiance ${candidate.confidence ?? '?'}% (run ${runId})` +
          (extraNotes.length ? ` — ${extraNotes.join(' ; ')}` : ''),
      },
    }
    const headers: Record<string, string> = { 'content-type': 'application/json' }
    const authHeader = request.headers.get('authorization')
    const cookieHeader = request.headers.get('cookie')
    if (authHeader) headers.authorization = authHeader
    if (cookieHeader) headers.cookie = cookieHeader
    const patchRes = await fetch(new URL('/api/products', request.url), {
      method: 'PATCH',
      headers,
      body: JSON.stringify(patchPayload),
    })
    const patchData = await patchRes.json().catch(() => ({}))
    if (!patchRes.ok || patchData.success === false) {
      return NextResponse.json({ error: `Échec application produit: ${patchData.error || `HTTP ${patchRes.status}`}` }, { status: 502 })
    }

    entry.status = 'applied'
    entry.appliedAt = new Date()
    entry.reviewedBy = entry.reviewedBy || String(auth.user!.id)
    recomputeSummary(run)
    await run.save()
    return NextResponse.json({ success: true, productId, price1688: effectivePrice })
  }

  return NextResponse.json({ error: 'Action inconnue' }, { status: 400 })
}

export async function PATCH(request: NextRequest) {
  const staff = await requireStaff(request)
  if (staff.response) return staff.response
  const auth = staff.auth!

  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Payload invalide' }, { status: 400 })
  const raw = body as Record<string, unknown>
  const runId = String(raw.runId || '')
  const productId = String(raw.productId || '')
  const decision = String(raw.decision || '')
  const offerId = typeof raw.offerId === 'string' ? raw.offerId : undefined

  if (!/^[a-f0-9]{24}$/i.test(runId)) return NextResponse.json({ error: 'runId invalide' }, { status: 400 })
  if (!['approved', 'rejected', 'pending'].includes(decision)) return NextResponse.json({ error: 'decision invalide' }, { status: 400 })

  await connectMongoose()
  const run = await ReconcileRun.findById(runId)
  if (!run) return NextResponse.json({ error: 'Run introuvable' }, { status: 404 })
  const entry = run.entries.find((e: IReconcileEntry) => e.productId === productId)
  if (!entry) return NextResponse.json({ error: 'Entrée introuvable' }, { status: 404 })
  if (entry.status === 'applied') return NextResponse.json({ error: 'Déjà appliqué' }, { status: 400 })
  if (decision === 'approved') {
    const candidate = entry.candidates.find((c: { offerId: string }) => c.offerId === offerId)
    if (!candidate) return NextResponse.json({ error: 'offerId absent des candidats' }, { status: 400 })
    entry.approvedOfferId = offerId
  }

  entry.status = decision as IReconcileEntry['status']
  entry.reviewedBy = String(auth.user!.id)
  entry.reviewedAt = new Date()
  recomputeSummary(run)
  await run.save()
  return NextResponse.json({ success: true })
}
