'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertCircle, Calendar, User, Wrench, Loader2 } from 'lucide-react'
import { readJsonResponse } from '@/lib/http/read-json'
import { INTERVENTION_STATUS, TYPE_LABELS, shortDate } from '@/components/tech/tech-ui'

/**
 * Onglet « Interventions » de la fiche projet : toutes les interventions liées
 * au chantier (poses, dépannages, levées de réserves). Chargé à l'activation
 * de l'onglet ; la gestion opérationnelle reste dans le planning.
 */

interface InterventionRow {
  _id: string
  interventionNumber?: string
  title: string
  status: string
  typeIntervention?: string
  date?: string
  scheduledDate?: string
  scheduledTime?: string
  technicienId?: string
  technicianIds?: string[]
}

export default function ProjectInterventionsTab({ projectId }: { projectId: string }) {
  const [interventions, setInterventions] = useState<InterventionRow[] | null>(null)
  const [techNames, setTechNames] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      const [iRes, tRes] = await Promise.all([
        fetch(`/api/interventions?projectId=${projectId}&limit=100`, { credentials: 'include', cache: 'no-store' }),
        fetch('/api/technicians?limit=100', { credentials: 'include', cache: 'no-store' }),
      ])
      const iData = await readJsonResponse(iRes)
      if (!iRes.ok) throw new Error(iData?.error || 'Chargement impossible')
      setInterventions(iData.interventions || [])
      if (tRes.ok) {
        const tData = await readJsonResponse(tRes)
        const map: Record<string, string> = {}
        for (const t of tData.technicians || []) {
          if (t?._id && t?.name) map[String(t._id)] = t.name
        }
        setTechNames(map)
      }
    } catch (e: any) {
      setError(e?.message || 'Chargement impossible')
      setInterventions([])
    }
  }, [projectId])

  useEffect(() => { load() }, [load])

  const techLabel = (i: InterventionRow) => {
    const ids = [...new Set([i.technicienId, ...(i.technicianIds || [])].filter(Boolean).map(String))]
    if (!ids.length) return 'Non affectée'
    const first = techNames[ids[0]] || 'Technicien'
    return ids.length > 1 ? `${first} +${ids.length - 1}` : first
  }

  const dateLabel = (i: InterventionRow) => {
    if (i.scheduledDate) return shortDate(`${i.scheduledDate}T12:00:00`)
    return shortDate(i.date) || 'Sans date'
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 bg-white border border-stone-200 rounded-2xl px-4 py-3">
        <p className="flex-1 min-w-[200px] text-sm text-stone-600">
          {interventions?.length
            ? `${interventions.length} intervention${interventions.length > 1 ? 's' : ''} liée${interventions.length > 1 ? 's' : ''} à ce chantier`
            : 'Interventions du chantier : poses, dépannages et levées de réserves.'}
        </p>
        <Link href="/admin/planning" className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50">
          <Calendar className="w-4 h-4" />
          Ouvrir le planning
        </Link>
      </div>

      {interventions === null ? (
        <div className="text-center py-10"><Loader2 className="w-6 h-6 animate-spin mx-auto text-stone-400" /></div>
      ) : error ? (
        <div className="text-center py-10 bg-white border border-stone-200 rounded-xl text-stone-500">
          <AlertCircle className="w-10 h-10 mx-auto mb-2 opacity-30" />
          <p className="text-sm">{error}</p>
          <button onClick={load} className="mt-2 text-xs font-medium text-blue-600 hover:underline">Réessayer</button>
        </div>
      ) : interventions.length === 0 ? (
        <div className="text-center py-12 bg-white border border-stone-200 rounded-xl text-stone-500">
          <Wrench className="w-10 h-10 mx-auto mb-2 opacity-30" />
          <p className="text-sm font-medium text-stone-700">Aucune intervention liée à ce chantier</p>
          <p className="mt-1 text-xs">Les interventions créées avec ce projet en rattachement apparaîtront ici.</p>
        </div>
      ) : (
        <div className="bg-white border border-stone-200 rounded-2xl divide-y divide-stone-100">
          {interventions.map(i => {
            const status = INTERVENTION_STATUS[i.status] || INTERVENTION_STATUS.pending
            return (
              <div key={i._id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {i.interventionNumber && <span className="font-mono text-xs text-stone-400">{i.interventionNumber}</span>}
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${status.chip}`}>{status.label}</span>
                    {i.typeIntervention && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-stone-100 text-stone-500">
                        {TYPE_LABELS[i.typeIntervention] || i.typeIntervention}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-sm font-medium text-stone-900 truncate">{i.title}</p>
                </div>
                <div className="flex items-center gap-4 text-xs text-stone-500 flex-shrink-0">
                  <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" />{dateLabel(i)}{i.scheduledTime ? ` · ${i.scheduledTime}` : ''}</span>
                  <span className="flex items-center gap-1"><User className="w-3.5 h-3.5" />{techLabel(i)}</span>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
