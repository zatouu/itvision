import { NextRequest, NextResponse } from 'next/server'
import mongoose from 'mongoose'
import { requireDomainAccess, requireCompanyCapability, canCompany } from '@/lib/domain-access'
import { connectDB } from '@/lib/db'
import AcceptanceReport from '@/lib/models/AcceptanceReport'
import { acceptanceReportSummaryView, type AcceptanceReportRecord } from './client-view'

export async function GET(request: NextRequest) {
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

  await connectDB()
  const userId = new mongoose.Types.ObjectId(access.userId)
  const companyId = new mongoose.Types.ObjectId(companyClientId)

  const reports = await AcceptanceReport.find({
    $or: [{ clientUserId: userId }, { clientCompanyId: companyId }],
    publishedToClient: true,
  })
    .sort({ meetingDate: -1 })
    .limit(200)
    .select('numero direction title site meetingDate decision status reserves liftVisitDate definitiveAt publishedAt clientAcknowledgement')
    .lean()

  return NextResponse.json({
    reports: (reports as unknown as AcceptanceReportRecord[]).map(acceptanceReportSummaryView),
  })
}
