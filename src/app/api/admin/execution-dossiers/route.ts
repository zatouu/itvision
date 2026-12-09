import { NextRequest, NextResponse } from 'next/server'
import { connectMongoose } from '@/lib/mongoose'
import ExecutionDossier, { type DossierStatus } from '@/lib/models/ExecutionDossier'
import AcceptanceReport from '@/lib/models/AcceptanceReport'
import Client from '@/lib/models/Client'
import Project from '@/lib/models/Project'
import User from '@/lib/models/User'
import { requireAdminApi } from '@/lib/api-auth'
import { nextDoeNumero } from '@/lib/finance/billing'
import { safeSearchRegex, sanitizeMongoId } from '@/lib/security-utils'
import {
  DEFAULT_MAINTENANCE_GUIDE,
  DEFAULT_OPERATIONS_GUIDE,
  fallbackSystemLabel,
} from '@/lib/execution-dossier'

const DOSSIER_STATUSES: readonly DossierStatus[] = ['draft', 'delivered', 'archived']
const ALLOWED_TRANSITIONS: Record<DossierStatus, readonly DossierStatus[]> = {
  draft: ['delivered'],
  delivered: ['archived'],
  archived: [],
}

type JsonObject = Record<string, unknown>
type DateLike = Date | string

type StoredExecutionDossier = {
  _id: unknown
  numero: string
  title?: string
  projectId?: unknown
  acceptanceReportId?: unknown
  clientUserId?: unknown
  clientCompanyId?: unknown
  client?: { name?: string; address?: string; phone?: string; email?: string }
  site?: { name?: string; address?: string }
  version?: string
  status: DossierStatus
  deliveredAt?: DateLike
  deliveryNote?: string
  systems?: unknown[]
  implantation?: unknown[]
  cabling?: unknown[]
  network?: unknown[]
  recorderConfig?: unknown[]
  access?: unknown[]
  operationsGuide?: string
  maintenanceGuide?: string
  notes?: string
  attachments?: unknown[]
  createdBy?: string
  updatedAt?: DateLike
}

