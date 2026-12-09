import mongoose, { Schema, Document } from 'mongoose'

/**
 * PV de réception (procès-verbal) — chantier corporate.
 *
 * Deux sens :
 * - 'received' : le client (ex. Teyliom) réceptionne nos travaux et émet des réserves ;
 *   on pilote la réponse point par point puis la levée.
 * - 'issued'   : IT Vision émet le PV en fin d'installation ; le client signe ou réserve.
 *
 * Une réserve a trois dimensions indépendantes :
 * - perimeter : dans le périmètre du marché initial ou non (hors périmètre = ouvrage
 *   complémentaire à chiffrer, ne bloque pas la réception) ;
 * - position  : la réponse d'IT Vision (acceptée avec engagement, ou contestée) ;
 * - status    : son avancement jusqu'à la levée.
 */

export type AcceptanceDirection = 'received' | 'issued'
export type ReservePerimeter = 'in_scope' | 'out_of_scope' | 'to_verify'
export type ReservePosition = 'pending' | 'accepted' | 'contested'
export type ReserveStatus = 'open' | 'in_progress' | 'lifted' | 'dropped'
export type AcceptanceStatus = 'draft' | 'responded' | 'lifting' | 'definitive' | 'archived'
export type AcceptanceDecision = 'provisional' | 'definitive' | 'refused'

export interface IAcceptanceReserve {
  _id?: mongoose.Types.ObjectId
  /** Système concerné — doit correspondre à un label de systems[] (texte libre toléré). */
  system: string
  description: string
  perimeter: ReservePerimeter
  position: ReservePosition
  /** Justification de la position (affichée dans le courrier de réponse). */
  positionNote?: string
  /** Engagement pris (délai, modalités) quand la réserve est acceptée. */
  commitment?: string
  dueDate?: Date
  status: ReserveStatus
  /** Intervention créée pour lever la réserve. */
  interventionId?: mongoose.Types.ObjectId
  liftedAt?: Date
  liftNote?: string
}

export interface IAcceptanceSystem {
  label: string
  /** Inventaire constaté (ex. « 12 caméras, 1 NVR 16 voies, 1 switch 8 ports »). */
  inventory?: string
}

export interface IAcceptanceAttendee {
  name: string
  organization: string
  role?: string
}

export interface IAcceptanceReport extends Document {
  numero: string
  direction: AcceptanceDirection
  title?: string
  projectId?: mongoose.Types.ObjectId
  quoteId?: mongoose.Types.ObjectId
  clientUserId?: mongoose.Types.ObjectId
  clientCompanyId?: mongoose.Types.ObjectId
  client: {
    name: string
    address: string
    phone: string
    email: string
  }
  site: {
    name: string
    address: string
  }
  meetingDate: Date
  attendees: IAcceptanceAttendee[]
  systems: IAcceptanceSystem[]
  /** Nature de la réception constatée lors de la réunion. */
  decision: AcceptanceDecision
  reserves: IAcceptanceReserve[]
  status: AcceptanceStatus
  /** Réponse point par point envoyée au client (sens 'received'). */
  responseSentAt?: Date
  /** Date de la contre-visite de levée des réserves. */
  liftVisitDate?: Date
  /** Réception définitive prononcée. */
  definitiveAt?: Date
  publishedToClient: boolean
  publishedAt?: Date
  clientAcknowledgement?: {
    status: 'pending' | 'acknowledged' | 'contested'
    at?: Date
    comment?: string
    userId?: mongoose.Types.ObjectId
    userName?: string
    ip?: string
    userAgent?: string
  }
  /** Copie figée des réserves et de la décision lors de l'envoi de la réponse. */
  responseSnapshot?: {
    at: Date
    decision: AcceptanceDecision
    reserves: IAcceptanceReserve[]
  }
  clientSignature?: {
    signature: string
    name: string
    signedAt: Date
    ip?: string
    userAgent?: string
  }
  notes?: string
  attachments?: Array<{
    name: string
    url: string
    type?: string
    size?: number
    uploadedAt: Date
    category?: string
    clientVisible?: boolean
  }>
  createdBy?: string
  createdAt: Date
  updatedAt: Date
}

// Sous-schéma dédié : un champ nommé `type` dans un objet inline est ambigu pour
// Mongoose (interprété comme déclaration de type → le tableau se compile en [String]).
const AttachmentSchema = new Schema({
  name: { type: String },
  url: { type: String },
  type: { type: String },
  size: { type: Number },
  uploadedAt: { type: Date, default: Date.now },
  category: { type: String },
  clientVisible: { type: Boolean, default: false },
})

