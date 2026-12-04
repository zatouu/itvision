import {
  reserveStats,
  type AcceptanceDecision,
  type AcceptanceDirection,
  type AcceptanceStatus,
  type IAcceptanceReserve,
  type ReservePerimeter,
  type ReservePosition,
  type ReserveStatus,
} from '@/lib/models/AcceptanceReport'

type DateLike = Date | string | undefined

export interface AcceptanceAcknowledgementView {
  status: 'pending' | 'acknowledged' | 'contested'
  at?: DateLike
  comment?: string
}

export interface AcceptanceReportSummaryView {
  _id: string
  numero: string
  direction?: AcceptanceDirection
  title?: string
  site: { name: string; address: string }
  meetingDate?: DateLike
  decision?: AcceptanceDecision
  status?: AcceptanceStatus
  liftVisitDate?: DateLike
  definitiveAt?: DateLike
  publishedAt?: DateLike
  clientAcknowledgement: AcceptanceAcknowledgementView
  stats: ReturnType<typeof reserveStats>
}

export interface AcceptanceReportDetailView extends AcceptanceReportSummaryView {
  client: { name: string; address: string; phone: string; email: string }
  attendees: Array<{ name: string; organization: string; role?: string }>
  systems: Array<{ label: string; inventory?: string }>
  responseSentAt?: DateLike
  reserves: Array<{
    _id: string
    system: string
    description: string
    perimeter: ReservePerimeter
    position: ReservePosition
    positionNote?: string
    commitment?: string
    dueDate?: DateLike
    status: ReserveStatus
    liftedAt?: DateLike
    liftNote?: string
  }>
  attachments: Array<{
    name: string
    url: string
    type?: string
    size?: number
    uploadedAt?: DateLike
    category?: string
  }>
  createdAt?: DateLike
  updatedAt?: DateLike
}

/** Forme minimale lue depuis Mongo ; la sérialisation ci-dessous est la frontière client-facing. */
export interface AcceptanceReportRecord {
  _id?: unknown
  numero?: string
  direction?: AcceptanceDirection
  title?: string
  client?: Partial<{ name: string; address: string; phone: string; email: string }>
  site?: Partial<{ name: string; address: string }>
  meetingDate?: DateLike
  attendees?: Array<Partial<{ name: string; organization: string; role: string }>>
  systems?: Array<Partial<{ label: string; inventory: string }>>
  decision?: AcceptanceDecision
  reserves?: Array<Partial<IAcceptanceReserve> & { _id?: unknown }>
  status?: AcceptanceStatus
  responseSentAt?: DateLike
  liftVisitDate?: DateLike
  definitiveAt?: DateLike
  publishedAt?: DateLike
  clientAcknowledgement?: Partial<AcceptanceAcknowledgementView>
  attachments?: Array<Partial<{
    name: string
    url: string
    type: string
    size: number
    uploadedAt: DateLike
    category: string
    clientVisible: boolean
  }>>
  createdAt?: DateLike
  updatedAt?: DateLike
}

function acknowledgementOf(report: AcceptanceReportRecord): AcceptanceAcknowledgementView {
  const ack = report.clientAcknowledgement
  return {
    status: ack?.status === 'acknowledged' || ack?.status === 'contested' ? ack.status : 'pending',
    ...(ack?.at ? { at: ack.at } : {}),
    ...(ack?.comment ? { comment: ack.comment } : {}),
  }
}

function summaryOf(report: AcceptanceReportRecord): AcceptanceReportSummaryView {
  return {
    _id: String(report._id || ''),
    numero: report.numero || '',
    direction: report.direction,
    title: report.title,
    site: {
      name: report.site?.name || '',
      address: report.site?.address || '',
    },
    meetingDate: report.meetingDate,
    decision: report.decision,
    status: report.status,
    liftVisitDate: report.liftVisitDate,
    definitiveAt: report.definitiveAt,
    publishedAt: report.publishedAt,
    clientAcknowledgement: acknowledgementOf(report),
    stats: reserveStats((report.reserves || []) as IAcceptanceReserve[]),
  }
}

/** Liste portail : aucun champ interne (`notes`, `createdBy`) ni identifiant technique de liaison. */
export function acceptanceReportSummaryView(report: AcceptanceReportRecord): AcceptanceReportSummaryView {
  return summaryOf(report)
}

/** Détail portail : la position IT Vision et les engagements sont client-facing, pas les notes internes. */
export function acceptanceReportDetailView(report: AcceptanceReportRecord): AcceptanceReportDetailView {
  return {
    ...summaryOf(report),
    client: {
      name: report.client?.name || '',
      address: report.client?.address || '',
      phone: report.client?.phone || '',
      email: report.client?.email || '',
    },
    attendees: (report.attendees || []).map(a => ({
      name: a.name || '',
      organization: a.organization || '',
      ...(a.role ? { role: a.role } : {}),
    })),
    systems: (report.systems || []).map(s => ({
      label: s.label || '',
      ...(s.inventory ? { inventory: s.inventory } : {}),
    })),
    responseSentAt: report.responseSentAt,
    reserves: (report.reserves || []).map(r => ({
      _id: String(r._id || ''),
      system: r.system || '',
      description: r.description || '',
      perimeter: r.perimeter || 'to_verify',
      position: r.position || 'pending',
      ...(r.positionNote ? { positionNote: r.positionNote } : {}),
      ...(r.commitment ? { commitment: r.commitment } : {}),
      ...(r.dueDate ? { dueDate: r.dueDate } : {}),
      status: r.status || 'open',
      ...(r.liftedAt ? { liftedAt: r.liftedAt } : {}),
      ...(r.liftNote ? { liftNote: r.liftNote } : {}),
    })),
    attachments: (report.attachments || [])
      .filter(a => a.clientVisible === true && typeof a.url === 'string' && a.url.length > 0)
      .map(a => ({
        name: a.name || 'Pièce jointe',
        url: a.url as string,
        ...(a.type ? { type: a.type } : {}),
        ...(typeof a.size === 'number' ? { size: a.size } : {}),
        ...(a.uploadedAt ? { uploadedAt: a.uploadedAt } : {}),
        ...(a.category ? { category: a.category } : {}),
      })),
    createdAt: report.createdAt,
    updatedAt: report.updatedAt,
  }
}
