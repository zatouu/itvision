'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  FileText,
  FolderKanban,
  Loader2,
  MapPin,
  Plus,
  Save,
  Send,
  Stamp,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import Breadcrumb from '@/components/Breadcrumb'
import FileDropZone from '@/components/ui/FileDropZone'
import { useToastContext } from '@/components/ToastProvider'
import { apiErrorMessage, readJsonResponse } from '@/lib/http/read-json'
import { DOCUMENT_ACCEPT, uploadFile } from '@/lib/http/upload-file'
import type {
  AcceptanceDecision,
  AcceptanceDirection,
  AcceptanceStatus,
  ReservePerimeter,
  ReservePosition,
  ReserveStatus,
} from '@/lib/models/AcceptanceReport'

type AttendeeForm = {
  key: string
  name: string
  organization: string
  role: string
}

type SystemForm = {
  key: string
  label: string
  inventory: string
}

type ReserveForm = {
  key: string
  id?: string
  system: string
  description: string
  perimeter: ReservePerimeter
  position: ReservePosition
  positionNote: string
  commitment: string
  dueDate: string
  status: ReserveStatus
  interventionId?: string
  liftedAt?: string
  liftNote: string
}

type AttachmentForm = {
  name: string
  url: string
  type: string
  size: number
  uploadedAt?: string
  category?: string
  clientVisible: boolean
}

type ReportForm = {
  _id?: string
  numero: string
  direction: AcceptanceDirection
  title: string
  projectId: string
  quoteId: string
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
  meetingDate: string
  attendees: AttendeeForm[]
  systems: SystemForm[]
  decision: AcceptanceDecision
  reserves: ReserveForm[]
  status: AcceptanceStatus
  responseSentAt?: string
  liftVisitDate: string
  definitiveAt?: string
  publishedToClient: boolean
  publishedAt?: string
  notes: string
  attachments: AttachmentForm[]
  updatedAt?: string
}

const INPUT_CLASS = 'w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:cursor-not-allowed disabled:bg-stone-100 disabled:text-stone-500'
const TEXTAREA_CLASS = `${INPUT_CLASS} min-h-[92px] resize-y`

const STATUS_LABELS: Record<AcceptanceStatus, string> = {
  draft: 'Brouillon',
  responded: 'Réponse envoyée',
  lifting: 'Levée en cours',
  definitive: 'Définitif',
  archived: 'Archivé',
}

const STATUS_CLASSES: Record<AcceptanceStatus, string> = {
  draft: 'border-stone-200 bg-stone-100 text-stone-700',
  responded: 'border-blue-200 bg-blue-50 text-blue-700',
  lifting: 'border-amber-200 bg-amber-50 text-amber-800',
  definitive: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  archived: 'border-zinc-200 bg-zinc-100 text-zinc-500',
}

const DIRECTION_LABELS: Record<AcceptanceDirection, string> = {
  received: 'Reçu du client',
  issued: 'Émis par IT Vision',
}

const DECISION_LABELS: Record<AcceptanceDecision, string> = {
  provisional: 'Réception provisoire',
  definitive: 'Réception définitive',
  refused: 'Réception refusée',
}

const PERIMETER_LABELS: Record<ReservePerimeter, string> = {
  in_scope: 'Dans le périmètre',
  out_of_scope: 'Hors périmètre',
  to_verify: 'À vérifier',
}

const POSITION_LABELS: Record<ReservePosition, string> = {
  pending: 'En attente',
  accepted: 'Acceptée',
  contested: 'Contestée',
}

const RESERVE_STATUS_LABELS: Record<ReserveStatus, string> = {
  open: 'Ouverte',
  in_progress: 'En cours',
  lifted: 'Levée',
  dropped: 'Abandonnée',
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function numberValue(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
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

function todayInput(): string {
  return new Date().toISOString().slice(0, 10)
}

function inputDate(value: unknown): string {
  const raw = text(value)
  if (!raw) return ''
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10)
  const date = new Date(raw)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10)
}

function displayDate(value?: string): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('fr-FR')
}

function emptyAttendee(): AttendeeForm {
  return { key: newKey('attendee'), name: '', organization: '', role: '' }
}

function emptySystem(): SystemForm {
  return { key: newKey('system'), label: '', inventory: '' }
}

function emptyReserve(): ReserveForm {
  return {
    key: newKey('reserve'),
    system: '',
    description: '',
    perimeter: 'to_verify',
    position: 'pending',
    positionNote: '',
    commitment: '',
    dueDate: '',
    status: 'open',
    liftNote: '',
  }
}

function isReserveMeaningful(reserve: ReserveForm): boolean {
  return Boolean(reserve.system.trim() || reserve.description.trim() || reserve.positionNote.trim() || reserve.commitment.trim())
}

function mergeTextSection<T extends Record<string, string>>(base: T, patch: T): T {
  const merged = { ...base }
  for (const key of Object.keys(patch) as Array<keyof T>) {
    if (patch[key].trim()) merged[key] = patch[key]
  }
  return merged
}

