'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Building2,
  Cable,
  CheckCircle2,
  Download,
  FileArchive,
  FileText,
  FolderKanban,
  KeyRound,
  Loader2,
  MapPin,
  Network,
  Plus,
  Save,
  ServerCog,
  ShieldAlert,
  Trash2,
  Wrench,
  X,
} from 'lucide-react'
import Breadcrumb from '@/components/Breadcrumb'
import FileDropZone from '@/components/ui/FileDropZone'
import NumInput from '@/components/ui/NumInput'
import { useToastContext } from '@/components/ToastProvider'
import { apiErrorMessage, readJsonResponse } from '@/lib/http/read-json'
import { DOCUMENT_ACCEPT, uploadFile } from '@/lib/http/upload-file'
import { DEFAULT_MAINTENANCE_GUIDE, DEFAULT_OPERATIONS_GUIDE } from '@/lib/execution-dossier'
import type { DossierStatus } from '@/lib/models/ExecutionDossier'

type EquipmentForm = {
  key: string
  designation: string
  reference: string
  quantity: number | undefined
  serialNumber: string
}

type SystemForm = {
  key: string
  label: string
  items: EquipmentForm[]
}

type ImplantationForm = {
  key: string
  ref: string
  location: string
  level: string
  model: string
  ip: string
  serialNumber: string
}

type CablingForm = {
  key: string
  cableRef: string
  switchPort: string
  channel: string
  equipment: string
}

type KeyValueForm = {
  key: string
  param: string
  value: string
}

type AccessForm = {
  key: string
  system: string
  equipment: string
  username: string
  password: string
  accessType: string
  notes: string
}

type AttachmentForm = {
  name: string
  url: string
  type: string
  size: number
  uploadedAt?: string
  category?: string
}

type DossierForm = {
  _id?: string
  numero: string
  title: string
  projectId: string
  acceptanceReportId: string
  clientUserId: string
  clientCompanyId: string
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
  version: string
  status: DossierStatus
  deliveredAt?: string
  deliveryNote: string
  systems: SystemForm[]
  implantation: ImplantationForm[]
  cabling: CablingForm[]
  network: KeyValueForm[]
  recorderConfig: KeyValueForm[]
  access: AccessForm[]
  operationsGuide: string
  maintenanceGuide: string
  notes: string
  attachments: AttachmentForm[]
  updatedAt?: string
}

const INPUT_CLASS = 'w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:cursor-not-allowed disabled:bg-stone-100 disabled:text-stone-500'
const TEXTAREA_CLASS = `${INPUT_CLASS} min-h-[92px] resize-y`

const STATUS_LABELS: Record<DossierStatus, string> = {
  draft: 'Brouillon',
  delivered: 'Remis',
  archived: 'Archivé',
}

const STATUS_CLASSES: Record<DossierStatus, string> = {
  draft: 'border-stone-200 bg-stone-100 text-stone-700',
  delivered: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  archived: 'border-zinc-200 bg-zinc-100 text-zinc-500',
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function numberValue(value: unknown): number | undefined {
  const n = Number(value)
  return Number.isFinite(n) ? n : undefined
}

function objectId(value: unknown): string {
  if (typeof value === 'string') return /^[a-fA-F0-9]{24}$/.test(value) ? value : ''
  if (isRecord(value) && '_id' in value) return objectId(value._id)
  return ''
}

function firstText(...values: unknown[]): string {
  for (const value of values) {
    const s = text(value).trim()
    if (s) return s
  }
  return ''
}

function newKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

function displayDate(value?: string): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('fr-FR')
}

function emptyEquipment(): EquipmentForm {
  // Quantité vide pendant la saisie : le défaut 1 est appliqué côté serveur à
  // l'enregistrement, conformément à la règle des saisies numériques.
  return { key: newKey('equipment'), designation: '', reference: '', quantity: undefined, serialNumber: '' }
}

function emptySystem(): SystemForm {
  return { key: newKey('system'), label: '', items: [emptyEquipment()] }
}

function emptyImplantation(): ImplantationForm {
  return { key: newKey('implantation'), ref: '', location: '', level: '', model: '', ip: '', serialNumber: '' }
}

function emptyCabling(): CablingForm {
  return { key: newKey('cabling'), cableRef: '', switchPort: '', channel: '', equipment: '' }
}

function emptyKeyValue(prefix: string): KeyValueForm {
  return { key: newKey(prefix), param: '', value: '' }
}

function emptyAccess(): AccessForm {
  return { key: newKey('access'), system: '', equipment: '', username: '', password: '', accessType: '', notes: '' }
}

function emptyDossier(): DossierForm {
  return {
    numero: '',
    title: '',
    projectId: '',
    acceptanceReportId: '',
    clientUserId: '',
    clientCompanyId: '',
    client: { name: '', address: '', phone: '', email: '' },
    site: { name: '', address: '' },
    version: '1.0',
    status: 'draft',
    deliveryNote: '',
    systems: [emptySystem()],
    implantation: [emptyImplantation()],
    cabling: [emptyCabling()],
    network: [emptyKeyValue('network')],
    recorderConfig: [emptyKeyValue('recorder')],
    access: [emptyAccess()],
    operationsGuide: DEFAULT_OPERATIONS_GUIDE,
    maintenanceGuide: DEFAULT_MAINTENANCE_GUIDE,
    notes: '',
    attachments: [],
  }
}

function mergeTextSection<T extends Record<string, string>>(base: T, patch: T): T {
  const merged = { ...base }
  for (const key of Object.keys(patch) as Array<keyof T>) {
    if (patch[key].trim()) merged[key] = patch[key]
  }
  return merged
}

function normalizeEquipment(raw: unknown): EquipmentForm {
  const item = isRecord(raw) ? raw : {}
  return {
    key: newKey('equipment'),
    designation: text(item.designation),
    reference: text(item.reference),
    quantity: numberValue(item.quantity),
    serialNumber: text(item.serialNumber),
  }
}

function normalizeSystems(input: unknown): SystemForm[] {
  if (!Array.isArray(input)) return []
  return input.map((rawSystem) => {
    const system = isRecord(rawSystem) ? rawSystem : {}
    return {
      key: newKey('system'),
      label: text(system.label),
      items: Array.isArray(system.items) ? system.items.map(normalizeEquipment) : [],
    }
  })
}

function normalizeImplantation(input: unknown): ImplantationForm[] {
  if (!Array.isArray(input)) return []
  return input.map((rawRow) => {
    const row = isRecord(rawRow) ? rawRow : {}
    return {
      key: newKey('implantation'),
      ref: text(row.ref),
      location: text(row.location),
      level: text(row.level),
      model: text(row.model),
      ip: text(row.ip),
      serialNumber: text(row.serialNumber),
    }
  })
}

function normalizeCabling(input: unknown): CablingForm[] {
  if (!Array.isArray(input)) return []
  return input.map((rawRow) => {
    const row = isRecord(rawRow) ? rawRow : {}
    return {
      key: newKey('cabling'),
      cableRef: text(row.cableRef),
      switchPort: text(row.switchPort),
      channel: text(row.channel),
      equipment: text(row.equipment),
    }
  })
}

