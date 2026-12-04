import { NextRequest, NextResponse } from 'next/server'
import { connectMongoose } from '@/lib/mongoose'
import AcceptanceReport, {
  reserveStats,
  type AcceptanceDecision,
  type AcceptanceDirection,
  type AcceptanceStatus,
  type IAcceptanceReserve,
  type ReservePerimeter,
  type ReservePosition,
  type ReserveStatus,
} from '@/lib/models/AcceptanceReport'
import User from '@/lib/models/User'
import Project from '@/lib/models/Project'
import { requireAdminApi } from '@/lib/api-auth'
import { nextAcceptanceNumero } from '@/lib/finance/billing'
import { safeSearchRegex, sanitizeMongoId } from '@/lib/security-utils'

const ACCEPTANCE_STATUSES: readonly AcceptanceStatus[] = ['draft', 'responded', 'lifting', 'definitive', 'archived']
const ACCEPTANCE_DIRECTIONS: readonly AcceptanceDirection[] = ['received', 'issued']
const ACCEPTANCE_DECISIONS: readonly AcceptanceDecision[] = ['provisional', 'definitive', 'refused']
const RESERVE_PERIMETERS: readonly ReservePerimeter[] = ['in_scope', 'out_of_scope', 'to_verify']
const RESERVE_POSITIONS: readonly ReservePosition[] = ['pending', 'accepted', 'contested']
const RESERVE_STATUSES: readonly ReserveStatus[] = ['open', 'in_progress', 'lifted', 'dropped']
const ALLOWED_TRANSITIONS: Record<AcceptanceStatus, readonly AcceptanceStatus[]> = {
  draft: ['responded', 'archived'],
  responded: ['lifting', 'definitive', 'archived'],
  lifting: ['definitive', 'archived'],
  definitive: ['archived'],
  archived: [],
}

type JsonObject = Record<string, unknown>
type DateLike = Date | string

type StoredAcceptanceReport = {
  _id: unknown
  numero: string
  direction: AcceptanceDirection
  title?: string
  projectId?: unknown
  quoteId?: unknown
  clientUserId?: unknown
  clientCompanyId?: unknown
  client?: { name?: string; address?: string; phone?: string; email?: string }
  site?: { name?: string; address?: string }
  meetingDate?: DateLike
  attendees?: unknown[]
  systems?: unknown[]
  decision?: AcceptanceDecision
  reserves?: unknown[]
  status: AcceptanceStatus
  responseSentAt?: DateLike
  liftVisitDate?: DateLike
  definitiveAt?: DateLike
  publishedToClient?: boolean
  publishedAt?: DateLike
  clientAcknowledgement?: { status?: string }
  notes?: string
  attachments?: unknown[]
  createdBy?: string
  updatedAt?: DateLike
}

function isRecord(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
}

function asObjectIdString(value: unknown): string | null {
  const raw = isRecord(value) && '_id' in value ? value._id : value
  const s = String(raw || '').trim()
  return s ? sanitizeMongoId(s) : null
}

function str(value: unknown, maxLength = 2000): string {
  return typeof value === 'string' ? value.slice(0, maxLength) : ''
}

function bool(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function parseDate(value: unknown): Date | null {
  if (value === undefined || value === null || value === '') return null
  const date = value instanceof Date ? value : new Date(String(value))
  return Number.isNaN(date.getTime()) ? null : date
}

function enumOrDefault<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return isOneOf(value, allowed) ? value : fallback
}

function cleanAttendees(input: unknown) {
  if (!Array.isArray(input)) return []
  return input.slice(0, 50).map((row) => {
    const item = isRecord(row) ? row : {}
    return {
      name: str(item.name, 160),
      organization: str(item.organization, 160),
      role: str(item.role, 120),
    }
  }).filter(a => a.name || a.organization || a.role)
}

function cleanSystems(input: unknown) {
  if (!Array.isArray(input)) return []
  return input.slice(0, 80).map((row) => {
    const item = isRecord(row) ? row : {}
    return {
      label: str(item.label, 160),
      inventory: str(item.inventory, 1200),
    }
  }).filter(s => s.label || s.inventory)
}