function emptyReport(direction: AcceptanceDirection): ReportForm {
  return {
    numero: '',
    direction,
    title: '',
    projectId: '',
    quoteId: '',
    clientUserId: '',
    clientCompanyId: '',
    client: { name: '', address: '', phone: '', email: '' },
    site: { name: '', address: '' },
    meetingDate: todayInput(),
    attendees: [emptyAttendee()],
    systems: [emptySystem()],
    decision: 'provisional',
    reserves: [emptyReserve()],
    status: 'draft',
    liftVisitDate: '',
    publishedToClient: false,
    notes: '',
    attachments: [],
  }
}

function enumValue<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? value as T : fallback
}

function normalizeReport(raw: unknown): ReportForm {
  const r = isRecord(raw) ? raw : {}
  const client = isRecord(r.client) ? r.client : {}
  const site = isRecord(r.site) ? r.site : {}
  return {
    _id: objectId(r._id) || undefined,
    numero: text(r.numero),
    direction: enumValue(r.direction, ['received', 'issued'] as const, 'received'),
    title: text(r.title),
    projectId: objectId(r.projectId),
    quoteId: objectId(r.quoteId),
    clientUserId: objectId(r.clientUserId),
    clientCompanyId: objectId(r.clientCompanyId),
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
    meetingDate: inputDate(r.meetingDate) || todayInput(),
    attendees: Array.isArray(r.attendees) && r.attendees.length
      ? r.attendees.map((row) => {
          const a = isRecord(row) ? row : {}
          return {
            key: objectId(a._id) || newKey('attendee'),
            name: text(a.name),
            organization: text(a.organization),
            role: text(a.role),
          }
        })
      : [],
    systems: Array.isArray(r.systems) && r.systems.length
      ? r.systems.map((row) => {
          const s = isRecord(row) ? row : {}
          return {
            key: objectId(s._id) || newKey('system'),
            label: text(s.label),
            inventory: text(s.inventory),
          }
        })
      : [],
    decision: enumValue(r.decision, ['provisional', 'definitive', 'refused'] as const, 'provisional'),
    reserves: Array.isArray(r.reserves)
      ? r.reserves.map((row) => {
          const reserve = isRecord(row) ? row : {}
          const id = objectId(reserve._id)
          return {
            key: id || newKey('reserve'),
            id: id || undefined,
            system: text(reserve.system),
            description: text(reserve.description),
            perimeter: enumValue(reserve.perimeter, ['in_scope', 'out_of_scope', 'to_verify'] as const, 'to_verify'),
            position: enumValue(reserve.position, ['pending', 'accepted', 'contested'] as const, 'pending'),
            positionNote: text(reserve.positionNote),
            commitment: text(reserve.commitment),
            dueDate: inputDate(reserve.dueDate),
            status: enumValue(reserve.status, ['open', 'in_progress', 'lifted', 'dropped'] as const, 'open'),
            interventionId: objectId(reserve.interventionId) || undefined,
            liftedAt: text(reserve.liftedAt) || undefined,
            liftNote: text(reserve.liftNote),
          }
        })
      : [],
    status: enumValue(r.status, ['draft', 'responded', 'lifting', 'definitive', 'archived'] as const, 'draft'),
    responseSentAt: text(r.responseSentAt) || undefined,
    liftVisitDate: inputDate(r.liftVisitDate),
    definitiveAt: text(r.definitiveAt) || undefined,
    publishedToClient: Boolean(r.publishedToClient),
    publishedAt: text(r.publishedAt) || undefined,
    notes: text(r.notes),
    updatedAt: text(r.updatedAt) || undefined,
    attachments: Array.isArray(r.attachments)
      ? r.attachments.map((row) => {
          const a = isRecord(row) ? row : {}
          return {
            name: text(a.name),
            url: text(a.url),
            type: text(a.type),
            size: numberValue(a.size),
            uploadedAt: text(a.uploadedAt) || undefined,
            category: text(a.category) || undefined,
            clientVisible: Boolean(a.clientVisible),
          }
        }).filter(a => a.name && a.url)
      : [],
  }
}

function serializeReport(form: ReportForm, includeUpdatedAt = true) {
  const trim = (value: string) => value.trim()
  return {
    ...(form._id ? { _id: form._id } : {}),
    ...(includeUpdatedAt && form.updatedAt ? { updatedAt: form.updatedAt } : {}),
    numero: form.numero || undefined,
    direction: form.direction,
    title: trim(form.title),
    projectId: form.projectId || undefined,
    quoteId: form.quoteId || undefined,
    clientUserId: form.clientUserId || undefined,
    clientCompanyId: form.clientCompanyId || undefined,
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
    meetingDate: form.meetingDate,
    attendees: form.attendees.map(a => ({
      name: trim(a.name),
      organization: trim(a.organization),
      role: trim(a.role),
    })).filter(a => a.name || a.organization || a.role),
    systems: form.systems.map(s => ({
      label: trim(s.label),
      inventory: trim(s.inventory),
    })).filter(s => s.label || s.inventory),
    decision: form.decision,
    reserves: form.reserves.map(r => ({
      ...(r.id ? { _id: r.id } : {}),
      system: trim(r.system),
      description: trim(r.description),
      perimeter: r.perimeter,
      position: r.position,
      positionNote: trim(r.positionNote),
      commitment: trim(r.commitment),
      dueDate: r.dueDate || undefined,
      status: r.status,
      interventionId: r.interventionId || undefined,
      liftedAt: r.liftedAt || undefined,
      liftNote: trim(r.liftNote),
    })).filter(r => r.system || r.description || r.positionNote || r.commitment),
    status: form.status,
    liftVisitDate: form.liftVisitDate || undefined,
    publishedToClient: form.publishedToClient,
    notes: form.notes,
    attachments: form.attachments.map(a => ({ ...a, clientVisible: Boolean(a.clientVisible) })),
  }
}