function normalizeKeyValues(input: unknown, prefix: string): KeyValueForm[] {
  if (!Array.isArray(input)) return []
  return input.map((rawRow) => {
    const row = isRecord(rawRow) ? rawRow : {}
    return {
      key: newKey(prefix),
      param: text(row.param),
      value: text(row.value),
    }
  })
}

function normalizeAccess(input: unknown): AccessForm[] {
  if (!Array.isArray(input)) return []
  return input.map((rawRow) => {
    const row = isRecord(rawRow) ? rawRow : {}
    return {
      key: newKey('access'),
      system: text(row.system),
      equipment: text(row.equipment),
      username: text(row.username),
      password: text(row.password),
      accessType: text(row.accessType),
      notes: text(row.notes),
    }
  })
}

function normalizeDossier(raw: unknown): DossierForm {
  const dossier = isRecord(raw) ? raw : {}
  const client = isRecord(dossier.client) ? dossier.client : {}
  const site = isRecord(dossier.site) ? dossier.site : {}
  return {
    _id: objectId(dossier._id) || undefined,
    numero: text(dossier.numero),
    title: text(dossier.title),
    projectId: objectId(dossier.projectId),
    acceptanceReportId: objectId(dossier.acceptanceReportId),
    clientUserId: objectId(dossier.clientUserId),
    clientCompanyId: objectId(dossier.clientCompanyId),
    client: {
      name: text(client.name),
      address: text(client.address),
      phone: text(client.phone),
      email: text(client.email),
    },
    site: {
      name: text(site.name),
      address: text(site.address),
    },
    version: text(dossier.version) || '1.0',
    status: text(dossier.status) === 'delivered' || text(dossier.status) === 'archived' ? text(dossier.status) as DossierStatus : 'draft',
    deliveredAt: text(dossier.deliveredAt) || undefined,
    deliveryNote: text(dossier.deliveryNote),
    systems: normalizeSystems(dossier.systems),
    implantation: normalizeImplantation(dossier.implantation),
    cabling: normalizeCabling(dossier.cabling),
    network: normalizeKeyValues(dossier.network, 'network'),
    recorderConfig: normalizeKeyValues(dossier.recorderConfig, 'recorder'),
    access: normalizeAccess(dossier.access),
    operationsGuide: text(dossier.operationsGuide) || DEFAULT_OPERATIONS_GUIDE,
    maintenanceGuide: text(dossier.maintenanceGuide) || DEFAULT_MAINTENANCE_GUIDE,
    notes: text(dossier.notes),
    attachments: Array.isArray(dossier.attachments)
      ? dossier.attachments.map((rawAttachment) => {
          const attachment = isRecord(rawAttachment) ? rawAttachment : {}
          return {
            name: text(attachment.name),
            url: text(attachment.url),
            type: text(attachment.type),
            size: numberValue(attachment.size) || 0,
            uploadedAt: text(attachment.uploadedAt) || undefined,
            category: text(attachment.category) || undefined,
          }
        }).filter(attachment => attachment.name && attachment.url)
      : [],
    updatedAt: text(dossier.updatedAt) || undefined,
  }
}

function serializeDossier(form: DossierForm, includeUpdatedAt = true) {
  const trim = (value: string) => value.trim()
  return {
    ...(form._id ? { _id: form._id } : {}),
    ...(includeUpdatedAt && form.updatedAt ? { updatedAt: form.updatedAt } : {}),
    title: trim(form.title),
    // `null` (et non undefined) doit être envoyé pour délier explicitement une
    // relation existante : undefined serait simplement omis du JSON puis interprété
    // côté serveur comme « conserver la valeur actuelle ».
    projectId: form.projectId || null,
    acceptanceReportId: form.acceptanceReportId || null,
    clientUserId: form.clientUserId || null,
    clientCompanyId: form.clientCompanyId || null,
    client: {
      name: trim(form.client.name),
      address: trim(form.client.address),
      phone: trim(form.client.phone),
      email: trim(form.client.email),
    },
    site: {
      name: trim(form.site.name),
      address: trim(form.site.address),
    },
    version: trim(form.version) || '1.0',
    status: form.status,
    deliveryNote: form.deliveryNote,
    systems: form.systems.map(system => ({
      label: trim(system.label),
      items: system.items.map(item => ({
        designation: trim(item.designation),
        reference: trim(item.reference),
        quantity: item.quantity,
        serialNumber: trim(item.serialNumber),
      })).filter(item => item.designation || item.reference || item.serialNumber || item.quantity !== undefined),
    })).filter(system => system.label || system.items.length > 0),
    implantation: form.implantation.map(row => ({
      ref: trim(row.ref),
      location: trim(row.location),
      level: trim(row.level),
      model: trim(row.model),
      ip: trim(row.ip),
      serialNumber: trim(row.serialNumber),
    })).filter(row => row.ref || row.location || row.level || row.model || row.ip || row.serialNumber),
    cabling: form.cabling.map(row => ({
      cableRef: trim(row.cableRef),
      switchPort: trim(row.switchPort),
      channel: trim(row.channel),
      equipment: trim(row.equipment),
    })).filter(row => row.cableRef || row.switchPort || row.channel || row.equipment),
    network: form.network.map(row => ({
      param: trim(row.param),
      value: row.value,
    })).filter(row => row.param || row.value.trim()),
    recorderConfig: form.recorderConfig.map(row => ({
      param: trim(row.param),
      value: row.value,
    })).filter(row => row.param || row.value.trim()),
    access: form.access.map(row => ({
      system: trim(row.system),
      equipment: trim(row.equipment),
      username: trim(row.username),
      password: row.password,
      accessType: trim(row.accessType),
      notes: row.notes,
    })).filter(row => row.system || row.equipment || row.username || row.password || row.accessType || row.notes.trim()),
    operationsGuide: form.operationsGuide,
    maintenanceGuide: form.maintenanceGuide,
    notes: form.notes,
    attachments: form.attachments,
  }
}

type ProjectPrefillResult = {
  title: string
  clientUserId: string
  clientCompanyId: string
  client: DossierForm['client']
  site: DossierForm['site']
  systems: SystemForm[]
}

async function projectPrefill(projectId: string): Promise<ProjectPrefillResult | null> {
  if (!/^[a-fA-F0-9]{24}$/.test(projectId)) return null
  try {
    const res = await fetch(`/api/admin/execution-dossiers?prefillProjectId=${encodeURIComponent(projectId)}`, { credentials: 'include' })
    if (!res.ok) return null
    const data = await readJsonResponse<{ prefill?: unknown }>(res)
    const prefill = isRecord(data.prefill) ? data.prefill : null
    if (!prefill) return null
    const client = isRecord(prefill.client) ? prefill.client : {}
    const site = isRecord(prefill.site) ? prefill.site : {}
    return {
      title: text(prefill.title),
      clientUserId: objectId(prefill.clientUserId),
      clientCompanyId: objectId(prefill.clientCompanyId),
      client: {
        name: text(client.name),
        address: text(client.address),
        phone: text(client.phone),
        email: text(client.email),
      },
      site: {
        name: text(site.name),
        address: text(site.address),
      },
      systems: normalizeSystems(prefill.systems),
    }
  } catch {
    return null
  }
}

