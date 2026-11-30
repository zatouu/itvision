import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/jwt'
import { connectMongoose } from '@/lib/mongoose'
import { ScrapeJob } from '@/lib/models/ScrapeJob'

function requireStaff(role?: string) {
  const r = (role || '').toUpperCase()
  return r === 'ADMIN' || r === 'SUPER_ADMIN' || r === 'PRODUCT_MANAGER'
}

/** GET /api/admin/scrape-jobs — les 30 derniers jobs + les modèles récurrents */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth(req)
    if (!requireStaff(auth.role)) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
    await connectMongoose()
    const [jobs, templates] = await Promise.all([
      ScrapeJob.find({ isTemplate: { $ne: true } }).sort({ createdAt: -1 }).limit(30).lean(),
      ScrapeJob.find({ isTemplate: true }).sort({ createdAt: -1 }).lean(),
    ])
    const Product = (await import('@/lib/models/Product')).default
    const categories = await Product.distinct('category', { category: { $nin: [null, ''] } })
    return NextResponse.json({ jobs, templates, categories: categories.filter(Boolean).sort() })
  } catch {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
  }
}

/** POST /api/admin/scrape-jobs — créer un job (ou un modèle récurrent) */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req)
    if (!requireStaff(auth.role)) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
    const body = await req.json()
    const keywords = String(body.keywords || '').trim()
    const urls = Array.isArray(body.urls) ? body.urls.map((u: unknown) => String(u || '').trim()).filter((u: string) => /^https?:/.test(u)).slice(0, 30) : []
    if (!keywords && urls.length === 0) return NextResponse.json({ error: 'Mots-clés ou URLs requis' }, { status: 400 })
    await connectMongoose()
    const job = await ScrapeJob.create({
      keywords,
      urls,
      category: String(body.category || '').trim() || undefined,
      groupBuyEligible: body.groupBuyEligible !== false,
      platform: body.platform === '1688' ? '1688' : 'alibaba',
      limit: Math.min(Math.max(Number(body.limit) || 10, 1), 100),
      includeReview: body.includeReview !== false,
      isTemplate: body.isTemplate === true,
      recurrence: body.isTemplate && ['daily', 'weekly'].includes(body.recurrence) ? body.recurrence : undefined,
      createdBy: auth.userId,
      status: body.isTemplate ? 'done' : 'queued',
    })
    return NextResponse.json({ job })
  } catch (e) {
    return NextResponse.json({ error: 'Erreur création' }, { status: 500 })
  }
}

/** DELETE /api/admin/scrape-jobs?id=… — annuler un job en attente ou supprimer un modèle */
export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireAuth(req)
    if (!requireStaff(auth.role)) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
    const id = req.nextUrl.searchParams.get('id')
    if (!id) return NextResponse.json({ error: 'id requis' }, { status: 400 })
    await connectMongoose()
    const job = await ScrapeJob.findById(id)
    if (!job) return NextResponse.json({ error: 'Introuvable' }, { status: 404 })
    if (job.isTemplate) await job.deleteOne()
    else if (job.status === 'queued') { job.status = 'cancelled'; await job.save() }
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
  }
}