async function projectPrefill(projectId: string) {
  const id = projectId
  if (!/^[a-fA-F0-9]{24}$/.test(id)) return null
  try {
    const res = await fetch(`/api/projects?id=${encodeURIComponent(id)}&limit=1`, { credentials: 'include' })
    if (!res.ok) return null
    const data = await readJsonResponse<{ projects?: unknown[] }>(res)
    const project = Array.isArray(data.projects) && isRecord(data.projects[0]) ? data.projects[0] : null
    if (!project) return null
    const company = isRecord(project.clientCompanyId) ? project.clientCompanyId : {}
    const account = isRecord(project.clientId) ? project.clientId : {}
    const snapshot = isRecord(project.clientSnapshot) ? project.clientSnapshot : {}
    const site = isRecord(project.site) ? project.site : {}
    return {
      projectId: id,
      clientCompanyId: objectId(project.clientCompanyId),
      clientUserId: objectId(project.clientId),
      title: `Réception — ${firstText(project.name)}`,
      client: {
        name: firstText(company.company, company.name, snapshot.company, snapshot.contact, account.name),
        address: firstText(company.address),
        phone: firstText(company.phone, snapshot.phone, account.phone),
        email: firstText(company.email, snapshot.email, account.email),
      },
      site: {
        name: firstText(site.name, project.name),
        address: firstText(site.address, project.address),
      },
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

function AttendeeRow({
  attendee,
  index,
  readOnly,
  onPatch,
  onRemove,
}: {
  attendee: AttendeeForm
  index: number
  readOnly: boolean
  onPatch: (index: number, patch: Partial<AttendeeForm>) => void
  onRemove: (index: number) => void
}) {
  return (
    <div className="grid gap-3 rounded-xl border border-stone-200 bg-stone-50/60 p-3 md:grid-cols-[1fr_1fr_180px_auto] md:items-end">
      <Field label="Nom">
        <TextInput value={attendee.name} disabled={readOnly} onChange={value => onPatch(index, { name: value })} placeholder="Nom et prénom" />
      </Field>
      <Field label="Organisation">
        <TextInput value={attendee.organization} disabled={readOnly} onChange={value => onPatch(index, { organization: value })} placeholder="IT Vision, client…" />
      </Field>
      <Field label="Rôle">
        <TextInput value={attendee.role} disabled={readOnly} onChange={value => onPatch(index, { role: value })} placeholder="Chef de projet…" />
      </Field>
      <button
        type="button"
        onClick={() => onRemove(index)}
        disabled={readOnly}
        className="inline-flex h-10 items-center justify-center rounded-xl border border-stone-300 px-3 text-stone-500 transition-colors hover:bg-white hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
        aria-label={`Supprimer le participant ${index + 1}`}
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  )
}

function SystemRow({
  system,
  index,
  readOnly,
  onPatch,
  onRemove,
}: {
  system: SystemForm
  index: number
  readOnly: boolean
  onPatch: (index: number, patch: Partial<SystemForm>) => void
  onRemove: (index: number) => void
}) {
  return (
    <div className="grid gap-3 rounded-xl border border-stone-200 bg-stone-50/60 p-3 lg:grid-cols-[240px_minmax(0,1fr)_auto] lg:items-end">
      <Field label="Système">
        <TextInput value={system.label} disabled={readOnly} onChange={value => onPatch(index, { label: value })} placeholder="Vidéosurveillance…" />
      </Field>
      <Field label="Inventaire constaté">
        <TextInput value={system.inventory} disabled={readOnly} onChange={value => onPatch(index, { inventory: value })} placeholder="12 caméras, 1 NVR 16 voies…" />
      </Field>
      <button
        type="button"
        onClick={() => onRemove(index)}
        disabled={readOnly}
        className="inline-flex h-10 items-center justify-center rounded-xl border border-stone-300 px-3 text-stone-500 transition-colors hover:bg-white hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
        aria-label={`Supprimer le système ${index + 1}`}
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  )
}

function ReserveCard({
  reserve,
  index,
  readOnly,
  datalistId,
  onPatch,
  onRemove,
  onLift,
}: {
  reserve: ReserveForm
  index: number
  readOnly: boolean
  datalistId: string
  onPatch: (index: number, patch: Partial<ReserveForm>) => void
  onRemove: (index: number) => void
  onLift: (index: number) => void
}) {
  const pdfPosition = `${POSITION_LABELS[reserve.position]}${reserve.positionNote ? ` — ${reserve.positionNote}` : ''}`
  return (
    <article className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-100 text-sm font-bold text-emerald-700">{index + 1}</span>
          <h3 className="font-semibold text-stone-900">Réserve {index + 1}</h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {reserve.status !== 'lifted' && reserve.status !== 'dropped' && !readOnly && (
            <button
              type="button"
              onClick={() => onLift(index)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-600"
            >
              <CheckCircle2 className="h-4 w-4" />
              Lever
            </button>
          )}
          <button
            type="button"
            onClick={() => onRemove(index)}
            disabled={readOnly}
            className="inline-flex items-center justify-center rounded-xl border border-stone-300 p-2 text-stone-500 transition-colors hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
            aria-label={`Supprimer la réserve ${index + 1}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Field label="Système">
          <TextInput value={reserve.system} disabled={readOnly} list={datalistId} onChange={value => onPatch(index, { system: value })} placeholder="Vidéosurveillance, contrôle d’accès…" />
        </Field>
        <Field label="Périmètre">
          <select
            value={reserve.perimeter}
            disabled={readOnly}
            onChange={event => onPatch(index, { perimeter: event.target.value as ReservePerimeter })}
            className={INPUT_CLASS}
          >
            <option value="in_scope">Dans le périmètre</option>
            <option value="out_of_scope">Hors périmètre</option>
            <option value="to_verify">À vérifier</option>
          </select>
        </Field>
      </div>

      <div className="mt-4">
        <Field label="Description de la réserve">
          <TextArea value={reserve.description} disabled={readOnly} onChange={value => onPatch(index, { description: value })} placeholder="Point exact constaté par le client ou lors de la réunion…" rows={3} />
        </Field>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Field label="Position d’IT Vision">
          <select
            value={reserve.position}
            disabled={readOnly}
            onChange={event => onPatch(index, { position: event.target.value as ReservePosition })}
            className={INPUT_CLASS}
          >
            <option value="pending">En attente</option>
            <option value="accepted">Acceptée</option>
            <option value="contested">Contestée</option>
          </select>
        </Field>
        <Field label="Avancement">
          <select
            value={reserve.status}
            disabled={readOnly}
            onChange={event => onPatch(index, { status: event.target.value as ReserveStatus })}
            className={INPUT_CLASS}
          >
            <option value="open">Ouverte</option>
            <option value="in_progress">En cours</option>
            <option value="lifted">Levée</option>
            <option value="dropped">Abandonnée</option>
          </select>
        </Field>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Field label="Justification / position note">
          <TextArea value={reserve.positionNote} disabled={readOnly} onChange={value => onPatch(index, { positionNote: value })} placeholder="Motif affiché dans le courrier de réponse…" rows={2} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
          <Field label="Engagement">
            <TextArea value={reserve.commitment} disabled={readOnly} onChange={value => onPatch(index, { commitment: value })} placeholder="Remplacement, réglage, visite technique…" rows={2} />
          </Field>
          <Field label="Échéance">
            <TextInput type="date" value={reserve.dueDate} disabled={readOnly} onChange={value => onPatch(index, { dueDate: value })} />
          </Field>
        </div>
      </div>

      <div className="mt-4">
        <Field label="Note de levée">
          <TextArea value={reserve.liftNote} disabled={readOnly} onChange={value => onPatch(index, { liftNote: value })} placeholder="Constat après contre-visite, reste éventuel à surveiller…" rows={2} />
        </Field>
      </div>

      <div className="mt-4 rounded-xl bg-stone-50 px-3 py-2 text-xs text-stone-600">
        <span className="font-semibold text-stone-700">Aperçu PDF :</span> {PERIMETER_LABELS[reserve.perimeter]} · {pdfPosition}
        {reserve.liftedAt && <span> · levée le {displayDate(reserve.liftedAt)}</span>}
      </div>
    </article>
  )
}

function ReceptionEditor() {
  const params = useParams<{ id: string }>()
  const id = Array.isArray(params.id) ? params.id[0] : params.id
  const isNew = id === 'new'
  const router = useRouter()
  const searchParams = useSearchParams()
  const toast = useToastContext()
  const projectParam = searchParams.get('projectId') || ''
  const clientParam = searchParams.get('clientCompanyId') || ''
  const directionParam = searchParams.get('direction') === 'issued' ? 'issued' : searchParams.get('direction') === 'received' ? 'received' : ''

  const [form, setForm] = useState<ReportForm | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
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
        setClientOptions((data.clients || []).map(c => ({ _id: String(c._id || ''), label: String(c.company || c.name || c._id || '') })).filter(c => /^[a-fA-F0-9]{24}$/.test(c._id)))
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
          const initialDirection: AcceptanceDirection = directionParam || 'received'
          const next = emptyReport(initialDirection)
          next.projectId = projectParam
          next.clientCompanyId = clientParam

          if (projectParam) {
            const project = await projectPrefill(projectParam)
            if (project) {
              next.projectId = project.projectId
              next.clientCompanyId = project.clientCompanyId || next.clientCompanyId
              next.clientUserId = project.clientUserId || next.clientUserId
              if (project.title.trim()) next.title = project.title
              next.client = mergeTextSection(next.client, project.client)
              next.site = mergeTextSection(next.site, project.site)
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
            setSavedSnapshot(JSON.stringify(serializeReport(next, false)))
          }
        } else {
          const res = await fetch(`/api/admin/acceptance-reports?id=${encodeURIComponent(id)}`, { credentials: 'include' })
          const data = await readJsonResponse<{ report?: unknown }>(res)
          if (!res.ok) throw new Error(apiErrorMessage(res, data, 'PV de réception introuvable'))
          if (!cancelled) {
            const loaded = normalizeReport(data.report)
            setForm(loaded)
            setSavedSnapshot(JSON.stringify(serializeReport(loaded, false)))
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
  }, [id, isNew, projectParam, clientParam, directionParam])

  const reserveSummary = useMemo(() => {
    const active = (form?.reserves || []).filter(r => r.status !== 'dropped' && isReserveMeaningful(r))
    return {
      total: active.length,
      lifted: active.filter(r => r.status === 'lifted').length,
      blockingTotal: active.filter(r => r.perimeter !== 'out_of_scope').length,
      blockingLifted: active.filter(r => r.perimeter !== 'out_of_scope' && r.status === 'lifted').length,
      pendingPosition: active.filter(r => r.position === 'pending').length,
    }
  }, [form?.reserves])

  const contentLocked = form?.status === 'definitive' || form?.status === 'archived'
  const readOnly = Boolean(contentLocked)
  const canPublish = Boolean(form && ['responded', 'lifting', 'definitive'].includes(form.status))

  const patchForm = (patch: Partial<ReportForm>) => {
    setForm(prev => prev ? { ...prev, ...patch } : prev)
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

  const patchClient = (patch: Partial<ReportForm['client']>) => {
    setForm(prev => prev ? { ...prev, client: { ...prev.client, ...patch } } : prev)
  }

  const patchSite = (patch: Partial<ReportForm['site']>) => {
    setForm(prev => prev ? { ...prev, site: { ...prev.site, ...patch } } : prev)
  }

  const patchAttendee = (index: number, patch: Partial<AttendeeForm>) => {
    setForm(prev => prev ? {
      ...prev,
      attendees: prev.attendees.map((item, i) => i === index ? { ...item, ...patch } : item),
    } : prev)
  }

  const removeAttendee = (index: number) => {
    setForm(prev => prev ? { ...prev, attendees: prev.attendees.filter((_, i) => i !== index) } : prev)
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

  const patchReserve = (index: number, patch: Partial<ReserveForm>) => {
    setForm(prev => prev ? {
      ...prev,
      reserves: prev.reserves.map((item, i) => i === index ? { ...item, ...patch } : item),
    } : prev)
  }

  const removeReserve = (index: number) => {
    setForm(prev => prev ? { ...prev, reserves: prev.reserves.filter((_, i) => i !== index) } : prev)
  }

  const liftReserve = async (index: number) => {
    if (!form) return
    const patch = { status: 'lifted' as const, liftedAt: new Date().toISOString() }
    if (!form._id) {
      patchReserve(index, patch)
      return
    }
    const next = {
      ...form,
      reserves: form.reserves.map((item, i) => i === index ? { ...item, ...patch } : item),
    }
    await saveReport(next, 'Réserve levée et enregistrée')
  }

  const saveReport = async (source: ReportForm, successMessage = 'PV de réception enregistré'): Promise<boolean> => {
    if (!source.client.name.trim()) {
      toast.error('Le nom du client est requis')
      return false
    }
    if (!source.meetingDate) {
      toast.error('La date de réunion est requise')
      return false
    }
    const incompleteReserve = source.reserves.find(r => (r.system.trim() || r.positionNote.trim() || r.commitment.trim()) && !r.description.trim())
    if (incompleteReserve) {
      toast.error('Chaque réserve renseignée doit avoir une description')
      return false
    }

    setSaving(true)
    try {
      const res = await fetch('/api/admin/acceptance-reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(serializeReport(source)),
      })
      const data = await readJsonResponse<{ report?: unknown }>(res)
      if (!res.ok) {
        const message = apiErrorMessage(res, data, 'Erreur lors de la sauvegarde du PV')
        throw new Error(res.status === 409 ? `Conflit : ${message}` : message)
      }
      const saved = normalizeReport(data.report)
      setForm(saved)
      setSavedSnapshot(JSON.stringify(serializeReport(saved, false)))
      toast.success(successMessage)
      if (!source._id && saved._id) {
        router.replace(`/admin/receptions/${saved._id}`)
      }
      return true
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erreur lors de la sauvegarde du PV')
      return false
    } finally {
      setSaving(false)
    }
  }

  const transitionTo = async (status: AcceptanceStatus, successMessage: string, patch: Partial<ReportForm> = {}) => {
    if (!form) return
    if (!form._id) {
      toast.warning('Enregistrez d’abord le brouillon du PV')
      return
    }
    await saveReport({ ...form, ...patch, status }, successMessage)
  }

  const planLifting = async () => {
    if (!form) return
    if (!form.liftVisitDate) {
      toast.warning('Choisissez la date de la contre-visite de levée')
      return
    }
    await transitionTo('lifting', 'Contre-visite de levée planifiée')
  }

  const archiveReport = async () => {
    if (!form || !window.confirm('Archiver ce PV de réception ? Il deviendra en lecture seule.')) return
    await transitionTo('archived', 'PV archivé')
  }

  const togglePublication = async () => {
    if (!form || form.status === 'archived') return
    if (!form._id) {
      toast.warning('Enregistrez d’abord le PV')
      return
    }
    const nextValue = !form.publishedToClient
    if (nextValue && !canPublish) {
      toast.error('Le PV ne peut être publié qu’après l’envoi de la réponse')
      return
    }
    await saveReport(
      { ...form, publishedToClient: nextValue },
      nextValue ? 'PV publié au portail client' : 'PV retiré du portail client',
    )
  }

  const openPdf = (kind: 'response' | 'pv') => {
    if (!form?._id) {
      toast.warning('Enregistrez d’abord le PV')
      return
    }
    window.open(`/api/admin/acceptance-reports/pdf?id=${encodeURIComponent(form._id)}&kind=${kind}`, '_blank', 'noopener')
  }

  const uploadAttachments = async (files: File[]) => {
    setUploadingAttachment(true)
    try {
      for (const file of files) {
        const uploaded = await uploadFile(file, {
          endpoint: '/api/admin/documents/upload',
          fields: { category: 'pv_client' },
        })
        const attachment: AttachmentForm = {
          name: uploaded.name,
          url: uploaded.url,
          type: uploaded.type || file.type || 'application/octet-stream',
          size: uploaded.size,
          uploadedAt: new Date().toISOString(),
          category: 'pv_client',
          clientVisible: false,
        }
        setForm(prev => prev ? { ...prev, attachments: [...prev.attachments, attachment] } : prev)
      }
      toast.success(files.length > 1 ? `${files.length} pièces jointes seront liées au PV à l'enregistrement` : "La pièce jointe sera liée au PV à l'enregistrement")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Échec de l’envoi du fichier')
    } finally {
      setUploadingAttachment(false)
    }
  }

  const removeAttachment = (url: string) => {
    setForm(prev => prev ? { ...prev, attachments: prev.attachments.filter(a => a.url !== url) } : prev)
  }

  if (loading) {
    return (
      <div>
        <Breadcrumb backHref="/admin/receptions" backLabel="Retour aux réceptions" />
        <div className="flex min-h-[320px] items-center justify-center px-4">
          <div className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-white px-5 py-4 text-stone-600 shadow-sm">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
            Chargement du PV de réception…
          </div>
        </div>
      </div>
    )
  }

  if (!form) {
    return (
      <div>
        <Breadcrumb backHref="/admin/receptions" backLabel="Retour aux réceptions" />
        <div className="px-4 py-8 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-700">
            <h1 className="font-bold">PV introuvable</h1>
            <p className="mt-2 text-sm">{loadError || 'Le PV demandé n’a pas pu être chargé.'}</p>
            <Link href="/admin/receptions" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-red-800 hover:underline">
              <ArrowLeft className="h-4 w-4" />
              Retour à la liste
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const systemLabels = Array.from(new Set(form.systems.map(s => s.label.trim()).filter(Boolean)))
  const canPlanLifting = form.status === 'responded'
  const canMarkDefinitive = form.status === 'lifting' || form.status === 'responded'
  const isDirty = savedSnapshot !== '' && savedSnapshot !== JSON.stringify(serializeReport(form, false))
  const pdfLocked = !form._id
  const pdfLockReason = 'Enregistrez d’abord le PV'

  return (
    <div>
      <Breadcrumb backHref="/admin/receptions" backLabel="Retour aux réceptions" />
      <div className="space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <header className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold text-stone-900">
                  {form.numero || 'Nouveau PV de réception'}
                </h1>
                <Badge className={form.direction === 'issued' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-blue-200 bg-blue-50 text-blue-700'}>
                  {DIRECTION_LABELS[form.direction]}
                </Badge>
                <Badge className={STATUS_CLASSES[form.status]}>
                  {STATUS_LABELS[form.status]}
                </Badge>
                {isDirty && (
                  <Badge className="border-amber-200 bg-amber-50 text-amber-800">modifications non enregistrées</Badge>
                )}
              </div>
              <p className="mt-2 text-sm text-stone-600">
                {form.direction === 'received'
                  ? 'Consignez le PV reçu, répondez point par point puis pilotez la levée des réserves.'
                  : 'Préparez le procès-verbal émis par IT Vision et faites-le viser par le client.'}
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap xl:justify-end">
              <button
                type="button"
                onClick={() => openPdf('response')}
                disabled={pdfLocked}
                title={pdfLocked ? pdfLockReason : undefined}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                Télécharger le courrier de réponse
              </button>
              <button
                type="button"
                onClick={() => openPdf('pv')}
                disabled={pdfLocked}
                title={pdfLocked ? pdfLockReason : undefined}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                Télécharger le PV
              </button>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => void saveReport(form)}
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
                <Stamp className="h-5 w-5 text-emerald-700" />
                Workflow de réception
              </h2>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-xl bg-stone-50 p-2">
                  <p className="font-bold text-stone-900">{reserveSummary.total}</p>
                  <p className="text-stone-500">actives</p>
                </div>
                <div className="rounded-xl bg-emerald-50 p-2">
                  <p className="font-bold text-emerald-700">{reserveSummary.blockingLifted}/{reserveSummary.blockingTotal}</p>
                  <p className="text-emerald-700">bloquantes levées</p>
                </div>
                <div className="rounded-xl bg-amber-50 p-2">
                  <p className="font-bold text-amber-700">{reserveSummary.pendingPosition}</p>
                  <p className="text-amber-700">sans position</p>
                </div>
              </div>

              {!form._id && (
                <p className="mt-4 rounded-xl bg-blue-50 px-3 py-2 text-sm text-blue-700">
                  Créez le brouillon pour activer les transitions du workflow.
                </p>
              )}

              <div className="mt-4 space-y-3">
                {form.status === 'draft' && (
                  <button
                    type="button"
                    onClick={() => void transitionTo('responded', 'Réponse marquée comme envoyée')}
                    disabled={saving || !form._id}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Send className="h-4 w-4" />
                    Marquer réponse envoyée
                  </button>
                )}

                {(form.status === 'draft' || form.status === 'responded') && (
                  <div className="rounded-xl border border-stone-200 p-3">
                    <Field label="Date de contre-visite">
                      <TextInput type="date" value={form.liftVisitDate} disabled={readOnly} onChange={value => patchForm({ liftVisitDate: value })} />
                    </Field>
                    <button
                      type="button"
                      onClick={() => void planLifting()}
                      disabled={saving || !form._id || !canPlanLifting}
                      className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <Clock className="h-4 w-4" />
                      Planifier la levée
                    </button>
                    {!canPlanLifting && form.direction === 'received' && form.status === 'draft' && (
                      <p className="mt-2 text-xs text-stone-500">Envoyez d’abord la réponse point par point.</p>
                    )}
                  </div>
                )}

                {canMarkDefinitive && (
                  <button
                    type="button"
                    onClick={() => void transitionTo('definitive', 'Réception définitive prononcée')}
                    disabled={saving || !form._id}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Prononcer la réception définitive
                  </button>
                )}

                {form.status !== 'archived' && (
                  <button
                    type="button"
                    onClick={() => void archiveReport()}
                    disabled={saving || !form._id}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Archive className="h-4 w-4" />
                    Archiver
                  </button>
                )}

                {form.status === 'archived' && (
                  <p className="rounded-xl bg-zinc-100 px-3 py-2 text-sm text-zinc-600">
                    PV archivé : lecture seule.
                  </p>
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
              <h2 className="flex items-center gap-2 text-base font-bold text-stone-900">
                <FileCheck2 className="h-5 w-5 text-emerald-700" />
                Publication portail client
              </h2>
              <div className="mt-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-stone-900">{form.publishedToClient ? 'Publié' : 'Non publié'}</p>
                  <p className="mt-1 text-xs text-stone-500">
                    {form.publishedToClient && form.publishedAt ? `Depuis le ${displayDate(form.publishedAt)}` : 'Visible dans le portail entreprise une fois publié'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={form.publishedToClient}
                  onClick={() => void togglePublication()}
                  disabled={saving || form.status === 'archived' || !form._id || (!form.publishedToClient && !canPublish)}
                  className={`relative h-7 w-12 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${form.publishedToClient ? 'bg-emerald-600' : 'bg-stone-300'}`}
                >
                  <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${form.publishedToClient ? 'translate-x-6' : 'translate-x-1'}`} />
                </button>
              </div>
              {!canPublish && (
                <p className="mt-3 flex items-start gap-2 text-xs text-amber-700">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                  Publication possible après l’envoi de la réponse.
                </p>
              )}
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
              <div className="grid gap-4 lg:grid-cols-2">
                <Field label="Sens du PV">
                  <select
                    value={form.direction}
                    disabled={!isNew || readOnly}
                    onChange={event => patchForm({ direction: event.target.value as AcceptanceDirection })}
                    className={INPUT_CLASS}
                  >
                    <option value="received">Reçu du client</option>
                    <option value="issued">Émis par IT Vision</option>
                  </select>
                </Field>
                <Field label="Titre">
                  <TextInput value={form.title} disabled={readOnly} onChange={value => patchForm({ title: value })} placeholder="Réception du chantier…" />
                </Field>
                <Field label="Date de réunion">
                  <TextInput type="date" value={form.meetingDate} disabled={readOnly} onChange={value => patchForm({ meetingDate: value })} />
                </Field>
                <Field label="Décision constatée">
                  <select
                    value={form.decision}
                    disabled={readOnly}
                    onChange={event => patchForm({ decision: event.target.value as AcceptanceDecision })}
                    className={INPUT_CLASS}
                  >
                    <option value="provisional">Réception provisoire</option>
                    <option value="definitive">Réception définitive</option>
                    <option value="refused">Réception refusée</option>
                  </select>
                </Field>
              </div>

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
                        {form.clientCompanyId && !clientOptions.some(c => c._id === form.clientCompanyId) && (
                          <option value={form.clientCompanyId}>Société actuellement liée</option>
                        )}
                      </select>
                    </Field>
                    <Field label="Nom">
                      <TextInput value={form.client.name} disabled={readOnly} onChange={value => patchClient({ name: value })} placeholder="Teyliom, retraité…" />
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
                    Site réceptionné
                  </h3>
                  <div className="mt-4 grid gap-4">
                    <Field label="Nom du site">
                      <TextInput value={form.site.name} disabled={readOnly} onChange={value => patchSite({ name: value })} placeholder="Siège, immeuble A…" />
                    </Field>
                    <Field label="Adresse du site">
                      <TextArea value={form.site.address} disabled={readOnly} onChange={value => patchSite({ address: value })} placeholder="Adresse exacte du chantier" rows={3} />
                    </Field>
                  </div>
                </div>
              </div>

              <div className="mt-6">
                <Field label="Notes internes">
                  <TextArea value={form.notes} disabled={readOnly} onChange={value => patchForm({ notes: value })} placeholder="Observations internes, suites à donner — jamais publiées au client…" rows={4} />
                </Field>
              </div>
            </Section>

            <Section
              title="Personnes présentes"
              icon={<Users className="h-5 w-5" />}
              action={!readOnly && (
                <button type="button" onClick={() => setForm(prev => prev ? { ...prev, attendees: [...prev.attendees, emptyAttendee()] } : prev)} className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">
                  <Plus className="h-4 w-4" />
                  Ajouter
                </button>
              )}
            >
              <div className="space-y-3">
                {form.attendees.length === 0 && <p className="text-sm text-stone-500">Aucun participant renseigné.</p>}
                {form.attendees.map((attendee, index) => (
                  <AttendeeRow key={attendee.key} attendee={attendee} index={index} readOnly={readOnly} onPatch={patchAttendee} onRemove={removeAttendee} />
                ))}
              </div>
            </Section>

            <Section
              title="Systèmes et inventaires"
              icon={<FileCheck2 className="h-5 w-5" />}
              action={!readOnly && (
                <button type="button" onClick={() => setForm(prev => prev ? { ...prev, systems: [...prev.systems, emptySystem()] } : prev)} className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">
                  <Plus className="h-4 w-4" />
                  Ajouter
                </button>
              )}
            >
              <div className="space-y-3">
                {form.systems.length === 0 && <p className="text-sm text-stone-500">Aucun système renseigné.</p>}
                {form.systems.map((system, index) => (
                  <SystemRow key={system.key} system={system} index={index} readOnly={readOnly} onPatch={patchSystem} onRemove={removeSystem} />
                ))}
              </div>
            </Section>

            <Section
              title="Réserves"
              icon={<AlertTriangle className="h-5 w-5" />}
              action={!readOnly && (
                <button type="button" onClick={() => setForm(prev => prev ? { ...prev, reserves: [...prev.reserves, emptyReserve()] } : prev)} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-600">
                  <Plus className="h-4 w-4" />
                  Ajouter une réserve
                </button>
              )}
            >
              <datalist id="reserve-system-labels">
                {systemLabels.map(label => <option key={label} value={label} />)}
              </datalist>
              <div className="space-y-4">
                {form.reserves.length === 0 && (
                  <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50 p-5 text-sm text-stone-600">
                    Aucune réserve. La réception peut être prononcée sans point ouvert.
                  </div>
                )}
                {form.reserves.map((reserve, index) => (
                  <ReserveCard
                    key={reserve.key}
                    reserve={reserve}
                    index={index}
                    readOnly={readOnly}
                    datalistId="reserve-system-labels"
                    onPatch={patchReserve}
                    onRemove={removeReserve}
                    onLift={liftReserve}
                  />
                ))}
              </div>
            </Section>

            <Section title="Pièces jointes" icon={<FileText className="h-5 w-5" />}>
              <div className="space-y-3">
                {form.attachments.map(attachment => (
                  <div key={attachment.url} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2">
                    <a href={attachment.url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate text-sm font-medium text-blue-700 hover:underline">
                      {attachment.name}
                      <span className="ml-2 text-xs font-normal text-stone-500">scan du PV client · {(attachment.size / 1024).toFixed(1)} Ko</span>
                    </a>
                    <label className="flex items-center gap-2 text-xs font-medium text-stone-600" title="Rendre cette pièce jointe visible dans le portail client">
                      <input
                        type="checkbox"
                        checked={attachment.clientVisible}
                        disabled={readOnly}
                        onChange={event => setForm(prev => prev ? {
                          ...prev,
                          attachments: prev.attachments.map(item => item.url === attachment.url ? { ...item, clientVisible: event.target.checked } : item),
                        } : prev)}
                        className="h-4 w-4 rounded border-stone-300 text-emerald-700 focus:ring-emerald-500"
                      />
                      Visible client
                    </label>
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
                    label="Joindre le scan du PV client (PDF ou image)"
                  />
                ) : form.attachments.length === 0 ? (
                  <p className="text-sm text-stone-500">Aucune pièce jointe.</p>
                ) : null}
              </div>
            </Section>
          </main>
        </div>
      </div>
    </div>
  )
}

export default function AdminReceptionEditPage() {
  return (
    <Suspense fallback={
      <div className="flex min-h-[320px] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
      </div>
    }>
      <ReceptionEditor />
    </Suspense>
  )
}
