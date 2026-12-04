import { NextRequest, NextResponse } from 'next/server'
import mongoose from 'mongoose'
import { requireDomainAccess, requireCompanyCapability, canCompany } from '@/lib/domain-access'
import { connectDB } from '@/lib/db'
import AcceptanceReport from '@/lib/models/AcceptanceReport'
import { acceptanceReportDetailView, type AcceptanceReportRecord } from '../client-view'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const result = await requireDomainAccess(request, 'corporate')
  if (!result.ok) return result.response
  const { access } = result

  // Lecture transversale aux rapports et à la réception des travaux : l'une des deux capacités suffit.
  const denied = requireCompanyCapability(access, canCompany(access, 'reports:view') ? 'reports:view' : 'interventions:ack')
  if (denied) return denied

  const companyClientId = access.profiles.companyClientId
  if (!companyClientId) {
    return NextResponse.json({ error: 'Pas de société liée' }, { status: 403 })
  }

  const { id } = await params
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: 'ID invalide' }, { status: 400 })
  }

  await connectDB()
  const userId = new mongoose.Types.ObjectId(access.userId)
  const companyId = new mongoose.Types.ObjectId(companyClientId)

  const report = await AcceptanceReport.findOne({
    _id: new mongoose.Types.ObjectId(id),
    $or: [{ clientUserId: userId }, { clientCompanyId: companyId }],
    publishedToClient: true,
  })
    .select('numero direction title client site meetingDate attendees systems decision reserves status responseSentAt liftVisitDate definitiveAt publishedAt clientAcknowledgement attachments createdAt updatedAt')
    .lean()

  if (!report) {
    return NextResponse.json({ error: 'PV de réception introuvable' }, { status: 404 })
  }

  return NextResponse.json({
    report: acceptanceReportDetailView(report as unknown as AcceptanceReportRecord),
  })
}