function cleanReserves(input: unknown) {
  if (!Array.isArray(input)) return []
  return input.slice(0, 200).map((row) => {
    const item = isRecord(row) ? row : {}
    const dueDate = parseDate(item.dueDate)
    const liftedAt = parseDate(item.liftedAt)
    const interventionId = asObjectIdString(item.interventionId)
    const id = asObjectIdString(item._id || item.id)
    return {
      ...(id ? { _id: id } : {}),
      system: str(item.system, 160),
      description: str(item.description, 2500),
      perimeter: enumOrDefault(item.perimeter, RESERVE_PERIMETERS, 'to_verify' as ReservePerimeter),
      position: enumOrDefault(item.position, RESERVE_POSITIONS, 'pending' as ReservePosition),
      positionNote: str(item.positionNote, 1200),
      commitment: str(item.commitment, 1200),
      ...(dueDate ? { dueDate } : {}),
      status: enumOrDefault(item.status, RESERVE_STATUSES, 'open' as ReserveStatus),
      ...(interventionId ? { interventionId } : {}),
      ...(liftedAt ? { liftedAt } : {}),
      liftNote: str(item.liftNote, 1200),
    }
  }).filter(r => r.system || r.description || r.positionNote || r.commitment)
}

function isValidAttachmentUrl(value: unknown): boolean {
  const url = str(value, 1000)
  if (url.startsWith('/api/uploads/')) return true
  try {
    return new URL(url).protocol === 'https:'
  } catch {
    return false
  }
}

function cleanAttachments(input: unknown) {
  if (!Array.isArray(input)) return []
  return input.slice(0, 30).map((row) => {
    const item = isRecord(row) ? row : {}
    const uploadedAt = parseDate(item.uploadedAt) || new Date()
    const size = Number(item.size)
    return {
      name: str(item.name, 240),
      url: str(item.url, 1000),
      type: str(item.type, 120),
      ...(Number.isFinite(size) && size >= 0 ? { size: Math.round(size) } : {}),
      uploadedAt,
      category: str(item.category, 80),
      clientVisible: bool(item.clientVisible, false),
    }
  }).filter(a => a.name && a.url)
}

function withStats<T extends { reserves?: unknown[] }>(report: T) {
  return { ...report, stats: reserveStats((report.reserves || []) as unknown as IAcceptanceReserve[]) }
}

// GET : liste des PV (ou un PV précis avec ?id= pour l'éditeur)
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdminApi(request)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    await connectMongoose()
    const { searchParams } = new URL(request.url)

    const idParam = searchParams.get('id')
    if (idParam) {
      const id = asObjectIdString(idParam)
      if (!id) return NextResponse.json({ error: 'Identifiant invalide' }, { status: 400 })
      const report = await AcceptanceReport.findById(id).lean()
      if (!report) return NextResponse.json({ error: 'PV de réception introuvable' }, { status: 404 })
      return NextResponse.json({ report: withStats(report as unknown as StoredAcceptanceReport) })
    }

    const query: JsonObject = {}
    const projectId = asObjectIdString(searchParams.get('projectId'))
    const clientCompanyId = asObjectIdString(searchParams.get('clientCompanyId'))
    const status = searchParams.get('status')
    const direction = searchParams.get('direction')
    const q = (searchParams.get('q') || '').trim()

    if (projectId) query.projectId = projectId
    if (clientCompanyId) query.clientCompanyId = clientCompanyId
    if (isOneOf(status, ACCEPTANCE_STATUSES)) query.status = status
    if (isOneOf(direction, ACCEPTANCE_DIRECTIONS)) query.direction = direction
    if (q) {
      const rx = safeSearchRegex(q.slice(0, 120))
      query.$or = [
        { numero: rx },
        { title: rx },
        { 'client.name': rx },
        { 'site.name': rx },
      ]
    }

    const reports = await AcceptanceReport.find(query)
      .sort({ createdAt: -1 })
      .limit(200)
      .lean()

    return NextResponse.json({
      reports: reports.map(report => withStats(report as unknown as StoredAcceptanceReport)),
    })
  } catch (error) {
    console.error('Erreur GET /api/admin/acceptance-reports:', error)
    return NextResponse.json(
      { error: 'Erreur lors de la récupération des PV de réception' },
      { status: 500 },
    )
  }
}