async function clientPrefill(clientCompanyId: string) {
  if (!/^[a-fA-F0-9]{24}$/.test(clientCompanyId)) return null
  try {
    const res = await fetch(`/api/admin/clients/${encodeURIComponent(clientCompanyId)}`, { credentials: 'include' })
    if (!res.ok) return null
    const data = await readJsonResponse<{ client?: unknown }>(res)
    const client = isRecord(data.client) ? data.client : null
    if (!client) return null
    return {
      client: {
        name: firstText(client.company, client.name),
        address: firstText(client.address, client.city),
        phone: firstText(client.phone),
        email: firstText(client.email),
      },
    }
  } catch {
    return null
  }
}

function Field({ label, children, className = '' }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-stone-500">{label}</span>
      {children}
    </label>
  )
}

function TextInput({
  value,
  onChange,
  placeholder,
  disabled,
  type = 'text',
  list,
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  type?: string
  list?: string
}) {
  return (
    <input
      type={type}
      value={value}
      onChange={event => onChange(event.target.value)}
      placeholder={placeholder}
      disabled={disabled}
      list={list}
      className={INPUT_CLASS}
    />
  )
}

function TextArea({
  value,
  onChange,
  placeholder,
  disabled,
  rows = 3,
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  rows?: number
}) {
  return (
    <textarea
      value={value}
      onChange={event => onChange(event.target.value)}
      placeholder={placeholder}
      disabled={disabled}
      rows={rows}
      className={TEXTAREA_CLASS}
    />
  )
}

function Badge({ children, className }: { children: React.ReactNode; className: string }) {
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${className}`}>{children}</span>
}

function Section({ title, icon, children, action }: { title: string; icon: React.ReactNode; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-stone-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 px-4 py-4 sm:px-5">
        <h2 className="flex items-center gap-2 text-base font-bold text-stone-900">
          <span className="text-emerald-700">{icon}</span>
          {title}
        </h2>
        {action}
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  )
}

function RemoveRowButton({ onClick, disabled, label }: { onClick: () => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-10 items-center justify-center rounded-xl border border-stone-300 px-3 text-stone-500 transition-colors hover:bg-white hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
      aria-label={label}
      title={label}
    >
      <Trash2 className="h-4 w-4" />
    </button>
  )
}

function EquipmentRow({
  equipment,
  systemIndex,
  index,
  readOnly,
  onPatch,
  onRemove,
}: {
  equipment: EquipmentForm
  systemIndex: number
  index: number
  readOnly: boolean
  onPatch: (systemIndex: number, index: number, patch: Partial<EquipmentForm>) => void
  onRemove: (systemIndex: number, index: number) => void
}) {
  return (
    <div className="grid gap-3 rounded-xl border border-stone-200 bg-white p-3 xl:grid-cols-[minmax(170px,1.25fr)_minmax(140px,1fr)_96px_minmax(130px,0.9fr)_auto] xl:items-end">
      <Field label="Désignation">
        <TextInput value={equipment.designation} disabled={readOnly} onChange={value => onPatch(systemIndex, index, { designation: value })} placeholder="Caméra, NVR, centrale…" />
      </Field>
      <Field label="Référence / modèle">
        <TextInput value={equipment.reference} disabled={readOnly} onChange={value => onPatch(systemIndex, index, { reference: value })} placeholder="Marque et modèle" />
      </Field>
      <Field label="Quantité">
        <NumInput
          value={equipment.quantity}
          integer
          min={0}
          disabled={readOnly}
          onChange={value => onPatch(systemIndex, index, { quantity: value })}
          className={INPUT_CLASS}
          aria-label={`Quantité équipement ${index + 1}`}
        />
      </Field>
      <Field label="N° de série">
        <TextInput value={equipment.serialNumber} disabled={readOnly} onChange={value => onPatch(systemIndex, index, { serialNumber: value })} placeholder="À relever" />
      </Field>
      <RemoveRowButton onClick={() => onRemove(systemIndex, index)} disabled={readOnly} label={`Supprimer l’équipement ${index + 1}`} />
    </div>
  )
}

function SystemCard({
  system,
  index,
  readOnly,
  onPatch,
  onRemove,
  onAddItem,
  onPatchItem,
  onRemoveItem,
}: {
  system: SystemForm
  index: number
  readOnly: boolean
  onPatch: (index: number, patch: Partial<SystemForm>) => void
  onRemove: (index: number) => void
  onAddItem: (index: number) => void
  onPatchItem: (systemIndex: number, itemIndex: number, patch: Partial<EquipmentForm>) => void
  onRemoveItem: (systemIndex: number, itemIndex: number) => void
}) {
  return (
    <article className="rounded-2xl border border-stone-200 bg-stone-50/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">{index + 1}</span>
          <h3 className="font-semibold text-stone-900">Système {index + 1}</h3>
        </div>
        <div className="flex items-center gap-2">
          {!readOnly && (
            <button
              type="button"
              onClick={() => onAddItem(index)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              <Plus className="h-4 w-4" />
              Équipement
            </button>
          )}
          <button
            type="button"
            onClick={() => onRemove(index)}
            disabled={readOnly}
            className="inline-flex items-center justify-center rounded-xl border border-stone-300 bg-white p-2 text-stone-500 transition-colors hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
            aria-label={`Supprimer le système ${index + 1}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="mt-4">
        <Field label="Libellé du système">
          <TextInput value={system.label} disabled={readOnly} onChange={value => onPatch(index, { label: value })} placeholder="Vidéosurveillance, contrôle d’accès, incendie…" />
        </Field>
      </div>

      <div className="mt-4 space-y-3">
        {system.items.length === 0 && <p className="text-sm text-stone-500">Aucun équipement dans ce système.</p>}
        {system.items.map((equipment, itemIndex) => (
          <EquipmentRow
            key={equipment.key}
            equipment={equipment}
            systemIndex={index}
            index={itemIndex}
            readOnly={readOnly}
            onPatch={onPatchItem}
            onRemove={onRemoveItem}
          />
        ))}
      </div>
    </article>
  )
}

