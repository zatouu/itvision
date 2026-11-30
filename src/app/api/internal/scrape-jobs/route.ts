import { NextRequest, NextResponse } from 'next/server'
import { connectMongoose } from '@/lib/mongoose'
import { ScrapeJob } from '@/lib/models/ScrapeJob'
import { requireAuth } from '@/lib/jwt'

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
  const job = await ScrapeJob.findOneAndUpdate(
    { status: 'queued', isTemplate: { $ne: true } },
    { $set: { status: 'running', startedAt: new Date() } },
    { sort: { createdAt: 1 }, new: true }
  ).lean()
  return NextResponse.json({ job: job || null })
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
  return NextResponse.json({ job })
}
