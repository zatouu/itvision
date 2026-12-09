'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertCircle, ChevronRight, FileArchive, Loader2, Plus, Stamp } from 'lucide-react'
import { readJsonResponse } from '@/lib/http/read-json'

/**
 * Onglet « Réception » de la fiche projet : les PV de réception (procès-verbaux)
 * du chantier, la progression de levée des réserves, puis les dossiers
 * d'exécution (DOE) remis ou en préparation. Chargé à l'activation de l'onglet ;
 * les créations se font sur /admin/receptions/new et /admin/doe/new avec pré-remplissage.
 */

interface AcceptanceStats {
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

interface AcceptanceReportRow {
  _id: string
  numero: string
  direction: 'received' | 'issued'
  title?: string
  meetingDate?: string
  status: string
  decision?: string
  publishedToClient?: boolean
  stats?: AcceptanceStats
}

interface ExecutionDossierRow {
  _id: string
  numero: string
  title?: string
  version?: string
  status: 'draft' | 'delivered' | 'archived'
  deliveredAt?: string
  systems?: Array<{ items?: unknown[] }>
  implantation?: unknown[]
  access?: unknown[]
}

const STATUS_META: Record<string, { label: string; chip: string }> = {
  draft: { label: 'Brouillon', chip: 'bg-stone-100 text-stone-600' },
  responded: { label: 'Réponse envoyée', chip: 'bg-blue-100 text-blue-700' },
  lifting: { label: 'Levée en cours', chip: 'bg-amber-100 text-amber-800' },
  definitive: { label: 'Réception définitive', chip: 'bg-emerald-100 text-emerald-800' },
  archived: { label: 'Archivé', chip: 'bg-stone-100 text-stone-500' },
}

const DIRECTION_META: Record<string, { label: string; chip: string }> = {
  received: { label: 'Reçu du client', chip: 'bg-violet-100 text-violet-700' },
  issued: { label: 'Émis par IT Vision', chip: 'bg-sky-100 text-sky-700' },
}

const DOE_STATUS_META: Record<string, { label: string; chip: string }> = {
  draft: { label: 'Brouillon', chip: 'bg-stone-100 text-stone-600' },
  delivered: { label: 'Remis', chip: 'bg-emerald-100 text-emerald-800' },
  archived: { label: 'Archivé', chip: 'bg-stone-100 text-stone-500' },
}

const fd = (d?: string) => (d ? new Date(d).toLocaleDateString('fr-FR') : '—')

function dossierEquipmentCount(dossier: ExecutionDossierRow): number {
  return (dossier.systems || []).reduce((total, system) => total + (Array.isArray(system.items) ? system.items.length : 0), 0)
}

export default function ProjectReceptionTab({ projectId, projectStatus }: { projectId: string; projectStatus?: string }) {
  const [reports, setReports] = useState<AcceptanceReportRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dossiers, setDossiers] = useState<ExecutionDossierRow[] | null>(null)
  const [dossierError, setDossierError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    setDossierError(null)

    try {
      const res = await fetch(`/api/admin/acceptance-reports?projectId=${projectId}`, { credentials: 'include', cache: 'no-store' })
      const data = await readJsonResponse(res)
      if (!res.ok) throw new Error(data?.error || 'Chargement des PV impossible')
      setReports(data.reports || [])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Chargement des PV impossible')
      setReports([])
    }

    try {
      const res = await fetch(`/api/admin/execution-dossiers?projectId=${projectId}`, { credentials: 'include', cache: 'no-store' })
      const data = await readJsonResponse(res)
      if (!res.ok) throw new Error(data?.error || 'Chargement des DOE impossible')
      setDossiers(data.dossiers || [])
    } catch (e) {
      setDossierError(e instanceof Error ? e.message : 'Chargement des DOE impossible')
      setDossiers([])
    }
  }, [projectId])

  useEffect(() => { load() }, [load])

  const newPvButton = (className: string) => (
    <Link href={`/admin/receptions/new?projectId=${projectId}`} className={className}>
      <Plus className="w-4 h-4" />
      Nouveau PV
    </Link>
  )

  const newDoeButton = (className: string) => (
    <Link href={`/admin/doe/new?projectId=${projectId}`} className={className}>
      <Plus className="w-4 h-4" />
      Nouveau DOE
    </Link>
  )

  return (
    <div className="space-y-6">
      {/* Bandeau recette : le chantier est en phase de réception client */}
      {projectStatus === 'testing' && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <Stamp className="w-4 h-4 flex-shrink-0" />
          <span className="flex-1 min-w-[200px]">Le chantier est en recette client : c’est le moment de constater la réception dans un PV et de préparer le dossier d’exécution.</span>
          <div className="flex flex-wrap gap-2">
            {newPvButton('inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700')}
            {newDoeButton('inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700')}
          </div>
        </div>
      )}

      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 bg-white border border-stone-200 rounded-2xl px-4 py-3">
          <p className="flex-1 min-w-[200px] text-sm text-stone-600">
            {reports?.length
              ? `${reports.length} ${reports.length > 1 ? 'procès-verbaux' : 'procès-verbal'} de réception pour ce chantier`
              : 'Procès-verbaux de réception du chantier (réserves, levée, réception définitive).'}
          </p>
          {newPvButton('inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700')}
        </div>

        {reports === null ? (
          <div className="text-center py-10"><Loader2 className="w-6 h-6 animate-spin mx-auto text-stone-400" /></div>
        ) : error ? (
          <div className="text-center py-10 bg-white border border-stone-200 rounded-xl text-stone-500">
            <AlertCircle className="w-10 h-10 mx-auto mb-2 opacity-30" />
            <p className="text-sm">{error}</p>
            <button onClick={load} className="mt-2 text-xs font-medium text-blue-600 hover:underline">Réessayer</button>
          </div>
        ) : reports.length === 0 ? (
          <div className="text-center py-12 bg-white border border-stone-200 rounded-xl text-stone-500">
            <Stamp className="w-10 h-10 mx-auto mb-2 opacity-30" />
            <p className="text-sm font-medium text-stone-700">Aucun PV pour ce chantier</p>
            <p className="mt-1 text-xs">Le procès-verbal de réception formalise la recette des travaux et suit les réserves jusqu’à leur levée.</p>
            {newPvButton('mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700')}
          </div>
        ) : (
          <div className="space-y-3">
            {reports.map(r => {
              const status = STATUS_META[r.status] || { label: r.status, chip: 'bg-stone-100 text-stone-600' }
              const direction = DIRECTION_META[r.direction] || { label: r.direction, chip: 'bg-stone-100 text-stone-600' }
              const stats = r.stats
              const liftedPct = stats && stats.blockingTotal > 0 ? Math.round((stats.blockingLifted / stats.blockingTotal) * 100) : 0
              return (
                <Link
                  key={r._id}
                  href={`/admin/receptions/${r._id}`}
                  className="block bg-white border border-stone-200 rounded-2xl p-4 hover:border-emerald-300 hover:shadow-sm transition group"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-stone-900">{r.numero}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${direction.chip}`}>{direction.label}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${status.chip}`}>{status.label}</span>
                    {r.publishedToClient && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-teal-50 text-teal-700">Publié client</span>
                    )}
                    <span className="ml-auto flex items-center gap-1 text-xs text-stone-400">
                      Réunion du {fd(r.meetingDate)}
                      <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-emerald-500 transition" />
                    </span>
                  </div>
                  {r.title && <p className="mt-1 text-sm text-stone-600 truncate">{r.title}</p>}
                  {stats && stats.blockingTotal > 0 ? (
                    <div className="mt-3">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs mb-1">
                        <span className="text-stone-500">
                          Réserves bloquantes : <span className={`font-semibold ${stats.blockingAllLifted ? 'text-emerald-700' : 'text-stone-800'}`}>{stats.blockingLifted}/{stats.blockingTotal} levées</span>
                        </span>
                        {stats.pendingPosition > 0 && (
                          <span className="text-amber-700 font-medium">{stats.pendingPosition} en attente de réponse</span>
                        )}
                        {stats.outOfScope > 0 && (
                          <span className="text-stone-400">{stats.outOfScope} hors périmètre</span>
                        )}
                      </div>
                      <div className="h-1.5 bg-stone-100 rounded-full overflow-hidden">
                        <div className={`h-full rounded-full ${stats.blockingAllLifted ? 'bg-emerald-500' : 'bg-amber-500'}`} style={{ width: `${liftedPct}%` }} />
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-stone-400">Sans réserve bloquante</p>
                  )}
                </Link>
              )
            })}
          </div>
        )}
      </div>

      <section className="space-y-3" aria-labelledby="project-doe-title">
        <div className="flex flex-wrap items-center gap-3 bg-white border border-stone-200 rounded-2xl px-4 py-3">
          <div className="flex flex-1 min-w-[220px] items-start gap-3">
            <span className="rounded-xl bg-indigo-100 p-2 text-indigo-700">
              <FileArchive className="w-4 h-4" />
            </span>
            <div>
              <h3 id="project-doe-title" className="text-sm font-bold text-stone-900">Dossiers d’exécution liés</h3>
              <p className="mt-0.5 text-xs text-stone-500">
                {dossiers?.length
                  ? `${dossiers.length} dossier${dossiers.length > 1 ? 's' : ''} d’exécution pour ce chantier`
                  : 'Inventaire, implantation, câblage, configuration et accès remis contre accusé.'}
              </p>
            </div>
          </div>
          {newDoeButton('inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-600')}
        </div>

        {dossiers === null ? (
          <div className="text-center py-8 bg-white border border-stone-200 rounded-xl"><Loader2 className="w-5 h-5 animate-spin mx-auto text-stone-400" /></div>
        ) : dossierError ? (
          <div className="text-center py-8 bg-white border border-stone-200 rounded-xl text-stone-500">
            <AlertCircle className="w-8 h-8 mx-auto mb-2 opacity-30" />
            <p className="text-sm">{dossierError}</p>
            <button onClick={load} className="mt-2 text-xs font-medium text-blue-600 hover:underline">Réessayer</button>
          </div>
        ) : dossiers.length === 0 ? (
          <div className="text-center py-10 bg-white border border-dashed border-stone-300 rounded-xl text-stone-500">
            <FileArchive className="w-9 h-9 mx-auto mb-2 opacity-30" />
            <p className="text-sm font-medium text-stone-700">Aucun DOE pour ce chantier</p>
            <p className="mt-1 text-xs">Le dossier d’exécution documente l’installation telle que construite et ses accès confidentiels.</p>
            {newDoeButton('mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-600')}
          </div>
        ) : (
          <div className="space-y-3">
            {dossiers.map(dossier => {
              const status = DOE_STATUS_META[dossier.status] || { label: dossier.status, chip: 'bg-stone-100 text-stone-600' }
              const equipmentCount = dossierEquipmentCount(dossier)
              return (
                <Link
                  key={dossier._id}
                  href={`/admin/doe/${dossier._id}`}
                  className="block bg-white border border-stone-200 rounded-2xl p-4 hover:border-indigo-300 hover:shadow-sm transition group"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-stone-900">{dossier.numero}</span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700">v{dossier.version || '1.0'}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${status.chip}`}>{status.label}</span>
                    <span className="ml-auto flex items-center gap-1 text-xs text-stone-400">
                      {dossier.deliveredAt ? `Remis le ${fd(dossier.deliveredAt)}` : 'Non remis'}
                      <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-indigo-500 transition" />
                    </span>
                  </div>
                  {dossier.title && <p className="mt-1 text-sm text-stone-600 truncate">{dossier.title}</p>}
                  <p className="mt-2 text-xs text-stone-400">
                    {equipmentCount} équipement{equipmentCount > 1 ? 's' : ''} · {(dossier.implantation || []).length} point{(dossier.implantation || []).length > 1 ? 's' : ''} · {(dossier.access || []).length} accès confidentiel{(dossier.access || []).length > 1 ? 's' : ''}
                  </p>
                </Link>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
