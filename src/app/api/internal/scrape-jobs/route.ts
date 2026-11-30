import { NextRequest, NextResponse } from 'next/server'
import { connectMongoose } from '@/lib/mongoose'
import { ScrapeJob } from '@/lib/models/ScrapeJob'
import { requireAuth } from '@/lib/jwt'
import { notifyAdmins } from '@/lib/notify'

/** Accès : x-cron-secret (cron serveur) OU Bearer d'un admin — le démon local
 *  réutilise la session admin du Chrome de scraping, aucun secret à copier. */
async function requireCronSecret(req: NextRequest): Promise<boolean> {
  const secret = req.headers.get('x-cron-secret') || ''
  const expected = process.env.CRON_SECRET || ''
  if (expected && secret === expected) return true
  try {
    const auth = await requireAuth(req)
    const role = (auth.role || '').toUpperCase()
    return role === 'ADMIN' || role === 'SUPER_ADMIN'
  } catch {
    return false
  }
}

/**
 * Interface du démon local de scraping (poste équipe, Chrome connecté).
 * GET  /api/internal/scrape-jobs        → prochain job en file (et le passe en 'running')
 * PATCH /api/internal/scrape-jobs       → progression / fin { id, status?, progress?, productIds?, error? }
 */
export async function GET(req: NextRequest) {
  if (!(await requireCronSecret(req))) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
  await connectMongoose()
  // Récupération des jobs orphelins : un démon actif rapporte sa progression
  // toutes les quelques secondes — 10 min sans mise à jour = démon mort
  // (crash, Chrome fermé, coupure) → le job retourne en file au lieu d'être perdu.
  await ScrapeJob.updateMany(
    { status: 'running', updatedAt: { $lt: new Date(Date.now() - 10 * 60 * 1000) } },
    { $set: { status: 'queued' }, $unset: { startedAt: 1 } }
  )
  const job = await ScrapeJob.findOneAndUpdate(
    { status: 'queued', isTemplate: { $ne: true } },
    { $set: { status: 'running', startedAt: new Date() } },
    { sort: { createdAt: 1 }, new: true }
  ).lean()
  return NextResponse.json({ job: job || null })
}

/**
 * POST /api/internal/scrape-jobs — enfile un scan (appels serveur-à-serveur,
 * ex. recherche automatique déclenchée par une demande « Trouvez-moi »).
 * Body : { keywords?, urls?, platform?, limit?, category?, sourcingRequestId?, sourcingRequestRef? }
 */
export async function POST(req: NextRequest) {
  if (!(await requireCronSecret(req))) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
  const body = await req.json().catch(() => ({} as any))
  const keywords = String(body.keywords || '').trim().slice(0, 120)
  const urls = Array.isArray(body.urls) ? body.urls.map((u: unknown) => String(u || '').trim()).filter((u: string) => /^https?:/.test(u)).slice(0, 30) : []
  if (!keywords && urls.length === 0) return NextResponse.json({ error: 'Mots-clés ou URLs requis' }, { status: 400 })
  await connectMongoose()
  // Pas de doublon : un scan déjà en file/en cours pour la même demande suffit
  if (body.sourcingRequestId) {
    const dup = await ScrapeJob.exists({
      sourcingRequestId: String(body.sourcingRequestId),
      status: { $in: ['queued', 'running', 'waiting_human'] },
    })
    if (dup) return NextResponse.json({ job: null, duplicate: true })
  }
  const job = await ScrapeJob.create({
    keywords,
    urls,
    category: String(body.category || '').trim() || undefined,
    platform: body.platform === '1688' ? '1688' : 'alibaba',
    limit: Math.min(Math.max(Number(body.limit) || 10, 1), 100),
    includeReview: true,
    sourcingRequestId: body.sourcingRequestId ? String(body.sourcingRequestId) : undefined,
    sourcingRequestRef: body.sourcingRequestRef ? String(body.sourcingRequestRef) : undefined,
    status: 'queued',
  })
  return NextResponse.json({ job })
}

export async function PATCH(req: NextRequest) {
  if (!(await requireCronSecret(req))) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
  const body = await req.json()
  if (!body.id) return NextResponse.json({ error: 'id requis' }, { status: 400 })
  await connectMongoose()
  const update: Record<string, unknown> = {}
  if (body.status) update.status = body.status
  if (body.progress) update.progress = body.progress
  if (body.productIds) update.productIds = body.productIds
  if (body.error !== undefined) update.error = body.error
  if (body.status === 'done' || body.status === 'error') update.finishedAt = new Date()
  const job = await ScrapeJob.findByIdAndUpdate(body.id, { $set: update }, { new: true }).lean()
  if ((body.status === 'done' || body.status === 'error') && job) {
    const p = (job as any).progress || {}
    const label = (job as any).sourcingRequestRef
      ? `demande ${(job as any).sourcingRequestRef}`
      : `« ${(job as any).keywords || 'URLs directes'} »`
    const actionUrl = (job as any).sourcingRequestId
      ? '/admin/market/sourcing-requests'
      : '/admin/sourcing'
    if (body.status === 'done' && (p.imported ?? 0) > 0) {
      void notifyAdmins({
        type: 'success',
        title: `Recherche sourcing terminée (${label})`,
        message: `${p.imported} brouillon(s) créé(s) — ${p.found ?? 0} offres trouvées, ${p.scraped ?? 0} analysées${p.rejected ? `, ${p.rejected} écartées (norme/marque)` : ''}. À valider pour construire la proposition.`,
        actionUrl,
        metadata: { scrapeJobId: String((job as any)._id), sourcingRequestId: (job as any).sourcingRequestId },
      })
    } else if (body.status === 'done') {
      void notifyAdmins({
        type: 'warning',
        title: `Recherche sourcing sans résultat (${label})`,
        message: `${p.found ?? 0} offres trouvées, aucun produit importable (normes, marques ou extraction). Une recherche manuelle est nécessaire.`,
        actionUrl,
        metadata: { scrapeJobId: String((job as any)._id), sourcingRequestId: (job as any).sourcingRequestId },
      })
    } else {
      void notifyAdmins({
        type: 'error',
        title: `Recherche sourcing échouée (${label})`,
        message: String((job as any).error || 'Erreur inconnue').slice(0, 200),
        actionUrl,
        metadata: { scrapeJobId: String((job as any)._id), sourcingRequestId: (job as any).sourcingRequestId },
      })
    }
  }
  return NextResponse.json({ job })
}