const ReserveSchema = new Schema<IAcceptanceReserve>({
  system: { type: String, default: '' },
  description: { type: String, required: true },
  perimeter: { type: String, enum: ['in_scope', 'out_of_scope', 'to_verify'], default: 'to_verify' },
  position: { type: String, enum: ['pending', 'accepted', 'contested'], default: 'pending' },
  positionNote: { type: String },
  commitment: { type: String },
  dueDate: { type: Date },
  status: { type: String, enum: ['open', 'in_progress', 'lifted', 'dropped'], default: 'open' },
  interventionId: { type: Schema.Types.ObjectId, ref: 'Intervention' },
  liftedAt: { type: Date },
  liftNote: { type: String },
})

const AcceptanceReportSchema = new Schema<IAcceptanceReport>({
  numero: { type: String, required: true, unique: true, index: true },
  direction: { type: String, enum: ['received', 'issued'], required: true, index: true },
  title: { type: String },
  projectId: { type: Schema.Types.ObjectId, ref: 'Project', index: true },
  quoteId: { type: Schema.Types.ObjectId, ref: 'AdminQuote' },
  clientUserId: { type: Schema.Types.ObjectId, ref: 'User' },
  clientCompanyId: { type: Schema.Types.ObjectId, ref: 'Client', index: true },
  client: {
    name: { type: String, required: true },
    address: { type: String, default: '' },
    phone: { type: String, default: '' },
    email: { type: String, default: '' },
  },
  site: {
    name: { type: String, default: '' },
    address: { type: String, default: '' },
  },
  meetingDate: { type: Date, required: true },
  attendees: { type: [{ name: String, organization: String, role: String }], default: [] },
  systems: { type: [{ label: String, inventory: String }], default: [] },
  decision: { type: String, enum: ['provisional', 'definitive', 'refused'], default: 'provisional' },
  reserves: { type: [ReserveSchema], default: [] },
  status: { type: String, enum: ['draft', 'responded', 'lifting', 'definitive', 'archived'], default: 'draft', index: true },
  responseSentAt: { type: Date },
  liftVisitDate: { type: Date },
  definitiveAt: { type: Date },
  publishedToClient: { type: Boolean, default: false },
  publishedAt: { type: Date },
  clientAcknowledgement: {
    type: {
      status: { type: String, enum: ['pending', 'acknowledged', 'contested'] },
      at: Date,
      comment: String,
      userId: { type: Schema.Types.ObjectId, ref: 'User' },
      userName: String,
      ip: String,
      userAgent: String,
    },
    default: undefined,
  },
  responseSnapshot: {
    type: {
      at: { type: Date, required: true },
      decision: { type: String, enum: ['provisional', 'definitive', 'refused'], required: true },
      reserves: { type: [ReserveSchema], default: [] },
    },
    default: undefined,
  },
  clientSignature: {
    signature: { type: String },
    name: { type: String },
    signedAt: { type: Date },
    ip: { type: String },
    userAgent: { type: String },
  },
  notes: { type: String },
  attachments: { type: [AttachmentSchema], default: [] },
  createdBy: { type: String },
}, { timestamps: true })

AcceptanceReportSchema.index({ clientCompanyId: 1, createdAt: -1 })
AcceptanceReportSchema.index({ clientUserId: 1 })
AcceptanceReportSchema.index({ publishedToClient: 1, clientCompanyId: 1, meetingDate: -1 })
AcceptanceReportSchema.index({ 'reserves.status': 1 })

/** Synthèse des réserves pour les listes et le tableau de bord. */
export function reserveStats(reserves: IAcceptanceReserve[] = []) {
  const active = reserves.filter(r => r.status !== 'dropped')
  const blocking = active.filter(r => r.perimeter !== 'out_of_scope')
  return {
    total: active.length,
    open: active.filter(r => r.status === 'open').length,
    inProgress: active.filter(r => r.status === 'in_progress').length,
    lifted: active.filter(r => r.status === 'lifted').length,
    pendingPosition: active.filter(r => r.position === 'pending').length,
    outOfScope: active.filter(r => r.perimeter === 'out_of_scope').length,
    allLifted: active.length > 0 && active.every(r => r.status === 'lifted'),
    blockingTotal: blocking.length,
    blockingLifted: blocking.filter(r => r.status === 'lifted').length,
    blockingAllLifted: blocking.length > 0 && blocking.every(r => r.status === 'lifted'),
  }
}

export default mongoose.models.AcceptanceReport || mongoose.model<IAcceptanceReport>('AcceptanceReport', AcceptanceReportSchema)
