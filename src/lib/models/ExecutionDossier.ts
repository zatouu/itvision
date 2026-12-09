import mongoose, { Schema, Document } from 'mongoose'

/**
 * Dossier d'exécution (DOE) — document remis au client en fin de chantier :
 * inventaire des équipements, implantation, câblage, configuration réseau et
 * logicielle, accès d'exploitation, consignes et maintenance.
 *
 * Remise contre accusé écrit de réception — le document contient des identifiants
 * et mots de passe (section accès) : sa diffusion est limitée aux personnes
 * habilitées. Module strictement admin ; pas d'exposition portail client.
 *
 * ATTENTION Mongoose : tout sous-document contenant un champ nommé `type` doit
 * passer par un Schema dédié (sinon le tableau se compile en [String]).
 */

export type DossierStatus = 'draft' | 'delivered' | 'archived'

export interface IDossierEquipmentItem {
  designation: string
  reference?: string
  quantity: number
  serialNumber?: string
}

export interface IDossierSystem {
  label: string
  items: IDossierEquipmentItem[]
}

export interface IDossierImplantationRow {
  ref: string
  location?: string
  level?: string
  model?: string
  ip?: string
  serialNumber?: string
}

export interface IDossierCablingRow {
  cableRef: string
  switchPort?: string
  channel?: string
  equipment?: string
}

export interface IDossierKeyValue {
  param: string
  value: string
}

export interface IDossierAccessRow {
  system?: string
  equipment: string
  username?: string
  password?: string
  accessType?: string
  notes?: string
}

export interface IExecutionDossier extends Document {
  numero: string
  title?: string
  projectId?: mongoose.Types.ObjectId
  acceptanceReportId?: mongoose.Types.ObjectId
  clientUserId?: mongoose.Types.ObjectId
  clientCompanyId?: mongoose.Types.ObjectId
  client: { name: string; address: string; phone: string; email: string }
  site: { name: string; address: string }
  version: string
  status: DossierStatus
  /** Remise au client — contre accusé écrit de réception. */
  deliveredAt?: Date
  deliveryNote?: string
  systems: IDossierSystem[]
  /** Implantation des points (caméras, détecteurs…) — une ligne par point. */
  implantation: IDossierImplantationRow[]
  /** Nomenclature de câblage. */
  cabling: IDossierCablingRow[]
  /** Configuration réseau (lignes paramètre/valeur libres). */
  network: IDossierKeyValue[]
  /** Configuration enregistreur/centrale (lignes paramètre/valeur libres). */
  recorderConfig: IDossierKeyValue[]
  /** Accès et mots de passe — CONFIDENTIEL. */
  access: IDossierAccessRow[]
  /** Consignes d'exploitation quotidienne (texte libre, pré-rempli à la création). */
  operationsGuide?: string
  /** Préconisations de maintenance (texte libre, pré-rempli à la création). */
  maintenanceGuide?: string
  /** Notes internes — jamais imprimées dans le PDF. */
  notes?: string
  attachments?: Array<{
    name: string
    url: string
    type?: string
    size?: number
    uploadedAt: Date
    category?: string
  }>
  createdBy?: string
  createdAt: Date
  updatedAt: Date
}

const EquipmentItemSchema = new Schema<IDossierEquipmentItem>({
  designation: { type: String, required: true },
  reference: { type: String },
  quantity: { type: Number, default: 1, min: 0 },
  serialNumber: { type: String },
}, { _id: false })

const SystemSchema = new Schema<IDossierSystem>({
  label: { type: String, required: true },
  items: { type: [EquipmentItemSchema], default: [] },
}, { _id: false })

const ImplantationRowSchema = new Schema<IDossierImplantationRow>({
  ref: { type: String, required: true },
  location: { type: String },
  level: { type: String },
  model: { type: String },
  ip: { type: String },
  serialNumber: { type: String },
}, { _id: false })

const CablingRowSchema = new Schema<IDossierCablingRow>({
  cableRef: { type: String, required: true },
  switchPort: { type: String },
  channel: { type: String },
  equipment: { type: String },
}, { _id: false })

const KeyValueSchema = new Schema<IDossierKeyValue>({
  param: { type: String, required: true },
  value: { type: String, default: '' },
}, { _id: false })

const AccessRowSchema = new Schema<IDossierAccessRow>({
  system: { type: String },
  equipment: { type: String, required: true },
  username: { type: String },
  password: { type: String },
  accessType: { type: String },
  notes: { type: String },
}, { _id: false })

const DossierAttachmentSchema = new Schema({
  name: { type: String },
  url: { type: String },
  type: { type: String },
  size: { type: Number },
  uploadedAt: { type: Date, default: Date.now },
  category: { type: String },
}, { _id: false })

const ExecutionDossierSchema = new Schema<IExecutionDossier>({
  numero: { type: String, required: true, unique: true, index: true },
  title: { type: String },
  projectId: { type: Schema.Types.ObjectId, ref: 'Project', index: true },
  acceptanceReportId: { type: Schema.Types.ObjectId, ref: 'AcceptanceReport' },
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
  version: { type: String, default: '1.0' },
  status: { type: String, enum: ['draft', 'delivered', 'archived'], default: 'draft', index: true },
  deliveredAt: { type: Date },
  deliveryNote: { type: String },
  systems: { type: [SystemSchema], default: [] },
  implantation: { type: [ImplantationRowSchema], default: [] },
  cabling: { type: [CablingRowSchema], default: [] },
  network: { type: [KeyValueSchema], default: [] },
  recorderConfig: { type: [KeyValueSchema], default: [] },
  access: { type: [AccessRowSchema], default: [] },
  operationsGuide: { type: String },
  maintenanceGuide: { type: String },
  notes: { type: String },
  attachments: { type: [DossierAttachmentSchema], default: [] },
  createdBy: { type: String },
}, { timestamps: true })

ExecutionDossierSchema.index({ clientCompanyId: 1, createdAt: -1 })

export default mongoose.models.ExecutionDossier || mongoose.model<IExecutionDossier>('ExecutionDossier', ExecutionDossierSchema)