type ProjectPrefill = {
  title: string
  clientUserId?: string
  clientCompanyId?: string
  client: { name: string; address: string; phone: string; email: string }
  site: { name: string; address: string }
  systems: Array<{
    label: string
    items: Array<{ designation: string; reference: string; quantity: number; serialNumber: string }>
  }>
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

function firstText(...values: unknown[]): string {
  for (const value of values) {
    const s = str(value, 1000).trim()
    if (s) return s
  }
  return ''
}

function parseDate(value: unknown): Date | null {
  if (value === undefined || value === null || value === '') return null
  const date = value instanceof Date ? value : new Date(String(value))
  return Number.isNaN(date.getTime()) ? null : date
}

function quantity(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return 1
  return Math.max(0, Math.min(100000, Math.round(n)))
}

function hasText(value: unknown): boolean {
  return str(value, 3000).trim().length > 0
}

function rowHasContent(row: JsonObject, fields: string[]): boolean {
  return fields.some((field) => {
    const value = row[field]
    if (typeof value === 'number' && Number.isFinite(value)) return true
    return hasText(value)
  })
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

function validateArrayPayload(body: JsonObject): string | null {
  for (const key of ['systems', 'implantation', 'cabling', 'network', 'recorderConfig', 'access', 'attachments'] as const) {
    if (body[key] !== undefined && !Array.isArray(body[key])) {
      return `Le champ ${key} doit être un tableau`
    }
  }

  if (Array.isArray(body.systems)) {
    for (const [systemIndex, rawSystem] of body.systems.entries()) {
      if (!isRecord(rawSystem)) return `Le système ${systemIndex + 1} doit être un objet`
      if (rawSystem.items !== undefined && !Array.isArray(rawSystem.items)) {
        return `Les équipements du système ${systemIndex + 1} doivent être un tableau`
      }
      const items = Array.isArray(rawSystem.items) ? rawSystem.items : []
      const meaningfulItems = items.filter((rawItem) => {
        if (!isRecord(rawItem)) return true
        return rowHasContent(rawItem, ['designation', 'reference', 'serialNumber']) || rawItem.quantity !== undefined
      })
      if (!hasText(rawSystem.label) && meaningfulItems.length > 0) {
        return `Le système ${systemIndex + 1} doit avoir un libellé`
      }
      for (const [itemIndex, rawItem] of items.entries()) {
        if (!isRecord(rawItem)) return `L’équipement ${itemIndex + 1} du système ${systemIndex + 1} doit être un objet`
        const meaningful = rowHasContent(rawItem, ['designation', 'reference', 'serialNumber']) || rawItem.quantity !== undefined
        if (meaningful && !hasText(rawItem.designation)) {
          return `L’équipement ${itemIndex + 1} du système ${systemIndex + 1} doit avoir une désignation`
        }
      }
    }
  }

  const requiredMatrix: Array<{
    key: 'implantation' | 'cabling' | 'network' | 'recorderConfig' | 'access'
    label: string
    required: string
    fields: string[]
  }> = [
    { key: 'implantation', label: 'La ligne d’implantation', required: 'ref', fields: ['ref', 'location', 'level', 'model', 'ip', 'serialNumber'] },
    { key: 'cabling', label: 'La ligne de câblage', required: 'cableRef', fields: ['cableRef', 'switchPort', 'channel', 'equipment'] },
    { key: 'network', label: 'La ligne réseau', required: 'param', fields: ['param', 'value'] },
    { key: 'recorderConfig', label: 'La ligne de configuration', required: 'param', fields: ['param', 'value'] },
    { key: 'access', label: 'La ligne d’accès', required: 'equipment', fields: ['system', 'equipment', 'username', 'password', 'accessType', 'notes'] },
  ]

  for (const spec of requiredMatrix) {
    if (!Array.isArray(body[spec.key])) continue
    for (const [index, rawRow] of (body[spec.key] as unknown[]).entries()) {
      if (!isRecord(rawRow)) return `${spec.label} ${index + 1} doit être un objet`
      if (rowHasContent(rawRow, spec.fields) && !hasText(rawRow[spec.required])) {
        return `${spec.label} ${index + 1} est incomplète : le champ obligatoire est manquant`
      }
    }
  }

  if (Array.isArray(body.attachments)) {
    for (const [index, rawAttachment] of body.attachments.entries()) {
      if (!isRecord(rawAttachment)) return `La pièce jointe ${index + 1} doit être un objet`
      if (rawAttachment.url !== undefined && !isValidAttachmentUrl(rawAttachment.url)) {
        return `URL de pièce jointe invalide à la ligne ${index + 1}`
      }
    }
  }

  return null
}

function cleanSystems(input: unknown) {
  if (!Array.isArray(input)) return []
  return input.slice(0, 40).map((rawSystem) => {
    const system = isRecord(rawSystem) ? rawSystem : {}
    const items = Array.isArray(system.items) ? system.items : []
    return {
      label: str(system.label, 180).trim(),
      items: items.slice(0, 200).map((rawItem) => {
        const item = isRecord(rawItem) ? rawItem : {}
        return {
          designation: str(item.designation, 240).trim(),
          reference: str(item.reference, 240),
          quantity: quantity(item.quantity),
          serialNumber: str(item.serialNumber, 240),
        }
      }).filter(item => item.designation || item.reference.trim() || item.serialNumber.trim()),
    }
  }).filter(system => system.label || system.items.length > 0)
}

function cleanImplantation(input: unknown) {
  if (!Array.isArray(input)) return []
  return input.slice(0, 500).map((rawRow) => {
    const row = isRecord(rawRow) ? rawRow : {}
    return {
      ref: str(row.ref, 80).trim(),
      location: str(row.location, 240),
      level: str(row.level, 120),
      model: str(row.model, 180),
      ip: str(row.ip, 120),
      serialNumber: str(row.serialNumber, 180),
    }
  }).filter(row => row.ref || row.location.trim() || row.level.trim() || row.model.trim() || row.ip.trim() || row.serialNumber.trim())
}

function cleanCabling(input: unknown) {
  if (!Array.isArray(input)) return []
  return input.slice(0, 500).map((rawRow) => {
    const row = isRecord(rawRow) ? rawRow : {}
    return {
      cableRef: str(row.cableRef, 80).trim(),
      switchPort: str(row.switchPort, 120),
      channel: str(row.channel, 120),
      equipment: str(row.equipment, 240),
    }
  }).filter(row => row.cableRef || row.switchPort.trim() || row.channel.trim() || row.equipment.trim())
}

function cleanKeyValues(input: unknown) {
  if (!Array.isArray(input)) return []
  return input.slice(0, 200).map((rawRow) => {
    const row = isRecord(rawRow) ? rawRow : {}
    return {
      param: str(row.param, 240).trim(),
      value: str(row.value, 1200),
    }
  }).filter(row => row.param || row.value.trim())
}

function cleanAccess(input: unknown) {
  if (!Array.isArray(input)) return []
  return input.slice(0, 200).map((rawRow) => {
    const row = isRecord(rawRow) ? rawRow : {}
    return {
      system: str(row.system, 160),
      equipment: str(row.equipment, 240).trim(),
      username: str(row.username, 180),
      password: str(row.password, 240),
      accessType: str(row.accessType, 140),
      notes: str(row.notes, 1200),
    }
  }).filter(row => row.system.trim() || row.equipment || row.username.trim() || row.password.trim() || row.accessType.trim() || row.notes.trim())
}

function cleanAttachments(input: unknown) {
  if (!Array.isArray(input)) return []
  return input.slice(0, 40).map((rawAttachment) => {
    const attachment = isRecord(rawAttachment) ? rawAttachment : {}
    const uploadedAt = parseDate(attachment.uploadedAt) || new Date()
    const size = Number(attachment.size)
    return {
      name: str(attachment.name, 240),
      url: str(attachment.url, 1000),
      type: str(attachment.type, 120),
      ...(Number.isFinite(size) && size >= 0 ? { size: Math.round(size) } : {}),
      uploadedAt,
      category: str(attachment.category, 80),
    }
  }).filter(attachment => attachment.name && attachment.url)
}

function projectPrefillData(project: JsonObject): ProjectPrefill {
  const company = isRecord(project.clientCompanyId) ? project.clientCompanyId : {}
  const account = isRecord(project.clientId) ? project.clientId : {}
  const snapshot = isRecord(project.clientSnapshot) ? project.clientSnapshot : {}
  const site = isRecord(project.site) ? project.site : {}
  const products = Array.isArray(project.products) ? project.products : []

  const items = products.map((rawProduct) => {
    const product = isRecord(rawProduct) ? rawProduct : {}
    const designation = firstText(product.name, product.model, product.brand)
    const reference = [firstText(product.brand), firstText(product.model)].filter(Boolean).join(' ')
    return {
      designation,
      reference,
      quantity: quantity(product.quantity),
      serialNumber: '',
    }
  }).filter(item => item.designation)

  return {
    title: `Dossier d’exécution — ${firstText(project.name)}`,
    clientUserId: asObjectIdString(project.clientId) || undefined,
    clientCompanyId: asObjectIdString(project.clientCompanyId) || undefined,
    client: {
      name: firstText(company.company, company.name, snapshot.company, snapshot.contact, account.company, account.name),
      address: firstText(company.address, company.city),
      phone: firstText(company.phone, snapshot.phone, account.phone),
      email: firstText(company.email, snapshot.email, account.email),
    },
    site: {
      name: firstText(site.name, project.name),
      address: firstText(site.address, project.address),
    },
    systems: items.length > 0 ? [{ label: fallbackSystemLabel(project.serviceType), items }] : [],
  }
}

async function loadProject(projectId: string): Promise<JsonObject | null> {
  return await Project.findById(projectId)
    .populate('clientId', 'name email phone company')
    .populate('clientCompanyId', 'name company email phone address city')
    .lean() as unknown as JsonObject | null
}

/**
 * La liste sert aux tableaux de bord : elle conserve le nombre de lignes d'accès
 * mais ne renvoie ni identifiants/mots de passe, ni notes internes, ni les longs
 * guides. Le détail complet reste disponible aux admins via ?id= pour l'édition.
 */
function listDossierShape(raw: unknown): JsonObject {
  const dossier: JsonObject = { ...(isRecord(raw) ? raw : {}) }
  delete dossier.notes
  delete dossier.operationsGuide
  delete dossier.maintenanceGuide
  const accessRows = Array.isArray(dossier.access) ? dossier.access : []
  dossier.access = accessRows.map((rawRow) => {
    const row = isRecord(rawRow) ? rawRow : {}
    return {
      system: str(row.system, 160),
      equipment: str(row.equipment, 240),
      accessType: str(row.accessType, 140),
    }
  })
  return dossier
}

function nestedText(
  container: JsonObject,
  key: string,
  prefillValue: unknown,
  existingValue: unknown,
  usePrefill: boolean,
  maxLength: number,
): string {
  if (container[key] !== undefined) return str(container[key], maxLength)
  if (usePrefill) return str(prefillValue, maxLength)
  return str(existingValue, maxLength)
}

// GET : liste des DOE, détail avec ?id=, ou pré-remplissage serveur avec ?prefillProjectId=
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdminApi(request)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    await connectMongoose()
    const { searchParams } = new URL(request.url)

    const prefillProjectId = asObjectIdString(searchParams.get('prefillProjectId'))
    if (searchParams.has('prefillProjectId')) {
      if (!prefillProjectId) return NextResponse.json({ error: 'Identifiant de projet invalide' }, { status: 400 })
      const project = await loadProject(prefillProjectId)
      if (!project) return NextResponse.json({ error: 'Le projet lié est introuvable' }, { status: 404 })
      return NextResponse.json({ prefill: projectPrefillData(project) })
    }

    const idParam = searchParams.get('id')
    if (idParam) {
      const id = asObjectIdString(idParam)
      if (!id) return NextResponse.json({ error: 'Identifiant invalide' }, { status: 400 })
      const dossier = await ExecutionDossier.findById(id).lean()
      if (!dossier) return NextResponse.json({ error: 'Dossier d’exécution introuvable' }, { status: 404 })
      return NextResponse.json({ dossier })
    }

    const query: JsonObject = {}
    const projectId = asObjectIdString(searchParams.get('projectId'))
    const clientCompanyId = asObjectIdString(searchParams.get('clientCompanyId'))
    const acceptanceReportId = asObjectIdString(searchParams.get('acceptanceReportId'))
    const status = searchParams.get('status')
    const q = (searchParams.get('q') || '').trim()

    if (projectId) query.projectId = projectId
    if (clientCompanyId) query.clientCompanyId = clientCompanyId
    if (acceptanceReportId) query.acceptanceReportId = acceptanceReportId
    if (isOneOf(status, DOSSIER_STATUSES)) query.status = status
    if (q) {
      const rx = safeSearchRegex(q.slice(0, 120))
      query.$or = [
        { numero: rx },
        { title: rx },
        { 'client.name': rx },
        { 'site.name': rx },
      ]
    }

    const dossiers = await ExecutionDossier.find(query)
      .sort({ createdAt: -1 })
      .limit(200)
      .lean()

    return NextResponse.json({ dossiers: dossiers.map(listDossierShape) })
  } catch (error) {
    console.error('Erreur GET /api/admin/execution-dossiers:', error)
    return NextResponse.json(
      { error: 'Erreur lors de la récupération des dossiers d’exécution' },
      { status: 500 },
    )
  }
}

