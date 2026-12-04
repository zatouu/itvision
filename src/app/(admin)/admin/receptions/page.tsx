'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Calendar,
  FileCheck2,
  FolderKanban,
  Inbox,
  MapPin,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react'
import Breadcrumb from '@/components/Breadcrumb'
import { apiErrorMessage, readJsonResponse } from '@/lib/http/read-json'
import type { AcceptanceDirection, AcceptanceStatus } from '@/lib/models/AcceptanceReport'

type ReserveStats = {
  total: number
  open: number
  inProgress: number
  lifted: number
  pendingPosition: number
  outOfScope: number
  allLifted: boolean
  blockingTotal: number
  blockingLifted: number
  blockingAllLifted: boolean
}

type AcceptanceListItem = {
  _id: string
  numero: string
  direction: AcceptanceDirection
  title?: string
  projectId?: string | { _id?: string }
  clientCompanyId?: string
  client?: { name?: string }
  site?: { name?: string }
  meetingDate?: string
  status: AcceptanceStatus
  stats?: ReserveStats
}

const STATUS_LABELS: Record<AcceptanceStatus, string> = {
  draft: 'Brouillon',
  responded: 'Réponse envoyée',
  lifting: 'Levée en cours',
  definitive: 'Définitif',
  archived: 'Archivé',
}

const STATUS_CLASSES: Record<AcceptanceStatus, string> = {
  draft: 'bg-stone-100 text-stone-700 border-stone-200',
  responded: 'bg-blue-50 text-blue-700 border-blue-200',
  lifting: 'bg-amber-50 text-amber-800 border-amber-200',
  definitive: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  archived: 'bg-zinc-100 text-zinc-500 border-zinc-200',
}

const DIRECTION_LABELS: Record<AcceptanceDirection, string> = {
  received: 'Reçu du client',
  issued: 'Émis par IT Vision',
}

const EMPTY_STATS: ReserveStats = {
  total: 0,
  open: 0,
  inProgress: 0,
  lifted: 0,
  pendingPosition: 0,
  outOfScope: 0,
  allLifted: false,
  blockingTotal: 0,
  blockingLifted: 0,
  blockingAllLifted: false,
}

function objectId(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'object' && value !== null && '_id' in value) {
    return String((value as { _id?: unknown })._id || '')
  }
  return ''
}

function formatDate(value?: string): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('fr-FR')
}

function DirectionBadge({ direction }: { direction: AcceptanceDirection }) {
  const issued = direction === 'issued'
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${issued ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-blue-200 bg-blue-50 text-blue-700'}`}>
      {DIRECTION_LABELS[direction]}
    </span>
  )
}

function StatusBadge({ status }: { status: AcceptanceStatus }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${STATUS_CLASSES[status]}`}>
      {STATUS_LABELS[status]}
    </span>
  )
}

function ReportCard({ report }: { report: AcceptanceListItem }) {
  const stats = report.stats || EMPTY_STATS
  const progress = stats.blockingTotal > 0 ? Math.round((stats.blockingLifted / stats.blockingTotal) * 100) : 0
  const projectId = objectId(report.projectId)

  return (
    <article className="flex h-full flex-col rounded-2xl border border-stone-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-stone-900">{report.numero}</h2>
            <DirectionBadge direction={report.direction} />
          </div>
          {report.title && <p className="mt-1 line-clamp-2 text-sm text-stone-600">{report.title}</p>}
        </div>
        <StatusBadge status={report.status} />
      </div>

      <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        <div className="flex min-w-0 items-start gap-2">
          <Building2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-stone-400" />
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wide text-stone-400">Client</p>
            <p className="truncate font-medium text-stone-800">{report.client?.name || '—'}</p>
          </div>
        </div>
        <div className="flex min-w-0 items-start gap-2">
          <MapPin className="mt-0.5 h-4 w-4 flex-shrink-0 text-stone-400" />
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wide text-stone-400">Site</p>
            <p className="truncate font-medium text-stone-800">{report.site?.name || '—'}</p>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <Calendar className="mt-0.5 h-4 w-4 flex-shrink-0 text-stone-400" />
          <div>
            <p className="text-xs uppercase tracking-wide text-stone-400">Réunion</p>
            <p className="font-medium text-stone-800">{formatDate(report.meetingDate)}</p>
          </div>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wide text-stone-400">Réserves</p>
          <p className="font-medium text-stone-800">
            {stats.blockingTotal > 0 ? `${stats.blockingLifted}/${stats.blockingTotal} bloquantes levées` : 'Aucune réserve bloquante'}
          </p>
        </div>
      </div>

      <div className="mt-4">
        <div className="h-2 overflow-hidden rounded-full bg-stone-100">
          <div
            className={`h-full rounded-full ${stats.blockingTotal > 0 && stats.blockingAllLifted ? 'bg-emerald-500' : 'bg-blue-500'}`}
            style={{ width: `${stats.blockingTotal > 0 ? progress : 0}%` }}
          />
        </div>
        <div className="mt-2 flex flex-wrap gap-2 text-xs">
          {Math.max(0, stats.blockingTotal - stats.blockingLifted) > 0 && (
            <span className="rounded-full bg-amber-50 px-2 py-1 font-medium text-amber-700">
              {Math.max(0, stats.blockingTotal - stats.blockingLifted)} bloquante{Math.max(0, stats.blockingTotal - stats.blockingLifted) > 1 ? 's' : ''} à traiter
            </span>
          )}
          {stats.outOfScope > 0 && (
            <span className="rounded-full bg-purple-50 px-2 py-1 font-medium text-purple-700">
              {stats.outOfScope} hors périmètre
            </span>
          )}
        </div>
      </div>

      {stats.pendingPosition > 0 && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
          <span>{stats.pendingPosition} réserve{stats.pendingPosition > 1 ? 's' : ''} sans position d’IT Vision.</span>
        </div>
      )}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-5">
        {projectId ? (
          <Link href={`/admin/projects/${projectId}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-emerald-700">
            <FolderKanban className="h-4 w-4" />
            Projet lié
          </Link>
        ) : <span />}
        <Link href={`/admin/receptions/${report._id}`} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-600">
          Ouvrir
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </article>
  )
}

