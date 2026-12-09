'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  Building2,
  Calendar,
  FileArchive,
  FolderKanban,
  Inbox,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
} from 'lucide-react'
import Breadcrumb from '@/components/Breadcrumb'
import { apiErrorMessage, readJsonResponse } from '@/lib/http/read-json'
import type { DossierStatus } from '@/lib/models/ExecutionDossier'

type DossierListItem = {
  _id: string
  numero: string
  title?: string
  projectId?: string | { _id?: string }
  clientCompanyId?: string
  client?: { name?: string }
  site?: { name?: string }
  version?: string
  status: DossierStatus
  deliveredAt?: string
  systems?: Array<{ label?: string; items?: unknown[] }>
  implantation?: unknown[]
  access?: unknown[]
  updatedAt?: string
}

const STATUS_LABELS: Record<DossierStatus, string> = {
  draft: 'Brouillon',
  delivered: 'Remis',
  archived: 'Archivé',
}

const STATUS_CLASSES: Record<DossierStatus, string> = {
  draft: 'bg-stone-100 text-stone-700 border-stone-200',
  delivered: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  archived: 'bg-zinc-100 text-zinc-500 border-zinc-200',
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

function StatusBadge({ status }: { status: DossierStatus }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${STATUS_CLASSES[status]}`}>
      {STATUS_LABELS[status]}
    </span>
  )
}

function equipmentCount(dossier: DossierListItem): number {
  return (dossier.systems || []).reduce((total, system) => total + (Array.isArray(system.items) ? system.items.length : 0), 0)
}

function DossierCard({ dossier }: { dossier: DossierListItem }) {
  const projectId = objectId(dossier.projectId)
  const systemsCount = (dossier.systems || []).length
  const itemsCount = equipmentCount(dossier)
  const accessCount = (dossier.access || []).length

  return (
    <article className="flex h-full flex-col rounded-2xl border border-stone-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-stone-900">{dossier.numero}</h2>
            <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
              v{dossier.version || '1.0'}
            </span>
          </div>
          {dossier.title && <p className="mt-1 line-clamp-2 text-sm text-stone-600">{dossier.title}</p>}
        </div>
        <StatusBadge status={dossier.status} />
      </div>

      <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        <div className="flex min-w-0 items-start gap-2">
          <Building2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-stone-400" />
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wide text-stone-400">Client</p>
            <p className="truncate font-medium text-stone-800">{dossier.client?.name || '—'}</p>
          </div>
        </div>
        <div className="flex min-w-0 items-start gap-2">
          <MapPin className="mt-0.5 h-4 w-4 flex-shrink-0 text-stone-400" />
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wide text-stone-400">Site</p>
            <p className="truncate font-medium text-stone-800">{dossier.site?.name || '—'}</p>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <Calendar className="mt-0.5 h-4 w-4 flex-shrink-0 text-stone-400" />
          <div>
            <p className="text-xs uppercase tracking-wide text-stone-400">Remise</p>
            <p className="font-medium text-stone-800">{dossier.deliveredAt ? formatDate(dossier.deliveredAt) : 'Non remis'}</p>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <ShieldAlert className="mt-0.5 h-4 w-4 flex-shrink-0 text-stone-400" />
          <div>
            <p className="text-xs uppercase tracking-wide text-stone-400">Contenu</p>
            <p className="font-medium text-stone-800">
              {systemsCount} système{systemsCount > 1 ? 's' : ''} · {itemsCount} équipement{itemsCount > 1 ? 's' : ''} · {accessCount} accès
            </p>
          </div>
        </div>
      </div>

      {dossier.status === 'draft' && accessCount > 0 && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          <ShieldAlert className="mt-0.5 h-4 w-4 flex-shrink-0" />
          <span>Contient des accès sensibles : vérifier le périmètre de diffusion avant remise.</span>
        </div>
      )}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-5">
        {projectId ? (
          <Link href={`/admin/projects/${projectId}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-emerald-700">
            <FolderKanban className="h-4 w-4" />
            Projet lié
          </Link>
        ) : <span />}
        <Link href={`/admin/doe/${dossier._id}`} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-600">
          Ouvrir
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </article>
  )
}

export default function AdminDoePage() {
  const [dossiers, setDossiers] = useState<DossierListItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [status, setStatus] = useState<'all' | DossierStatus>('all')
  const [q, setQ] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  const loadDossiers = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams()
      if (status !== 'all') params.set('status', status)
      if (q.trim()) params.set('q', q.trim())
      const res = await fetch(`/api/admin/execution-dossiers?${params.toString()}`, {
        credentials: 'include',
        signal,
      })
      const data = await readJsonResponse<{ dossiers?: DossierListItem[] }>(res)
      if (!res.ok) throw new Error(apiErrorMessage(res, data, 'Erreur lors du chargement des DOE'))
      setDossiers(Array.isArray(data.dossiers) ? data.dossiers : [])
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      setError(err instanceof Error ? err.message : 'Erreur lors du chargement des DOE')
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [status, q])

  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => { void loadDossiers(controller.signal) }, 250)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [loadDossiers, reloadKey])

  return (
    <div>
      <Breadcrumb backHref="/admin" backLabel="Retour au dashboard" />
      <div className="space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="rounded-2xl bg-indigo-100 p-3 text-indigo-700">
              <FileArchive className="h-7 w-7" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl">Dossiers d’exécution</h1>
              <p className="mt-1 max-w-2xl text-sm text-stone-600">
                Inventaires, implantations, câblage, configurations et accès remis au client contre accusé écrit de réception.
              </p>
            </div>
          </div>
          <Link
            href="/admin/doe/new"
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 font-semibold text-white shadow-sm transition-colors hover:bg-emerald-600 sm:w-auto"
          >
            <Plus className="h-5 w-5" />
            Nouveau DOE
          </Link>
        </div>

        <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5" aria-label="Filtres des dossiers d’exécution">
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_220px_auto]">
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
              <span className="sr-only">Statut</span>
              <select
                value={status}
                onChange={event => setStatus(event.target.value as 'all' | DossierStatus)}
                className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2.5 text-sm outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-100"
              >
                <option value="all">Tous les statuts</option>
                <option value="draft">Brouillons</option>
                <option value="delivered">Remis</option>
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
              <div key={index} className="h-56 animate-pulse rounded-2xl border border-stone-200 bg-white p-5">
                <div className="h-5 w-40 rounded bg-stone-100" />
                <div className="mt-4 h-4 w-full rounded bg-stone-100" />
                <div className="mt-2 h-4 w-2/3 rounded bg-stone-100" />
                <div className="mt-8 h-2 rounded-full bg-stone-100" />
              </div>
            ))}
          </div>
        ) : dossiers.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white px-6 py-14 text-center">
            <Inbox className="mx-auto h-12 w-12 text-stone-300" />
            <h2 className="mt-4 text-lg font-semibold text-stone-900">Aucun dossier d’exécution</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-stone-600">
              Constituez le dossier technique remis au client en fin de chantier : équipements, repérage, configuration et accès confidentiels.
            </p>
            <Link
              href="/admin/doe/new"
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 font-semibold text-white transition-colors hover:bg-emerald-600"
            >
              <Plus className="h-5 w-5" />
              Créer le premier DOE
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {dossiers.map(dossier => <DossierCard key={dossier._id} dossier={dossier} />)}
          </div>
        )}
      </div>
    </div>
  )
}