async function saveDossier(request: NextRequest, requireExisting: boolean) {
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
    if (requireExisting && !id) {
      return NextResponse.json({ error: 'Identifiant requis pour une mise à jour' }, { status: 400 })
    }

    const existing = id
      ? await ExecutionDossier.findById(id).lean() as unknown as StoredExecutionDossier | null
      : null
    if (id && !existing) return NextResponse.json({ error: 'Dossier d’exécution introuvable' }, { status: 404 })

    if (existing && body.updatedAt !== undefined) {
      const clientUpdatedAt = parseDate(body.updatedAt)
      const currentUpdatedAt = parseDate(existing.updatedAt)
      if (!clientUpdatedAt || !currentUpdatedAt || clientUpdatedAt.getTime() !== currentUpdatedAt.getTime()) {
        return NextResponse.json({ error: 'Ce dossier a été modifié entre-temps. Rechargez-le avant de poursuivre.' }, { status: 409 })
      }
    }

    if (body.status !== undefined && !isOneOf(body.status, DOSSIER_STATUSES)) {
      return NextResponse.json({ error: `Statut invalide : ${String(body.status)}` }, { status: 400 })
    }

    if (existing?.status === 'archived') {
      return NextResponse.json({ error: 'Un dossier archivé est en lecture seule' }, { status: 409 })
    }

    // Une fois remis, le DOE devient opposable : son contenu est figé. Seule
    // l'archivage reste possible ; les éventuels champs de contenu renvoyés par
    // le formulaire sont ignorés pour ne pas réécrire le document remis.
    if (existing?.status === 'delivered') {
      const requestedStatus = isOneOf(body.status, DOSSIER_STATUSES) ? body.status : existing.status
      if (requestedStatus !== 'archived') {
        return NextResponse.json({ error: 'Un dossier remis ne peut plus être modifié (archivage uniquement)' }, { status: 409 })
      }
      const dossier = await ExecutionDossier.findByIdAndUpdate(
        existing._id,
        { $set: { status: 'archived' } },
        { new: true, runValidators: true },
      ).lean()
      if (!dossier) return NextResponse.json({ error: 'Dossier d’exécution introuvable' }, { status: 404 })
      return NextResponse.json({ success: true, dossier })
    }

    const payloadError = validateArrayPayload(body)
    if (payloadError) return NextResponse.json({ error: payloadError }, { status: 400 })

    const projectId = asObjectIdString(body.projectId !== undefined ? body.projectId : existing?.projectId)
    const acceptanceReportId = asObjectIdString(body.acceptanceReportId !== undefined ? body.acceptanceReportId : existing?.acceptanceReportId)
    const clientUserId = asObjectIdString(body.clientUserId !== undefined ? body.clientUserId : existing?.clientUserId)
    const clientCompanyId = asObjectIdString(body.clientCompanyId !== undefined ? body.clientCompanyId : existing?.clientCompanyId)

    let projectPrefill: ProjectPrefill | null = null
    if (projectId) {
      const project = await loadProject(projectId)
      if (!project) {
        return NextResponse.json({ error: 'Le projet lié est introuvable' }, { status: 400 })
      }
      if (!existing) projectPrefill = projectPrefillData(project)
    }
    if (acceptanceReportId) {
      const acceptanceExists = await AcceptanceReport.exists({ _id: acceptanceReportId })
      if (!acceptanceExists) {
        return NextResponse.json({ error: 'Le PV de réception lié est introuvable' }, { status: 400 })
      }
    }
    // Pré-remplissage serveur complet à la création : les relations du projet
    // doivent aussi être reprises quand l'appelant ne les a pas explicitement
    // fournies (un corps minimal { projectId } suffit ainsi à constituer le DOE).
    let finalClientUserId = clientUserId
    let finalClientCompanyId = clientCompanyId
    if (!existing && projectPrefill) {
      if (body.clientUserId === undefined) {
        finalClientUserId = asObjectIdString(projectPrefill.clientUserId)
      }
      if (body.clientCompanyId === undefined) {
        finalClientCompanyId = asObjectIdString(projectPrefill.clientCompanyId)
      }
    }

    if (finalClientCompanyId) {
      const companyExists = await Client.exists({ _id: finalClientCompanyId })
      if (!companyExists) {
        return NextResponse.json({ error: 'La société cliente liée est introuvable' }, { status: 400 })
      }
    }
    if (finalClientUserId) {
      const userExists = await User.exists({ _id: finalClientUserId })
      if (!userExists) {
        return NextResponse.json({ error: 'Le compte client lié est introuvable' }, { status: 400 })
      }
    }

    const usePrefill = !existing
    const bodyClient = isRecord(body.client) ? body.client : {}
    const bodySite = isRecord(body.site) ? body.site : {}
    const existingClient = existing?.client || {}
    const existingSite = existing?.site || {}
    const prefillClient = projectPrefill?.client || { name: '', address: '', phone: '', email: '' }
    const prefillSite = projectPrefill?.site || { name: '', address: '' }

    const client = {
      name: nestedText(bodyClient, 'name', prefillClient.name, existingClient.name, usePrefill, 240).trim(),
      address: nestedText(bodyClient, 'address', prefillClient.address, existingClient.address, usePrefill, 600),
      phone: nestedText(bodyClient, 'phone', prefillClient.phone, existingClient.phone, usePrefill, 80),
      email: nestedText(bodyClient, 'email', prefillClient.email, existingClient.email, usePrefill, 240),
    }
    if (!client.name) {
      return NextResponse.json({ error: 'Le nom du client est requis' }, { status: 400 })
    }

    const site = {
      name: nestedText(bodySite, 'name', prefillSite.name, existingSite.name, usePrefill, 240),
      address: nestedText(bodySite, 'address', prefillSite.address, existingSite.address, usePrefill, 600),
    }

    const status: DossierStatus = existing
      ? (isOneOf(body.status, DOSSIER_STATUSES) ? body.status : existing.status)
      : 'draft'

    if (existing && status !== existing.status && !ALLOWED_TRANSITIONS[existing.status].includes(status)) {
      return NextResponse.json({ error: `Transition de statut interdite : ${existing.status} → ${status}` }, { status: 400 })
    }

    const now = new Date()
    // À ce point un dossier existant est nécessairement encore en brouillon :
    // les statuts remis/archivés ont été traités comme lecture seule plus haut.
    const enteringDelivered = status === 'delivered'
    const deliveredAt = parseDate(existing?.deliveredAt) || (enteringDelivered ? now : undefined)

    const systemsSource = body.systems !== undefined ? body.systems : existing?.systems ?? projectPrefill?.systems
    const implantationSource = body.implantation !== undefined ? body.implantation : existing?.implantation
    const cablingSource = body.cabling !== undefined ? body.cabling : existing?.cabling
    const networkSource = body.network !== undefined ? body.network : existing?.network
    const recorderConfigSource = body.recorderConfig !== undefined ? body.recorderConfig : existing?.recorderConfig
    const accessSource = body.access !== undefined ? body.access : existing?.access
    const attachmentsSource = body.attachments !== undefined ? body.attachments : existing?.attachments

    const version = str(body.version !== undefined ? body.version : existing?.version, 40).trim() || '1.0'
    const title = str(body.title !== undefined ? body.title : usePrefill ? projectPrefill?.title : existing?.title, 240)
    const operationsGuide = str(
      body.operationsGuide !== undefined
        ? body.operationsGuide
        : existing?.operationsGuide ?? DEFAULT_OPERATIONS_GUIDE,
      30000,
    )
    const maintenanceGuide = str(
      body.maintenanceGuide !== undefined
        ? body.maintenanceGuide
        : existing?.maintenanceGuide ?? DEFAULT_MAINTENANCE_GUIDE,
      30000,
    )

    const dossierData: JsonObject = {
      numero: existing?.numero || await nextDoeNumero(),
      title,
      client,
      site,
      version,
      status,
      ...(deliveredAt ? { deliveredAt } : {}),
      deliveryNote: str(body.deliveryNote !== undefined ? body.deliveryNote : existing?.deliveryNote, 2000),
      systems: cleanSystems(systemsSource),
      implantation: cleanImplantation(implantationSource),
      cabling: cleanCabling(cablingSource),
      network: cleanKeyValues(networkSource),
      recorderConfig: cleanKeyValues(recorderConfigSource),
      access: cleanAccess(accessSource),
      operationsGuide,
      maintenanceGuide,
      notes: str(body.notes !== undefined ? body.notes : existing?.notes, 8000),
      attachments: cleanAttachments(attachmentsSource),
      createdBy: existing?.createdBy || auth.user.id,
    }

    const relationSet: JsonObject = {}
    const relationUnset: JsonObject = {}
    const relations: Array<[string, string | null]> = [
      ['projectId', projectId],
      ['acceptanceReportId', acceptanceReportId],
      ['clientUserId', finalClientUserId],
      ['clientCompanyId', finalClientCompanyId],
    ]
    for (const [key, value] of relations) {
      if (value) relationSet[key] = value
      else relationUnset[key] = ''
    }

    let dossier: StoredExecutionDossier | null
    if (existing) {
      dossier = await ExecutionDossier.findByIdAndUpdate(
        existing._id,
        { $set: { ...dossierData, ...relationSet }, $unset: relationUnset },
        { new: true, runValidators: true },
      ).lean() as unknown as StoredExecutionDossier | null
      if (!dossier) return NextResponse.json({ error: 'Dossier d’exécution introuvable' }, { status: 404 })
    } else {
      const createData = { ...dossierData, ...relationSet }
      let created = new ExecutionDossier(createData)
      try {
        await created.save()
      } catch (error) {
        // Collision rare du compteur de numérotation : une seule ré-incrémentation arbitrée.
        if ((error as { code?: number })?.code !== 11000) throw error
        createData.numero = await nextDoeNumero()
        created = new ExecutionDossier(createData)
        await created.save()
      }
      dossier = created.toObject() as unknown as StoredExecutionDossier
    }

    return NextResponse.json({ success: true, dossier })
  } catch (error) {
    console.error('Erreur POST/PATCH /api/admin/execution-dossiers:', error)
    const mongoError = error as { code?: number; message?: string }
    if (mongoError?.code === 11000) {
      return NextResponse.json({ error: 'Numéro de dossier déjà utilisé' }, { status: 409 })
    }
    if (mongoError?.message?.includes('validation failed')) {
      return NextResponse.json({ error: 'Données du dossier d’exécution invalides' }, { status: 400 })
    }
    return NextResponse.json(
      { error: 'Erreur lors de la sauvegarde du dossier d’exécution' },
      { status: 500 },
    )
  }
}

// POST : création (sans id) ou mise à jour complète (id présent) — miroir des PV
export async function POST(request: NextRequest) {
  return saveDossier(request, false)
}

// PATCH : mise à jour explicite d'un dossier existant
export async function PATCH(request: NextRequest) {
  return saveDossier(request, true)
}

// DELETE : suppression réservée aux brouillons
export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireAdminApi(request)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const { searchParams } = new URL(request.url)
    const dossierId = asObjectIdString(searchParams.get('id'))
    if (!dossierId) {
      return NextResponse.json({ error: 'ID manquant ou invalide' }, { status: 400 })
    }

    await connectMongoose()

    const deleted = await ExecutionDossier.deleteOne({ _id: dossierId, status: 'draft' })
    if (deleted.deletedCount === 0) {
      return NextResponse.json({ error: 'Dossier introuvable ou seul un brouillon peut être supprimé' }, { status: 409 })
    }
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Erreur DELETE /api/admin/execution-dossiers:', error)
    return NextResponse.json(
      { error: 'Erreur lors de la suppression du dossier d’exécution' },
      { status: 500 },
    )
  }
}