function ImplantationRow({
  row,
  index,
  readOnly,
  onPatch,
  onRemove,
}: {
  row: ImplantationForm
  index: number
  readOnly: boolean
  onPatch: (index: number, patch: Partial<ImplantationForm>) => void
  onRemove: (index: number) => void
}) {
  return (
    <div className="grid gap-3 rounded-xl border border-stone-200 bg-stone-50/60 p-3 2xl:grid-cols-[90px_minmax(150px,1.1fr)_100px_minmax(130px,1fr)_120px_minmax(120px,0.9fr)_auto] 2xl:items-end">
      <Field label="Repère">
        <TextInput value={row.ref} disabled={readOnly} onChange={value => onPatch(index, { ref: value })} placeholder="CAM-01" />
      </Field>
      <Field label="Emplacement">
        <TextInput value={row.location} disabled={readOnly} onChange={value => onPatch(index, { location: value })} placeholder="Hall, couloir…" />
      </Field>
      <Field label="Niveau">
        <TextInput value={row.level} disabled={readOnly} onChange={value => onPatch(index, { level: value })} placeholder="RDC, étage 2…" />
      </Field>
      <Field label="Modèle">
        <TextInput value={row.model} disabled={readOnly} onChange={value => onPatch(index, { model: value })} placeholder="Modèle installé" />
      </Field>
      <Field label="Adresse IP">
        <TextInput value={row.ip} disabled={readOnly} onChange={value => onPatch(index, { ip: value })} placeholder="192.168…" />
      </Field>
      <Field label="N° de série">
        <TextInput value={row.serialNumber} disabled={readOnly} onChange={value => onPatch(index, { serialNumber: value })} placeholder="À relever" />
      </Field>
      <RemoveRowButton onClick={() => onRemove(index)} disabled={readOnly} label={`Supprimer la ligne d’implantation ${index + 1}`} />
    </div>
  )
}

function CablingRow({
  row,
  index,
  readOnly,
  onPatch,
  onRemove,
}: {
  row: CablingForm
  index: number
  readOnly: boolean
  onPatch: (index: number, patch: Partial<CablingForm>) => void
  onRemove: (index: number) => void
}) {
  return (
    <div className="grid gap-3 rounded-xl border border-stone-200 bg-stone-50/60 p-3 lg:grid-cols-[110px_130px_130px_minmax(160px,1fr)_auto] lg:items-end">
      <Field label="Repère câble">
        <TextInput value={row.cableRef} disabled={readOnly} onChange={value => onPatch(index, { cableRef: value })} placeholder="C-01" />
      </Field>
      <Field label="Port switch">
        <TextInput value={row.switchPort} disabled={readOnly} onChange={value => onPatch(index, { switchPort: value })} placeholder="SW1-P04" />
      </Field>
      <Field label="Canal / entrée">
        <TextInput value={row.channel} disabled={readOnly} onChange={value => onPatch(index, { channel: value })} placeholder="Canal 1" />
      </Field>
      <Field label="Équipement desservi">
        <TextInput value={row.equipment} disabled={readOnly} onChange={value => onPatch(index, { equipment: value })} placeholder="Caméra hall, platine…" />
      </Field>
      <RemoveRowButton onClick={() => onRemove(index)} disabled={readOnly} label={`Supprimer la ligne de câblage ${index + 1}`} />
    </div>
  )
}

function KeyValueEditor({
  rows,
  readOnly,
  addLabel,
  emptyLabel,
  onAdd,
  onPatch,
  onRemove,
}: {
  rows: KeyValueForm[]
  readOnly: boolean
  addLabel: string
  emptyLabel: string
  onAdd: () => void
  onPatch: (index: number, patch: Partial<KeyValueForm>) => void
  onRemove: (index: number) => void
}) {
  return (
    <div className="space-y-3">
      {rows.length === 0 && <p className="text-sm text-stone-500">{emptyLabel}</p>}
      {rows.map((row, index) => (
        <div key={row.key} className="grid gap-3 rounded-xl border border-stone-200 bg-stone-50/60 p-3 md:grid-cols-[minmax(170px,0.8fr)_minmax(220px,1.2fr)_auto] md:items-end">
          <Field label="Paramètre">
            <TextInput value={row.param} disabled={readOnly} onChange={value => onPatch(index, { param: value })} placeholder="Nom du paramètre" />
          </Field>
          <Field label="Valeur">
            <TextInput value={row.value} disabled={readOnly} onChange={value => onPatch(index, { value })} placeholder="Valeur ou observation" />
          </Field>
          <RemoveRowButton onClick={() => onRemove(index)} disabled={readOnly} label={`Supprimer la ligne ${index + 1}`} />
        </div>
      ))}
      {!readOnly && (
        <button
          type="button"
          onClick={onAdd}
          className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50"
        >
          <Plus className="h-4 w-4" />
          {addLabel}
        </button>
      )}
    </div>
  )
}

function AccessRow({
  row,
  index,
  readOnly,
  systemLabelsId,
  onPatch,
  onRemove,
}: {
  row: AccessForm
  index: number
  readOnly: boolean
  systemLabelsId: string
  onPatch: (index: number, patch: Partial<AccessForm>) => void
  onRemove: (index: number) => void
}) {
  return (
    <article className="rounded-2xl border border-red-100 bg-red-50/30 p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-red-100 text-sm font-bold text-red-700">{index + 1}</span>
        <RemoveRowButton onClick={() => onRemove(index)} disabled={readOnly} label={`Supprimer l’accès ${index + 1}`} />
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Field label="Système">
          <TextInput value={row.system} disabled={readOnly} list={systemLabelsId} onChange={value => onPatch(index, { system: value })} placeholder="Vidéosurveillance…" />
        </Field>
        <Field label="Équipement / accès">
          <TextInput value={row.equipment} disabled={readOnly} onChange={value => onPatch(index, { equipment: value })} placeholder="NVR administration, centrale…" />
        </Field>
        <Field label="Type d’accès">
          <TextInput value={row.accessType} disabled={readOnly} onChange={value => onPatch(index, { accessType: value })} placeholder="local, web, application…" />
        </Field>
        <Field label="Identifiant">
          <TextInput value={row.username} disabled={readOnly} onChange={value => onPatch(index, { username: value })} placeholder="Identifiant" />
        </Field>
        <Field label="Mot de passe">
          <TextInput value={row.password} disabled={readOnly} onChange={value => onPatch(index, { password: value })} placeholder="Mot de passe" />
        </Field>
        <Field label="Notes">
          <TextInput value={row.notes} disabled={readOnly} onChange={value => onPatch(index, { notes: value })} placeholder="Compte à créer, restriction…" />
        </Field>
      </div>
    </article>
  )
}

