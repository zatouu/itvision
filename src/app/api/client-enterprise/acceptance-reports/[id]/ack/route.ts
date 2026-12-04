import { NextRequest, NextResponse } from 'next/server'
import mongoose from 'mongoose'
import { requireDomainAccess, requireCompanyCapability } from '@/lib/domain-access'
import { connectDB } from '@/lib/db'
import AcceptanceReport from '@/lib/models/AcceptanceReport'
import User from '@/lib/models/User'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const result = await requireDomainAccess(request, 'corporate')
  if (!result.ok) return result.response
  const { access } = result

  const denied = requireCompanyCapability(access, 'interventions:ack')
  if (denied) return denied

  const companyClientId = access.profiles.companyClientId
  if (!companyClientId) {
    return NextResponse.json({ error: 'Pas de société liée' }, { status: 403 })
  }

  const { id } = await params
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: 'ID invalide' }, { status: 400 })
  }

  const body = await request.json().catch(() => null) as { action?: unknown; comment?: unknown } | null
  const action = body?.action
  if (action !== 'acknowledge' && action !== 'contest') {
    return NextResponse.json({ error: 'Action invalide' }, { status: 400 })
  }
  const comment = typeof body?.comment === 'string' ? body.comment.trim().slice(0, 2000) : ''

  await connectDB()
  const userId = new mongoose.Types.ObjectId(access.userId)
  const companyId = new mongoose.Types.ObjectId(companyClientId)

  const report = await AcceptanceReport.findOne({
    _id: new mongoose.Types.ObjectId(id),
    $or: [{ clientUserId: userId }, { clientCompanyId: companyId }],
    publishedToClient: true,
  })
    .select('_id status clientAcknowledgement')
    .lean() as unknown as {
      _id: mongoose.Types.ObjectId
      status?: string
      clientAcknowledgement?: { status?: 'pending' | 'acknowledged' | 'contested' }
    } | null

  if (!report) {
    return NextResponse.json({ error: 'PV de réception introuvable' }, { status: 404 })
  }

  if (report.status === 'archived') {
    return NextResponse.json({ error: 'Ce PV est archivé et ne peut plus recevoir de réponse' }, { status: 409 })
  }

  const requestedStatus = action === 'acknowledge' ? 'acknowledged' as const : 'contested' as const
  const dbUser = await User.findById(userId).select('name username email').lean() as { name?: string; username?: string; email?: string } | null
  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0]?.trim()
    || request.headers.get('x-real-ip')?.trim()
    || undefined
  const userAgent = request.headers.get('user-agent')?.slice(0, 500) || undefined
  const acknowledgement = {
    status: requestedStatus,
    at: new Date(),
    ...(comment ? { comment } : {}),
    userId,
    userName: dbUser?.name || dbUser?.username || dbUser?.email || access.email || result.user.username || access.userId,
    ...(ip ? { ip } : {}),
    ...(userAgent ? { userAgent } : {}),
  }

  const scopeFilter = { $or: [{ clientUserId: userId }, { clientCompanyId: companyId }] }
  // Première réponse atomique : seul un accusé encore en attente (ou absent) peut être écrit.
  const applied = await AcceptanceReport.updateOne(
    {
      _id: report._id,
      publishedToClient: true,
      status: { $ne: 'archived' },
      $and: [
        scopeFilter,
        {
          $or: [
            { 'clientAcknowledgement.status': 'pending' },
            { 'clientAcknowledgement.status': { $exists: false } },
            { clientAcknowledgement: { $exists: false } },
          ],
        },
      ],
    },
    { $set: { clientAcknowledgement: acknowledgement } }
  )

  if (applied.matchedCount === 0) {
    const current = await AcceptanceReport.findOne({
      _id: report._id,
      publishedToClient: true,
      ...scopeFilter,
    })
      .select('status clientAcknowledgement')
      .lean() as unknown as {
        status?: string
        clientAcknowledgement?: { status?: 'pending' | 'acknowledged' | 'contested'; at?: Date; comment?: string }
      } | null

    if (!current) {
      return NextResponse.json({ error: 'PV de réception introuvable' }, { status: 404 })
    }
    if (current.status === 'archived') {
      return NextResponse.json({ error: 'Ce PV est archivé et ne peut plus recevoir de réponse' }, { status: 409 })
    }
    if (current.clientAcknowledgement?.status === requestedStatus) {
      return NextResponse.json({ success: true, acknowledgement: current.clientAcknowledgement, idempotent: true })
    }
    return NextResponse.json({ error: 'Une réponse a déjà été enregistrée pour ce PV' }, { status: 409 })
  }

  return NextResponse.json({ success: true, acknowledgement })
}