// POST : création (sans id) ou mise à jour (id présent), avec verrous du workflow de réception
export async function POST(request: NextRequest) {
  try {
    const auth = await requireAdminApi(request)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const body = await request.json().catch(() => null) as JsonObject | null
    if (!body) return NextResponse.json({ error: 'Requête invalide' }, { status: 400 })

    await connectMongoose()

    const rawId = body._id !== undefined ? body._id : body.id
    const id = asObjectIdString(rawId)
    if (rawId !== undefined && rawId !== null && rawId !== '' && !id) {
      return NextResponse.json({ error: 'Identifiant invalide' }, { status: 400 })
    }
    const existing = id
      ? await AcceptanceReport.findById(id).lean() as unknown as StoredAcceptanceReport | null
      : null
    if (id && !existing) return NextResponse.json({ error: 'PV de réception introuvable' }, { status: 404 })

    if (existing && body.updatedAt !== undefined) {
      const clientUpdatedAt = parseDate(body.updatedAt)
      const currentUpdatedAt = parseDate(existing.updatedAt)
      if (!clientUpdatedAt || !currentUpdatedAt || clientUpdatedAt.getTime() !== currentUpdatedAt.getTime()) {
        return NextResponse.json({ error: 'Ce PV a été modifié entre-temps. Rechargez-le avant de poursuivre.' }, { status: 409 })
      }
    }

    if (body.status !== undefined && !isOneOf(body.status, ACCEPTANCE_STATUSES)) {
      return NextResponse.json({ error: `Statut invalide : ${String(body.status)}` }, { status: 400 })
    }
    if (existing?.status === 'archived') {
      if (isOneOf(body.status, ACCEPTANCE_STATUSES) && body.status !== 'archived') {
        return NextResponse.json({ error: `Transition de statut interdite : archived → ${body.status}` }, { status: 400 })
      }
      return NextResponse.json({ error: 'Un PV archivé est en lecture seule' }, { status: 409 })
    }
    if (body.decision !== undefined && !isOneOf(body.decision, ACCEPTANCE_DECISIONS)) {
      return NextResponse.json({ error: `Décision invalide : ${String(body.decision)}` }, { status: 400 })
    }
    for (const key of ['attendees', 'systems', 'attachments'] as const) {
      if (body[key] !== undefined && !Array.isArray(body[key])) {
        return NextResponse.json({ error: `Le champ ${key} doit être un tableau` }, { status: 400 })
      }
    }
    if (Array.isArray(body.attachments)) {
      for (const [index, row] of body.attachments.entries()) {
        const item = isRecord(row) ? row : {}
        if (item.url !== undefined && !isValidAttachmentUrl(item.url)) {
          return NextResponse.json({ error: `URL de pièce jointe invalide à la ligne ${index + 1}` }, { status: 400 })
        }
      }
    }
    if (body.reserves !== undefined) {
      if (!Array.isArray(body.reserves)) {
        return NextResponse.json({ error: 'Les réserves doivent être un tableau' }, { status: 400 })
      }
      for (const [index, row] of body.reserves.entries()) {
        if (!isRecord(row)) {
          return NextResponse.json({ error: `La réserve ${index + 1} doit être un objet` }, { status: 400 })
        }
        const item = row
        if (item.perimeter !== undefined && !isOneOf(item.perimeter, RESERVE_PERIMETERS)) {
          return NextResponse.json({ error: `Périmètre de réserve invalide : ${String(item.perimeter)}` }, { status: 400 })
        }
        if (item.position !== undefined && !isOneOf(item.position, RESERVE_POSITIONS)) {
          return NextResponse.json({ error: `Position de réserve invalide : ${String(item.position)}` }, { status: 400 })
        }
        if (item.status !== undefined && !isOneOf(item.status, RESERVE_STATUSES)) {
          return NextResponse.json({ error: `Avancement de réserve invalide : ${String(item.status)}` }, { status: 400 })
        }
      }
    }

    // Un PV définitivement réceptionné n'est plus modifiable. Seuls l'archivage et
    // l'état de publication portail restent pilotables, sans toucher au contenu.
    if (existing?.status === 'definitive') {
      const requestedStatus = isOneOf(body.status, ACCEPTANCE_STATUSES) ? body.status : existing.status
      if (requestedStatus !== existing.status && requestedStatus !== 'archived') {
        return NextResponse.json({ error: `Transition de statut interdite : ${existing.status} → ${requestedStatus}` }, { status: 400 })
      }
      const wantsArchive = requestedStatus === 'archived'
      const publicationChange = typeof body.publishedToClient === 'boolean' && body.publishedToClient !== Boolean(existing.publishedToClient)
      if (!wantsArchive && !publicationChange) {
        return NextResponse.json({ error: 'Un PV définitif ne peut plus être modifié (archivage ou publication uniquement)' }, { status: 409 })
      }

      const now = new Date()
      const set: JsonObject = {}
      if (wantsArchive) set.status = 'archived'
      if (publicationChange) {
        if (body.publishedToClient === true) {
          const companyId = asObjectIdString(existing.clientCompanyId)
          const userId = asObjectIdString(existing.clientUserId)
          if (!companyId && !userId) {
            return NextResponse.json({ error: 'La publication au portail exige une société ou un compte client lié' }, { status: 400 })
          }
          if (companyId && userId) {
            const linkedUser = await User.findById(userId).select('companyClientId').lean() as { companyClientId?: unknown } | null
            if (!linkedUser || String(linkedUser.companyClientId || '') !== companyId) {
              return NextResponse.json({ error: 'Le compte client lié n’appartient pas à la société cliente indiquée' }, { status: 400 })
            }
          }
        }
        set.publishedToClient = body.publishedToClient
        if (body.publishedToClient === true && !existing.publishedAt) set.publishedAt = now
        if (body.publishedToClient === true && !existing.publishedToClient && !existing.clientAcknowledgement) {
          set.clientAcknowledgement = { status: 'pending' }
        }
      }
      const report = await AcceptanceReport.findByIdAndUpdate(existing._id, { $set: set }, { new: true, runValidators: true }).lean()
      if (!report) return NextResponse.json({ error: 'PV de réception introuvable' }, { status: 404 })
      return NextResponse.json({ success: true, report: withStats(report as unknown as StoredAcceptanceReport) })
    }

    if (existing && body.direction !== undefined && body.direction !== existing.direction) {
      return NextResponse.json({ error: 'Le sens du PV ne peut pas être modifié après création' }, { status: 400 })
    }

    let direction: AcceptanceDirection
    if (existing) {
      direction = existing.direction
    } else {
      if (!isOneOf(body.direction, ACCEPTANCE_DIRECTIONS)) {
        return NextResponse.json({ error: 'Le sens du PV est requis (received ou issued)' }, { status: 400 })
      }
      direction = body.direction
    }

    if (body.projectId !== undefined && body.projectId !== null && body.projectId !== '') {
      const providedProjectId = asObjectIdString(body.projectId)
      if (!providedProjectId) {
        return NextResponse.json({ error: 'Identifiant de projet invalide' }, { status: 400 })
      }
      const projectExists = await Project.exists({ _id: providedProjectId })
      if (!projectExists) {
        return NextResponse.json({ error: 'Le projet lié est introuvable' }, { status: 400 })
      }
    }

    const bodyClient = isRecord(body.client) ? body.client : {}
    const bodySite = isRecord(body.site) ? body.site : {}
    const existingClient = existing?.client || {}
    const existingSite = existing?.site || {}

    const client = {
      name: str(bodyClient.name !== undefined ? bodyClient.name : existingClient.name, 240).trim(),
      address: str(bodyClient.address !== undefined ? bodyClient.address : existingClient.address, 600),
      phone: str(bodyClient.phone !== undefined ? bodyClient.phone : existingClient.phone, 80),
      email: str(bodyClient.email !== undefined ? bodyClient.email : existingClient.email, 240),
    }
    if (!client.name) {
      return NextResponse.json({ error: 'Le nom du client est requis' }, { status: 400 })
    }

    const site = {
      name: str(bodySite.name !== undefined ? bodySite.name : existingSite.name, 240),
      address: str(bodySite.address !== undefined ? bodySite.address : existingSite.address, 600),
    }

    const meetingDateRaw = body.meetingDate !== undefined ? body.meetingDate : existing?.meetingDate
    const meetingDateMissing = meetingDateRaw === undefined || meetingDateRaw === null || meetingDateRaw === ''
    // Comme pour la date des devis, un brouillon créé sans date part du jour courant ;
    // une date fournie mais invalide reste une erreur.
    const meetingDate = parseDate(meetingDateRaw) || (!existing && meetingDateMissing ? new Date() : null)
    if (!meetingDate) {
      return NextResponse.json({ error: 'La date de réunion est requise' }, { status: 400 })
    }

    const reservesSource = body.reserves !== undefined ? body.reserves : existing?.reserves
    const reserves = cleanReserves(reservesSource)
    if (reserves.some(r => !r.description.trim())) {
      return NextResponse.json({ error: 'Chaque réserve doit avoir une description' }, { status: 400 })
    }

    const now = new Date()
    const reservesWithLiftDates = reserves.map((reserve) => (
      reserve.status === 'lifted' && !reserve.liftedAt
        ? { ...reserve, liftedAt: now }
        : reserve
    ))

    // À la création le PV naît toujours en brouillon ; les transitions se font ensuite.
    const status: AcceptanceStatus = existing
      ? (isOneOf(body.status, ACCEPTANCE_STATUSES) ? body.status : existing.status)
      : 'draft'
    const decisionRaw = body.decision !== undefined ? body.decision : existing?.decision
    const decision = enumOrDefault(decisionRaw, ACCEPTANCE_DECISIONS, 'provisional' as AcceptanceDecision)

    if (existing && status !== existing.status && !ALLOWED_TRANSITIONS[existing.status].includes(status)) {
      return NextResponse.json({ error: `Transition de statut interdite : ${existing.status} → ${status}` }, { status: 400 })
    }

    const liftVisitDate = parseDate(body.liftVisitDate !== undefined ? body.liftVisitDate : existing?.liftVisitDate) || undefined
    if (status === 'lifting' && !liftVisitDate) {
      return NextResponse.json({ error: 'La date de contre-visite est requise pour passer en levée' }, { status: 400 })
    }

    const enteringResponded = status === 'responded' && existing?.status !== 'responded'
    if (enteringResponded) {
      const invalidReserveIndex = reservesWithLiftDates.findIndex((reserve) => (
        reserve.position === 'pending'
        || (reserve.position === 'accepted' && !reserve.commitment.trim())
        || (reserve.position === 'contested' && !reserve.positionNote.trim())
      ))
      if (invalidReserveIndex >= 0) {
        const reserve = reservesWithLiftDates[invalidReserveIndex]
        const detail = reserve.position === 'pending'
          ? 'une position (acceptée ou contestée)'
          : reserve.position === 'accepted'
            ? 'un engagement'
            : 'une justification de contestation'
        return NextResponse.json({
          error: `Réserve ${invalidReserveIndex + 1} : ${detail} est requis avant l’envoi de la réponse`,
        }, { status: 400 })
      }
    }

    if (status === 'definitive') {
      if (decision === 'refused') {
        return NextResponse.json({ error: 'Une réception refusée ne peut pas être prononcée définitive' }, { status: 400 })
      }
      const notLifted = reservesWithLiftDates.filter(r => r.status !== 'dropped' && r.perimeter !== 'out_of_scope' && r.status !== 'lifted')
      if (notLifted.length > 0) {
        return NextResponse.json({
          error: 'Impossible de prononcer la réception définitive : toutes les réserves bloquantes doivent être levées',
        }, { status: 400 })
      }
    }

    const publishedToClient = bool(body.publishedToClient, Boolean(existing?.publishedToClient))
    if (publishedToClient && !['responded', 'lifting', 'definitive'].includes(status)) {
      return NextResponse.json({
        error: 'Le PV ne peut être publié au portail client qu’après l’envoi de la réponse',
      }, { status: 400 })
    }

    const responseSentAt = parseDate(existing?.responseSentAt)
      || parseDate(body.responseSentAt)
      || (status === 'responded' ? now : undefined)
      || undefined
    const definitiveAt = parseDate(existing?.definitiveAt)
      || parseDate(body.definitiveAt)
      || (status === 'definitive' ? now : undefined)
      || undefined
    const publishedAt = publishedToClient
      ? (parseDate(existing?.publishedAt) || now)
      : parseDate(existing?.publishedAt) || undefined

    const projectId = asObjectIdString(body.projectId !== undefined ? body.projectId : existing?.projectId)
    const quoteId = asObjectIdString(body.quoteId !== undefined ? body.quoteId : existing?.quoteId)
    const clientUserId = asObjectIdString(body.clientUserId !== undefined ? body.clientUserId : existing?.clientUserId)
    const clientCompanyId = asObjectIdString(body.clientCompanyId !== undefined ? body.clientCompanyId : existing?.clientCompanyId)

    if (publishedToClient) {
      if (!clientUserId && !clientCompanyId) {
        return NextResponse.json({ error: 'La publication au portail exige une société ou un compte client lié' }, { status: 400 })
      }
      if (clientUserId && clientCompanyId) {
        const linkedUser = await User.findById(clientUserId).select('companyClientId').lean() as { companyClientId?: unknown } | null
        if (!linkedUser || String(linkedUser.companyClientId || '') !== clientCompanyId) {
          return NextResponse.json({ error: 'Le compte client lié n’appartient pas à la société cliente indiquée' }, { status: 400 })
        }
      }
    }

    const firstPublication = publishedToClient && !existing?.publishedToClient

    const reportData: JsonObject = {
      numero: existing?.numero || await nextAcceptanceNumero(),
      direction,
      title: str(body.title !== undefined ? body.title : existing?.title, 240),
      ...(projectId ? { projectId } : {}),
      ...(quoteId ? { quoteId } : {}),
      ...(clientUserId ? { clientUserId } : {}),
      ...(clientCompanyId ? { clientCompanyId } : {}),
      client,
      site,
      meetingDate,
      attendees: cleanAttendees(body.attendees !== undefined ? body.attendees : existing?.attendees),
      systems: cleanSystems(body.systems !== undefined ? body.systems : existing?.systems),
      decision,
      reserves: reservesWithLiftDates,
      status,
      ...(responseSentAt ? { responseSentAt } : {}),
      ...(liftVisitDate ? { liftVisitDate } : {}),
      ...(definitiveAt ? { definitiveAt } : {}),
      publishedToClient,
      ...(publishedAt ? { publishedAt } : {}),
      ...(firstPublication && !existing?.clientAcknowledgement ? { clientAcknowledgement: { status: 'pending' } } : {}),
      ...(enteringResponded ? { responseSnapshot: { at: now, decision, reserves: reservesWithLiftDates } } : {}),
      notes: str(body.notes !== undefined ? body.notes : existing?.notes, 5000),
      attachments: cleanAttachments(body.attachments !== undefined ? body.attachments : existing?.attachments),
      createdBy: existing?.createdBy || auth.user.id,
    }

    let report: StoredAcceptanceReport | null
    if (existing) {
      report = await AcceptanceReport.findByIdAndUpdate(existing._id, { $set: reportData }, { new: true, runValidators: true })
        .lean() as unknown as StoredAcceptanceReport | null
      if (!report) return NextResponse.json({ error: 'PV de réception introuvable' }, { status: 404 })
    } else {
      let created = new AcceptanceReport(reportData)
      try {
        await created.save()
      } catch (error) {
        // Collision rare du compteur de numérotation : une seule ré-incrémentation arbitrée.
        if ((error as { code?: number })?.code !== 11000) throw error
        reportData.numero = await nextAcceptanceNumero()
        created = new AcceptanceReport(reportData)
        await created.save()
      }
      report = created.toObject() as unknown as StoredAcceptanceReport
    }

    return NextResponse.json({ success: true, report: withStats(report) })
  } catch (error) {
    console.error('Erreur POST /api/admin/acceptance-reports:', error)
    const mongoError = error as { code?: number; message?: string }
    if (mongoError?.code === 11000) {
      return NextResponse.json({ error: 'Numéro de PV déjà utilisé' }, { status: 409 })
    }
    if (mongoError?.message?.includes('validation failed')) {
      return NextResponse.json({ error: 'Données du PV invalides' }, { status: 400 })
    }
    return NextResponse.json(
      { error: 'Erreur lors de la sauvegarde du PV de réception' },
      { status: 500 },
    )
  }
}

// DELETE : suppression réservée aux brouillons
export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireAdminApi(request)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const { searchParams } = new URL(request.url)
    const reportId = asObjectIdString(searchParams.get('id'))
    if (!reportId) {
      return NextResponse.json({ error: 'ID manquant ou invalide' }, { status: 400 })
    }

    await connectMongoose()

    const deleted = await AcceptanceReport.deleteOne({ _id: reportId, status: 'draft' })
    if (deleted.deletedCount === 0) {
      return NextResponse.json({ error: 'PV introuvable ou seul un brouillon peut être supprimé' }, { status: 409 })
    }
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Erreur DELETE /api/admin/acceptance-reports:', error)
    return NextResponse.json(
      { error: 'Erreur lors de la suppression du PV de réception' },
      { status: 500 },
    )
  }
}
