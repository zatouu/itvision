import { NextRequest, NextResponse } from 'next/server'
import { connectMongoose } from '@/lib/mongoose'
import { ScrapeJob } from '@/lib/models/ScrapeJob'
import { requireAuth } from '@/lib/jwt'
import { notifyAdmins } from '@/lib/notify'

/** Email aux admins quand un scan trouvez-moi a produit des brouillons :
 *  le bouton ouvre directement la demande dans l'admin (deep-link ?id=),
 *  où la proposition se pré-remplit en un clic depuis les brouillons.
 *  Fire-and-forget — ne doit jamais bloquer ni faire échouer le PATCH. */
async function emailAdminsSourcingReady(job: any, progress: any) {
  try {
    const { default: User } = await import('@/lib/models/User')
    const { emailService } = await import('@/lib/email-service')
    const { MARKET_BRAND, MARKET_SITE_URL } = await import('@/lib/branding')
    const { default: SourcingRequest } = await import('@/lib/models/SourcingRequest')
    const [admins, req] = await Promise.all([
      User.find({ role: { $in: ['ADMIN', 'SUPER_ADMIN'] }, email: { $exists: true, $ne: '' } }).select('email name').lean() as Promise<any[]>,
      SourcingRequest.findById(job.sourcingRequestId).select('reference title description qty').lean() as Promise<any>,
    ])
    const emails = [...new Set(admins.map((a) => String(a.email || '').trim()).filter(Boolean))]
    if (emails.length === 0) return
    const label = req?.title || (req?.description || '').slice(0, 80) || job.keywords || 'demande'
    const url = `${MARKET_SITE_URL}/admin/market/sourcing-requests?id=${job.sourcingRequestId}`
    const ref = job.sourcingRequestRef || req?.reference || ''
    const html = `
      <div style="font-family:system-ui,sans-serif;max-width:560px;margin:auto;color:#1c1917">
        <h2 style="font-size:18px;margin:0 0 8px">Recherche trouvée — validation requise</h2>
        <p style="margin:0 0 12px;color:#44403c">
          Demande <b>${ref}</b> : « ${label} »${req?.qty ? ` (quantité ${req.qty})` : ''}.<br/>
          Le scan automatique a importé <b>${progress.imported} brouillon(s)</b>
          (${progress.found ?? 0} offres trouvées, ${progress.scraped ?? 0} analysées).
        </p>
        <p style="margin:0 0 16px;color:#44403c">
          Ouvrez la demande, cliquez « Utiliser comme base » sur le bon brouillon,
          vérifiez quantité/transport/délai puis envoyez — quelques minutes suffisent.
        </p>
        <a href="${url}" style="display:inline-block;background:#7c3aed;color:#fff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px">
          Valider la proposition →
        </a>
        <p style="margin:16px 0 0;font-size:12px;color:#a8a29e">${MARKET_BRAND.name} — réponse rapide attendue par le client.</p>
      </div>`
    await emailService.sendEmail({
      to: emails,
      subject: `[Trouvez-moi ${ref}] ${progress.imported} brouillon(s) à valider — « ${label.slice(0, 50)} »`,
      html,
      brand: MARKET_BRAND,
    })
  } catch (error) {
    console.warn('[scrape-jobs] email admins échec:', error instanceof Error ? error.message : error)
  }
}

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
      // Email avec bouton de validation pour les demandes trouvez-moi —
      // l'admin n'est pas devant le panneau, l'email le ramène en un clic.
      if ((job as any).sourcingRequestId) void emailAdminsSourcingReady(job, p)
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
