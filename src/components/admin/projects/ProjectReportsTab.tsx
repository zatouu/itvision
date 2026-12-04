'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertCircle, Calendar, ClipboardList, User, Loader2 } from 'lucide-react'
import { readJsonResponse } from '@/lib/http/read-json'
import { REPORT_STATUS, TYPE_LABELS, shortDate } from '@/components/tech/tech-ui'

/**
 * Onglet « Rapports » de la fiche projet : les rapports de maintenance rédigés
 * sur le chantier, quel que soit leur état de validation. Chargé à l'activation
 * de l'onglet ; la relecture se fait dans /admin/rapports.
 */

interface ReportRow {
  _id: string
  reportId: string
  interventionType?: string
  interventionDate?: string
  site?: string
  status: string
  technicianId?: { _id?: string; name?: string; email?: string } | string | null
  publishedToClient?: boolean
}

function technicianName(t: ReportRow['technicianId']): string {
  if (!t) return '—'
  if (typeof t === 'object' && t.name) return t.name
  return '—'
}

export default function ProjectReportsTab({ projectId }: { projectId: string }) {
  const [reports, setReports] = useState<ReportRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      const res = await fetch(`/api/admin/reports/validate?status=all&projectId=${projectId}&limit=100`, { credentials: 'include', cache: 'no-store' })
      const data = await readJsonResponse(res)
      if (!res.ok) throw new Error(data?.error || 'Chargement impossible')
      setReports(data.reports || [])
    } catch (e: any) {
      setError(e?.message || 'Chargement impossible')
      setReports([])
    }
  }, [projectId])

  useEffect(() => { load() }, [load])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 bg-white border border-stone-200 rounded-2xl px-4 py-3">
        <p className="flex-1 min-w-[200px] text-sm text-stone-600">
          {reports?.length
            ? `${reports.length} rapport${reports.length > 1 ? 's' : ''} de maintenance sur ce chantier`
            : 'Rapports de maintenance rédigés par les techniciens sur ce chantier.'}
        </p>
        <Link href="/admin/rapports" className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50">
          <ClipboardList className="w-4 h-4" />
          Validation des rapports
        </Link>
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
          <ClipboardList className="w-10 h-10 mx-auto mb-2 opacity-30" />
          <p className="text-sm font-medium text-stone-700">Aucun rapport de maintenance pour ce chantier</p>
          <p className="mt-1 text-xs">Les rapports rattachés aux interventions de ce projet apparaîtront ici après rédaction par le technicien.</p>
        </div>
      ) : (
        <div className="bg-white border border-stone-200 rounded-2xl divide-y divide-stone-100">
          {reports.map(r => {
            const status = REPORT_STATUS[r.status] || { label: r.status, chip: 'bg-stone-100 text-stone-600' }
            return (
              <div key={r._id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-semibold text-stone-700">{r.reportId}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${status.chip}`}>{status.label}</span>
                    {r.interventionType && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-stone-100 text-stone-500">
                        {TYPE_LABELS[r.interventionType] || r.interventionType}
                      </span>
                    )}
                  </div>
                  {r.site && <p className="mt-0.5 text-sm text-stone-600 truncate">{r.site}</p>}
                </div>
                <div className="flex items-center gap-4 text-xs text-stone-500 flex-shrink-0">
                  <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" />{shortDate(r.interventionDate) || '—'}</span>
                  <span className="flex items-center gap-1"><User className="w-3.5 h-3.5" />{technicianName(r.technicianId)}</span>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