export default function AdminReceptionsPage() {
  const [reports, setReports] = useState<AcceptanceListItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [direction, setDirection] = useState<'all' | AcceptanceDirection>('all')
  const [status, setStatus] = useState<'all' | AcceptanceStatus>('all')
  const [q, setQ] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  const loadReports = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams()
      if (direction !== 'all') params.set('direction', direction)
      if (status !== 'all') params.set('status', status)
      if (q.trim()) params.set('q', q.trim())
      const res = await fetch(`/api/admin/acceptance-reports?${params.toString()}`, {
        credentials: 'include',
        signal,
      })
      const data = await readJsonResponse<{ reports?: AcceptanceListItem[] }>(res)
      if (!res.ok) throw new Error(apiErrorMessage(res, data, 'Erreur lors du chargement des PV'))
      setReports(Array.isArray(data.reports) ? data.reports : [])
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      setError(err instanceof Error ? err.message : 'Erreur lors du chargement des PV')
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [direction, status, q])

  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => { void loadReports(controller.signal) }, 250)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [loadReports, reloadKey])

  return (
    <div>
      <Breadcrumb backHref="/admin" backLabel="Retour au dashboard" />
      <div className="space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="rounded-2xl bg-emerald-100 p-3 text-emerald-700">
              <FileCheck2 className="h-7 w-7" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl">PV de réception</h1>
              <p className="mt-1 max-w-2xl text-sm text-stone-600">
                Réponses aux réserves clients, levées des points ouverts et publication au portail entreprise.
              </p>
            </div>
          </div>
          <Link
            href="/admin/receptions/new"
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 font-semibold text-white shadow-sm transition-colors hover:bg-emerald-600 sm:w-auto"
          >
            <Plus className="h-5 w-5" />
            Nouveau PV
          </Link>
        </div>

        <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5" aria-label="Filtres des PV de réception">
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_220px_220px_auto]">
            <label className="relative block">
              <span className="sr-only">Rechercher</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                value={q}
                onChange={event => setQ(event.target.value)}
                placeholder="Numéro, titre, client ou site…"
                className="w-full rounded-xl border border-stone-300 bg-stone-50 py-2.5 pl-10 pr-3 text-sm outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-100"
              />
            </label>
            <label className="block">
              <span className="sr-only">Sens</span>
              <select
                value={direction}
                onChange={event => setDirection(event.target.value as 'all' | AcceptanceDirection)}
                className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2.5 text-sm outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-100"
              >
                <option value="all">Tous les sens</option>
                <option value="received">Reçus du client</option>
                <option value="issued">Émis par IT Vision</option>
              </select>
            </label>
            <label className="block">
              <span className="sr-only">Statut</span>
              <select
                value={status}
                onChange={event => setStatus(event.target.value as 'all' | AcceptanceStatus)}
                className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2.5 text-sm outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-100"
              >
                <option value="all">Tous les statuts</option>
                <option value="draft">Brouillons</option>
                <option value="responded">Réponse envoyée</option>
                <option value="lifting">Levée en cours</option>
                <option value="definitive">Définitifs</option>
                <option value="archived">Archivés</option>
              </select>
            </label>
            <button
              type="button"
              onClick={() => setReloadKey(key => key + 1)}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
          </div>
        </section>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid gap-4 xl:grid-cols-2">
            {[0, 1, 2, 3].map(index => (
              <div key={index} className="h-64 animate-pulse rounded-2xl border border-stone-200 bg-white p-5">
                <div className="h-5 w-40 rounded bg-stone-100" />
                <div className="mt-4 h-4 w-full rounded bg-stone-100" />
                <div className="mt-2 h-4 w-2/3 rounded bg-stone-100" />
                <div className="mt-8 h-2 rounded-full bg-stone-100" />
              </div>
            ))}
          </div>
        ) : reports.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white px-6 py-14 text-center">
            <Inbox className="mx-auto h-12 w-12 text-stone-300" />
            <h2 className="mt-4 text-lg font-semibold text-stone-900">Aucun PV de réception</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-stone-600">
              Créez un PV émis en fin d’installation ou consignez le PV reçu du client pour piloter ses réserves.
            </p>
            <Link
              href="/admin/receptions/new"
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 font-semibold text-white transition-colors hover:bg-emerald-600"
            >
              <Plus className="h-5 w-5" />
              Créer le premier PV
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {reports.map(report => <ReportCard key={report._id} report={report} />)}
          </div>
        )}
      </div>
    </div>
  )
}
