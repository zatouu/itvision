import { NextRequest, NextResponse } from 'next/server'
import { verifyAuthServer } from '@/lib/auth-server'
import { connectMongoose } from '@/lib/mongoose'
import { applyRateLimit, apiRateLimiter } from '@/lib/rate-limiter'
import PriceMatchRequest from '@/lib/models/PriceMatchRequest'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

const ALLOWED_ROLES = ['ADMIN', 'SUPER_ADMIN', 'PRODUCT_MANAGER']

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

export async function GET(request: NextRequest) {
  const staff = await requireStaff(request)
  if (staff.response) return staff.response
  await connectMongoose()

  const status = request.nextUrl.searchParams.get('status') || 'pending'
  const filter = status === 'all' ? {} : { status }
  const requests = await PriceMatchRequest.find(filter).sort({ createdAt: -1 }).limit(100).lean()
  const counts = await PriceMatchRequest.aggregate([
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ])
  return NextResponse.json({
    success: true,
    requests,
    counts: Object.fromEntries(counts.map((c) => [c._id, c.count])),
  })
}

export async function PATCH(request: NextRequest) {
  const staff = await requireStaff(request)
  if (staff.response) return staff.response
  const auth = staff.auth!

  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Payload invalide' }, { status: 400 })
  const id = String((body as Record<string, unknown>).id || '')
  const decision = String((body as Record<string, unknown>).decision || '')
  const note = typeof (body as Record<string, unknown>).note === 'string'
    ? String((body as Record<string, unknown>).note).slice(0, 400)
    : undefined

  if (!/^[a-f0-9]{24}$/i.test(id)) return NextResponse.json({ error: 'id invalide' }, { status: 400 })
  if (!['approved', 'declined'].includes(decision)) return NextResponse.json({ error: 'decision invalide' }, { status: 400 })

  await connectMongoose()
  const doc = await PriceMatchRequest.findById(id)
  if (!doc) return NextResponse.json({ error: 'Demande introuvable' }, { status: 404 })
  if (doc.status !== 'pending') return NextResponse.json({ error: 'Déjà traitée' }, { status: 400 })

  doc.status = decision as 'approved' | 'declined'
  doc.reviewedBy = String(auth.user!.id)
  doc.reviewedAt = new Date()
  if (note) doc.reviewNote = note
  await doc.save()
  return NextResponse.json({ success: true })
}