function DossierEditor() {
  const params = useParams<{ id: string }>()
  const id = Array.isArray(params.id) ? params.id[0] : params.id
  const isNew = id === 'new'
  const router = useRouter()
  const searchParams = useSearchParams()
  const toast = useToastContext()
  const projectParam = searchParams.get('projectId') || ''
  const clientParam = searchParams.get('clientCompanyId') || ''
  const acceptanceParam = searchParams.get('acceptanceReportId') || ''

  const [form, setForm] = useState<DossierForm | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [uploadingAttachment, setUploadingAttachment] = useState(false)
  const [savedSnapshot, setSavedSnapshot] = useState('')
  const [clientOptions, setClientOptions] = useState<Array<{ _id: string; label: string }>>([])

  useEffect(() => {
    let cancelled = false
    fetch('/api/admin/clients?limit=100', { credentials: 'include' })
      .then(async res => {
        if (!res.ok) return
        const data = await readJsonResponse<{ clients?: Array<{ _id?: unknown; company?: string; name?: string }> }>(res)
        if (cancelled) return
        setClientOptions((data.clients || []).map(client => ({ _id: String(client._id || ''), label: String(client.company || client.name || client._id || '') })).filter(client => /^[a-fA-F0-9]{24}$/.test(client._id)))
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    let cancelled = false

    const load = async () => {
      setLoading(true)
      setLoadError('')
      try {
        if (isNew) {
          const next = emptyDossier()
          next.projectId = projectParam
          next.clientCompanyId = clientParam
          next.acceptanceReportId = acceptanceParam

          if (projectParam) {
            const project = await projectPrefill(projectParam)
            if (project) {
              next.clientCompanyId = project.clientCompanyId || next.clientCompanyId
              next.clientUserId = project.clientUserId || next.clientUserId
              if (project.title.trim()) next.title = project.title
              next.client = mergeTextSection(next.client, project.client)
              next.site = mergeTextSection(next.site, project.site)
              if (project.systems.length > 0) next.systems = project.systems
            }
          }

          const companyId = next.clientCompanyId || clientParam
          if (companyId) {
            const company = await clientPrefill(companyId)
            if (company) {
              next.clientCompanyId = companyId
              next.client = mergeTextSection(next.client, company.client)
            }
          }

          if (!cancelled) {
            setForm(next)
            setSavedSnapshot(JSON.stringify(serializeDossier(next, false)))
          }
        } else {
          const res = await fetch(`/api/admin/execution-dossiers?id=${encodeURIComponent(id)}`, { credentials: 'include' })
          const data = await readJsonResponse<{ dossier?: unknown }>(res)
          if (!res.ok) throw new Error(apiErrorMessage(res, data, 'Dossier d’exécution introuvable'))
          if (!cancelled) {
            const loaded = normalizeDossier(data.dossier)
            setForm(loaded)
            setSavedSnapshot(JSON.stringify(serializeDossier(loaded, false)))
          }
        }
      } catch (error) {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : 'Erreur de chargement')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    return () => { cancelled = true }
  }, [id, isNew, projectParam, clientParam, acceptanceParam])

  const summary = useMemo(() => {
    const systems = form?.systems || []
    return {
      systems: systems.length,
      equipment: systems.reduce((total, system) => total + system.items.filter(item => item.designation.trim()).length, 0),
      implantation: (form?.implantation || []).filter(row => row.ref.trim()).length,
      access: (form?.access || []).filter(row => row.equipment.trim()).length,
    }
  }, [form])

  const readOnly = Boolean(form && form.status !== 'draft')

  const patchForm = (patch: Partial<DossierForm>) => {
    setForm(prev => prev ? { ...prev, ...patch } : prev)
  }

  const patchClient = (patch: Partial<DossierForm['client']>) => {
    setForm(prev => prev ? { ...prev, client: { ...prev.client, ...patch } } : prev)
  }

  const patchSite = (patch: Partial<DossierForm['site']>) => {
    setForm(prev => prev ? { ...prev, site: { ...prev.site, ...patch } } : prev)
  }

  const selectClientCompany = async (companyId: string) => {
    if (!form) return
    patchForm({ clientCompanyId: companyId })
    if (!companyId) return
    const company = await clientPrefill(companyId)
    if (company) {
      setForm(prev => prev ? {
        ...prev,
        clientCompanyId: companyId,
        client: mergeTextSection(prev.client, company.client),
      } : prev)
    }
  }

  const patchSystem = (index: number, patch: Partial<SystemForm>) => {
    setForm(prev => prev ? {
      ...prev,
      systems: prev.systems.map((item, i) => i === index ? { ...item, ...patch } : item),
    } : prev)
  }

  const removeSystem = (index: number) => {
    setForm(prev => prev ? { ...prev, systems: prev.systems.filter((_, i) => i !== index) } : prev)
  }

  const patchEquipment = (systemIndex: number, itemIndex: number, patch: Partial<EquipmentForm>) => {
    setForm(prev => prev ? {
      ...prev,
      systems: prev.systems.map((system, i) => i === systemIndex ? {
        ...system,
        items: system.items.map((item, j) => j === itemIndex ? { ...item, ...patch } : item),
      } : system),
    } : prev)
  }

  const removeEquipment = (systemIndex: number, itemIndex: number) => {
    setForm(prev => prev ? {
      ...prev,
      systems: prev.systems.map((system, i) => i === systemIndex ? {
        ...system,
        items: system.items.filter((_, j) => j !== itemIndex),
      } : system),
    } : prev)
  }

  const patchImplantation = (index: number, patch: Partial<ImplantationForm>) => {
    setForm(prev => prev ? { ...prev, implantation: prev.implantation.map((row, i) => i === index ? { ...row, ...patch } : row) } : prev)
  }

  const removeImplantation = (index: number) => {
    setForm(prev => prev ? { ...prev, implantation: prev.implantation.filter((_, i) => i !== index) } : prev)
  }

  const patchCabling = (index: number, patch: Partial<CablingForm>) => {
    setForm(prev => prev ? { ...prev, cabling: prev.cabling.map((row, i) => i === index ? { ...row, ...patch } : row) } : prev)
  }

  const removeCabling = (index: number) => {
    setForm(prev => prev ? { ...prev, cabling: prev.cabling.filter((_, i) => i !== index) } : prev)
  }

  const patchNetwork = (index: number, patch: Partial<KeyValueForm>) => {
    setForm(prev => prev ? { ...prev, network: prev.network.map((row, i) => i === index ? { ...row, ...patch } : row) } : prev)
  }

  const removeNetwork = (index: number) => {
    setForm(prev => prev ? { ...prev, network: prev.network.filter((_, i) => i !== index) } : prev)
  }

  const patchRecorderConfig = (index: number, patch: Partial<KeyValueForm>) => {
    setForm(prev => prev ? { ...prev, recorderConfig: prev.recorderConfig.map((row, i) => i === index ? { ...row, ...patch } : row) } : prev)
  }

  const removeRecorderConfig = (index: number) => {
    setForm(prev => prev ? { ...prev, recorderConfig: prev.recorderConfig.filter((_, i) => i !== index) } : prev)
  }

  const patchAccess = (index: number, patch: Partial<AccessForm>) => {
    setForm(prev => prev ? { ...prev, access: prev.access.map((row, i) => i === index ? { ...row, ...patch } : row) } : prev)
  }

  const removeAccess = (index: number) => {
    setForm(prev => prev ? { ...prev, access: prev.access.filter((_, i) => i !== index) } : prev)
  }

  const saveDossier = async (source: DossierForm, successMessage = 'Dossier d’exécution enregistré'): Promise<boolean> => {
    if (!source.client.name.trim()) {
      toast.error('Le nom du client est requis')
      return false
    }

    setSaving(true)
    try {
      const res = await fetch('/api/admin/execution-dossiers', {
        method: source._id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(serializeDossier(source)),
      })
      const data = await readJsonResponse<{ dossier?: unknown }>(res)
      if (!res.ok) {
        const message = apiErrorMessage(res, data, 'Erreur lors de la sauvegarde du DOE')
        throw new Error(res.status === 409 ? `Conflit : ${message}` : message)
      }
      const saved = normalizeDossier(data.dossier)
      setForm(saved)
      setSavedSnapshot(JSON.stringify(serializeDossier(saved, false)))
      toast.success(successMessage)
      if (!source._id && saved._id) {
        router.replace(`/admin/doe/${saved._id}`)
      }
      return true
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erreur lors de la sauvegarde du DOE')
      return false
    } finally {
      setSaving(false)
    }
  }

  const transitionTo = async (status: DossierStatus, successMessage: string) => {
    if (!form) return
    if (!form._id) {
      toast.warning('Enregistrez d’abord le brouillon du dossier')
      return
    }
    await saveDossier({ ...form, status }, successMessage)
  }

  const markDelivered = async () => {
    if (!form) return
    if (!window.confirm('Confirmer la remise du dossier au client contre accusé écrit de réception ? Le contenu deviendra ensuite en lecture seule.')) return
    await transitionTo('delivered', 'Dossier marqué comme remis')
  }

  const archiveDossier = async () => {
    if (!form || !window.confirm('Archiver ce dossier d’exécution ? Il restera consultable mais en lecture seule.')) return
    await transitionTo('archived', 'Dossier archivé')
  }

  const deleteDossier = async () => {
    if (!form?._id || form.status !== 'draft') return
    if (!window.confirm('Supprimer définitivement ce brouillon de dossier d’exécution ?')) return
    setDeleting(true)
    try {
      const res = await fetch(`/api/admin/execution-dossiers?id=${encodeURIComponent(form._id)}`, {
        method: 'DELETE',
        credentials: 'include',
      })
      const data = await readJsonResponse(res)
      if (!res.ok) throw new Error(apiErrorMessage(res, data, 'Suppression impossible'))
      toast.success('Brouillon supprimé')
      router.push('/admin/doe')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Suppression impossible')
    } finally {
      setDeleting(false)
    }
  }

  const openPdf = () => {
    if (!form?._id) {
      toast.warning('Enregistrez d’abord le dossier')
      return
    }
    window.open(`/api/admin/execution-dossiers/pdf?id=${encodeURIComponent(form._id)}`, '_blank', 'noopener')
  }

  const uploadAttachments = async (files: File[]) => {
    setUploadingAttachment(true)
    try {
      for (const file of files) {
        const uploaded = await uploadFile(file, {
          endpoint: '/api/admin/documents/upload',
          fields: { category: 'doe_reference' },
        })
        const attachment: AttachmentForm = {
          name: uploaded.name,
          url: uploaded.url,
          type: uploaded.type || file.type || 'application/octet-stream',
          size: uploaded.size,
          uploadedAt: new Date().toISOString(),
          category: 'doe_reference',
        }
        setForm(prev => prev ? { ...prev, attachments: [...prev.attachments, attachment] } : prev)
      }
      toast.success(files.length > 1 ? `${files.length} pièces jointes seront liées au DOE à l'enregistrement` : 'La pièce jointe sera liée au DOE à l’enregistrement')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Échec de l’envoi du fichier')
    } finally {
      setUploadingAttachment(false)
    }
  }

  const removeAttachment = (url: string) => {
    setForm(prev => prev ? { ...prev, attachments: prev.attachments.filter(attachment => attachment.url !== url) } : prev)
  }

  if (loading) {
    return (
      <div>
        <Breadcrumb backHref="/admin/doe" backLabel="Retour aux DOE" />
        <div className="flex min-h-[320px] items-center justify-center px-4">
          <div className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-white px-5 py-4 text-stone-600 shadow-sm">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
            Chargement du dossier d’exécution…
          </div>
        </div>
      </div>
    )
  }

  if (!form) {
    return (
      <div>
        <Breadcrumb backHref="/admin/doe" backLabel="Retour aux DOE" />
        <div className="px-4 py-8 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-700">
            <h1 className="font-bold">Dossier introuvable</h1>
            <p className="mt-2 text-sm">{loadError || 'Le dossier demandé n’a pas pu être chargé.'}</p>
            <Link href="/admin/doe" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-red-800 hover:underline">
              <ArrowLeft className="h-4 w-4" />
              Retour à la liste
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const isDirty = savedSnapshot !== '' && savedSnapshot !== JSON.stringify(serializeDossier(form, false))
  const systemLabels = Array.from(new Set(form.systems.map(system => system.label.trim()).filter(Boolean)))
  const pdfLocked = !form._id

  return (
    <div>
      <Breadcrumb backHref="/admin/doe" backLabel="Retour aux DOE" />
      <div className="space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <header className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold text-stone-900">
                  {form.numero || 'Nouveau dossier d’exécution'}
                </h1>
                <Badge className={STATUS_CLASSES[form.status]}>{STATUS_LABELS[form.status]}</Badge>
                <Badge className="border-indigo-200 bg-indigo-50 text-indigo-700">version {form.version || '1.0'}</Badge>
                {isDirty && <Badge className="border-amber-200 bg-amber-50 text-amber-800">modifications non enregistrées</Badge>}
              </div>
              <p className="mt-2 max-w-3xl text-sm text-stone-600">
                Document technique remis au client contre accusé écrit de réception. Les accès sont confidentiels et le contenu devient figé après remise.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap xl:justify-end">
              <button
                type="button"
                onClick={openPdf}
                disabled={pdfLocked}
                title={pdfLocked ? 'Enregistrez d’abord le dossier' : undefined}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                Télécharger le PDF
              </button>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => void saveDossier(form)}
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  {form._id ? 'Sauvegarder' : 'Créer le brouillon'}
                </button>
              )}
            </div>
          </div>
        </header>

        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
          <aside className="order-1 space-y-6 xl:order-2">
            <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
              <h2 className="flex items-center gap-2 text-base font-bold text-stone-900">
                <FileArchive className="h-5 w-5 text-emerald-700" />
                Workflow de remise
              </h2>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-xl bg-stone-50 p-2">
                  <p className="font-bold text-stone-900">{summary.systems}</p>
                  <p className="text-stone-500">systèmes</p>
                </div>
                <div className="rounded-xl bg-indigo-50 p-2">
                  <p className="font-bold text-indigo-700">{summary.equipment}</p>
                  <p className="text-indigo-700">équipements</p>
                </div>
                <div className="rounded-xl bg-red-50 p-2">
                  <p className="font-bold text-red-700">{summary.access}</p>
                  <p className="text-red-700">accès</p>
                </div>
              </div>

              {!form._id && (
                <p className="mt-4 rounded-xl bg-blue-50 px-3 py-2 text-sm text-blue-700">
                  Créez le brouillon pour activer la remise et le PDF définitif.
                </p>
              )}

              <div className="mt-4">
                <Field label="Note de remise / accusé">
                  <TextArea
                    value={form.deliveryNote}
                    disabled={readOnly}
                    onChange={value => patchForm({ deliveryNote: value })}
                    placeholder="Date et modalités de remise, nom du signataire de l’accusé, référence du scan…"
                    rows={3}
                  />
                </Field>
                {form.deliveredAt && (
                  <p className="mt-2 text-xs text-stone-500">Remise enregistrée le {displayDate(form.deliveredAt)}.</p>
                )}
              </div>

              <div className="mt-4 space-y-3">
                {form.status === 'draft' && (
                  <button
                    type="button"
                    onClick={() => void markDelivered()}
                    disabled={saving || !form._id}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Marquer remis contre accusé
                  </button>
                )}

                {form.status === 'delivered' && (
                  <button
                    type="button"
                    onClick={() => void archiveDossier()}
                    disabled={saving || !form._id}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Archive className="h-4 w-4" />
                    Archiver
                  </button>
                )}

                {form.status === 'draft' && form._id && (
                  <button
                    type="button"
                    onClick={() => void deleteDossier()}
                    disabled={deleting || saving}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                    Supprimer le brouillon
                  </button>
                )}

                {form.status === 'delivered' && (
                  <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
                    Dossier remis : contenu figé. Créez une nouvelle version pour une mise à jour substantielle.
                  </p>
                )}
                {form.status === 'archived' && (
                  <p className="rounded-xl bg-zinc-100 px-3 py-2 text-sm text-zinc-600">
                    Dossier archivé : lecture seule.
                  </p>
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-red-200 bg-red-50/60 p-4 shadow-sm sm:p-5">
              <h2 className="flex items-center gap-2 text-base font-bold text-red-800">
                <ShieldAlert className="h-5 w-5" />
                Diffusion confidentielle
              </h2>
              <p className="mt-3 text-sm text-red-800">
                La section accès contient des identifiants et mots de passe. Le PDF ne doit être remis qu’aux personnes habilitées par le client, contre accusé écrit de réception.
              </p>
            </section>

            {form.projectId && (
              <Link
                href={`/admin/projects/${form.projectId}`}
                className="flex items-center justify-between rounded-2xl border border-stone-200 bg-white p-4 text-sm font-semibold text-stone-700 shadow-sm transition-colors hover:border-emerald-300 hover:text-emerald-700"
              >
                <span className="flex items-center gap-2">
                  <FolderKanban className="h-5 w-5" />
                  Ouvrir le projet lié
                </span>
                <ArrowLeft className="h-4 w-4 rotate-180" />
              </Link>
            )}
          </aside>

          <main className="order-2 min-w-0 space-y-6 xl:order-1">
            <Section title="Informations générales" icon={<FileText className="h-5 w-5" />}>
              <div className="grid gap-4 lg:grid-cols-3">
                <Field label="Titre" className="lg:col-span-2">
                  <TextInput value={form.title} disabled={readOnly} onChange={value => patchForm({ title: value })} placeholder="Dossier d’exécution — chantier…" />
                </Field>
                <Field label="Version">
                  <TextInput value={form.version} disabled={readOnly} onChange={value => patchForm({ version: value })} placeholder="1.0" />
                </Field>
              </div>

              {form.acceptanceReportId && (
                <p className="mt-4 rounded-xl bg-blue-50 px-3 py-2 text-sm text-blue-700">
                  Dossier lié au PV de réception <span className="font-mono">{form.acceptanceReportId}</span>.
                </p>
              )}

              <div className="mt-6 grid gap-4 lg:grid-cols-2">
                <div className="rounded-2xl border border-stone-200 bg-stone-50/50 p-4">
                  <h3 className="flex items-center gap-2 font-semibold text-stone-900">
                    <Building2 className="h-4 w-4 text-emerald-700" />
                    Client
                  </h3>
                  <div className="mt-4 grid gap-4">
                    <Field label="Société cliente liée">
                      <select
                        value={form.clientCompanyId}
                        disabled={readOnly}
                        onChange={event => void selectClientCompany(event.target.value)}
                        className={INPUT_CLASS}
                      >
                        <option value="">Aucune société liée</option>
                        {clientOptions.map(client => (
                          <option key={client._id} value={client._id}>{client.label}</option>
                        ))}
                        {form.clientCompanyId && !clientOptions.some(client => client._id === form.clientCompanyId) && (
                          <option value={form.clientCompanyId}>Société actuellement liée</option>
                        )}
                      </select>
                    </Field>
                    <Field label="Nom">
                      <TextInput value={form.client.name} disabled={readOnly} onChange={value => patchClient({ name: value })} placeholder="Nom du client" />
                    </Field>
                    <Field label="Adresse">
                      <TextInput value={form.client.address} disabled={readOnly} onChange={value => patchClient({ address: value })} placeholder="Adresse du client" />
                    </Field>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Téléphone">
                        <TextInput value={form.client.phone} disabled={readOnly} onChange={value => patchClient({ phone: value })} placeholder="+221…" />
                      </Field>
                      <Field label="Email">
                        <TextInput type="email" value={form.client.email} disabled={readOnly} onChange={value => patchClient({ email: value })} placeholder="contact@…" />
                      </Field>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-stone-200 bg-stone-50/50 p-4">
                  <h3 className="flex items-center gap-2 font-semibold text-stone-900">
                    <MapPin className="h-4 w-4 text-emerald-700" />
                    Site d’exécution
                  </h3>
                  <div className="mt-4 grid gap-4">
                    <Field label="Nom du site">
                      <TextInput value={form.site.name} disabled={readOnly} onChange={value => patchSite({ name: value })} placeholder="Siège, immeuble, résidence…" />
                    </Field>
                    <Field label="Adresse du site">
                      <TextArea value={form.site.address} disabled={readOnly} onChange={value => patchSite({ address: value })} placeholder="Adresse exacte du chantier" rows={3} />
                    </Field>
                  </div>
                </div>
              </div>

              <div className="mt-6">
                <Field label="Notes internes — jamais imprimées dans le PDF">
                  <TextArea value={form.notes} disabled={readOnly} onChange={value => patchForm({ notes: value })} placeholder="Points à vérifier, suites internes, remarques de chantier…" rows={3} />
                </Field>
              </div>
            </Section>

            <Section
              title="Inventaire des équipements par système"
              icon={<ServerCog className="h-5 w-5" />}
              action={!readOnly && (
                <button type="button" onClick={() => setForm(prev => prev ? { ...prev, systems: [...prev.systems, emptySystem()] } : prev)} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-600">
                  <Plus className="h-4 w-4" />
                  Ajouter un système
                </button>
              )}
            >
              <div className="space-y-4">
                {form.systems.length === 0 && (
                  <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50 p-5 text-sm text-stone-600">
                    Aucun système. Ajoutez un système puis ses équipements installés.
                  </div>
                )}
                {form.systems.map((system, index) => (
                  <SystemCard
                    key={system.key}
                    system={system}
                    index={index}
                    readOnly={readOnly}
                    onPatch={patchSystem}
                    onRemove={removeSystem}
                    onAddItem={systemIndex => setForm(prev => prev ? {
                      ...prev,
                      systems: prev.systems.map((item, i) => i === systemIndex ? { ...item, items: [...item.items, emptyEquipment()] } : item),
                    } : prev)}
                    onPatchItem={patchEquipment}
                    onRemoveItem={removeEquipment}
                  />
                ))}
              </div>
            </Section>

            <Section
              title="Implantation des points"
              icon={<MapPin className="h-5 w-5" />}
              action={!readOnly && (
                <button type="button" onClick={() => setForm(prev => prev ? { ...prev, implantation: [...prev.implantation, emptyImplantation()] } : prev)} className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">
                  <Plus className="h-4 w-4" />
                  Ajouter une ligne
                </button>
              )}
            >
              <div className="space-y-3">
                {form.implantation.length === 0 && <p className="text-sm text-stone-500">Aucune implantation renseignée.</p>}
                {form.implantation.map((row, index) => (
                  <ImplantationRow key={row.key} row={row} index={index} readOnly={readOnly} onPatch={patchImplantation} onRemove={removeImplantation} />
                ))}
              </div>
            </Section>

            <Section
              title="Nomenclature du câblage"
              icon={<Cable className="h-5 w-5" />}
              action={!readOnly && (
                <button type="button" onClick={() => setForm(prev => prev ? { ...prev, cabling: [...prev.cabling, emptyCabling()] } : prev)} className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">
                  <Plus className="h-4 w-4" />
                  Ajouter un câble
                </button>
              )}
            >
              <div className="space-y-3">
                {form.cabling.length === 0 && <p className="text-sm text-stone-500">Aucune nomenclature renseignée.</p>}
                {form.cabling.map((row, index) => (
                  <CablingRow key={row.key} row={row} index={index} readOnly={readOnly} onPatch={patchCabling} onRemove={removeCabling} />
                ))}
              </div>
            </Section>

            <div className="grid items-start gap-6 2xl:grid-cols-2">
              <Section title="Configuration réseau" icon={<Network className="h-5 w-5" />}>
                <KeyValueEditor
                  rows={form.network}
                  readOnly={readOnly}
                  addLabel="Ajouter un paramètre"
                  emptyLabel="Aucun paramètre réseau."
                  onAdd={() => setForm(prev => prev ? { ...prev, network: [...prev.network, emptyKeyValue('network')] } : prev)}
                  onPatch={patchNetwork}
                  onRemove={removeNetwork}
                />
              </Section>

              <Section title="Configuration enregistreur / centrale" icon={<ServerCog className="h-5 w-5" />}>
                <KeyValueEditor
                  rows={form.recorderConfig}
                  readOnly={readOnly}
                  addLabel="Ajouter un paramètre"
                  emptyLabel="Aucun paramètre de configuration."
                  onAdd={() => setForm(prev => prev ? { ...prev, recorderConfig: [...prev.recorderConfig, emptyKeyValue('recorder')] } : prev)}
                  onPatch={patchRecorderConfig}
                  onRemove={removeRecorderConfig}
                />
              </Section>
            </div>

            <Section
              title="Accès et mots de passe — confidentiel"
              icon={<KeyRound className="h-5 w-5" />}
              action={!readOnly && (
                <button type="button" onClick={() => setForm(prev => prev ? { ...prev, access: [...prev.access, emptyAccess()] } : prev)} className="inline-flex items-center gap-1.5 rounded-xl bg-red-700 px-3 py-2 text-sm font-semibold text-white hover:bg-red-600">
                  <Plus className="h-4 w-4" />
                  Ajouter un accès
                </button>
              )}
            >
              <datalist id="doe-system-labels">
                {systemLabels.map(label => <option key={label} value={label} />)}
              </datalist>
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                <span>Ne renseignez que les accès nécessaires à l’exploitation et à la maintenance. Cette section est imprimée dans le PDF remis contre accusé.</span>
              </div>
              <div className="space-y-4">
                {form.access.length === 0 && <p className="text-sm text-stone-500">Aucun accès renseigné.</p>}
                {form.access.map((row, index) => (
                  <AccessRow key={row.key} row={row} index={index} readOnly={readOnly} systemLabelsId="doe-system-labels" onPatch={patchAccess} onRemove={removeAccess} />
                ))}
              </div>
            </Section>

            <Section title="Exploitation quotidienne" icon={<Wrench className="h-5 w-5" />}>
              <Field label="Consignes d’exploitation — trame générique pré-remplie, à adapter">
                <TextArea value={form.operationsGuide} disabled={readOnly} onChange={value => patchForm({ operationsGuide: value })} rows={10} />
              </Field>
            </Section>

            <Section title="Maintenance" icon={<Wrench className="h-5 w-5" />}>
              <Field label="Préconisations de maintenance — trame générique pré-remplie, à adapter">
                <TextArea value={form.maintenanceGuide} disabled={readOnly} onChange={value => patchForm({ maintenanceGuide: value })} rows={9} />
              </Field>
            </Section>

            <Section title="Documents de référence" icon={<FileText className="h-5 w-5" />}>
              <div className="space-y-3">
                <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Les fichiers téléversés restent accessibles par leur URL technique : ne joignez pas de sauvegarde contenant des secrets. Les identifiants doivent rester dans la section confidentielle du DOE.
                </p>
                {form.attachments.map(attachment => (
                  <div key={attachment.url} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2">
                    <a href={attachment.url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate text-sm font-medium text-blue-700 hover:underline">
                      {attachment.name}
                      <span className="ml-2 text-xs font-normal text-stone-500">document de référence · {(attachment.size / 1024).toFixed(1)} Ko</span>
                    </a>
                    {!readOnly && (
                      <button type="button" onClick={() => removeAttachment(attachment.url)} className="rounded-lg p-1.5 text-stone-500 hover:bg-white hover:text-red-600" aria-label={`Retirer ${attachment.name}`}>
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
                {!readOnly ? (
                  <FileDropZone
                    compact
                    multiple
                    accept={DOCUMENT_ACCEPT}
                    maxSizeMb={20}
                    busy={uploadingAttachment}
                    onFiles={uploadAttachments}
                    onError={message => toast.error(message)}
                    label="Joindre une fiche technique ou un document de référence"
                  />
                ) : form.attachments.length === 0 ? (
                  <p className="text-sm text-stone-500">Aucun document de référence.</p>
                ) : null}
              </div>
            </Section>
          </main>
        </div>
      </div>
    </div>
  )
}

export default function AdminDossierEditPage() {
  return (
    <Suspense fallback={
      <div className="flex min-h-[320px] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
      </div>
    }>
      <DossierEditor />
    </Suspense>
  )
}
