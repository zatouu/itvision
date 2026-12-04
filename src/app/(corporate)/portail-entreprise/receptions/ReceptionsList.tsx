'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  AlertCircle,
  Calendar,
  ChevronRight,
  ClipboardCheck,
  MapPin,
} from 'lucide-react'
import {
  BackLink,
  CARD,
  EmptyState,
  KpiStrip,
  PageHeader,
  Pill,
  ProgressBar,
  Skeleton,
  StatusBadge,
  TONE,
  fmtDate,
} from '@/components/portal-ui'
import {
  acceptanceDecision,
  acceptanceStatus,
  acknowledgementStatus,
  directionLabel,
  type AcceptanceReportSummary,
} from './acceptance-shared'

export default function ReceptionsList({ canRead }: { canRead: boolean }) {
  const [reports, setReports] = useState<AcceptanceReportSummary[]>([])
  const [loading, setLoading] = useState(canRead)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!canRead) return
    let cancelled = false
    fetch('/api/client-enterprise/acceptance-reports', { credentials: 'include' })
      .then(async res => {
        const data = await res.json().catch(() => ({})) as { reports?: AcceptanceReportSummary[]; error?: string }
        if (!res.ok) throw new Error(data.error || 'Impossible de charger les PV de réception.')
        return data
      })
      .then(data => {
        if (cancelled) return
        setReports(Array.isArray(data.reports) ? data.reports : [])
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(err instanceof Error ? err.message : 'Impossible de charger les PV de réception.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [canRead])

  const pendingAck = reports.filter(r => r.clientAcknowledgement.status === 'pending').length
  const openReserves = reports.reduce((sum, r) => sum + Math.max(0, r.stats.blockingTotal - r.stats.blockingLifted), 0)
  const liftedReserves = reports.reduce((sum, r) => sum + r.stats.blockingLifted, 0)

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-6 lg:py-10 space-y-6">
      <PageHeader
        icon={ClipboardCheck}
        eyebrow="Projets"
        title="Réceptions"
        subtitle={!canRead ? 'Accès contrôlé par les droits de votre espace' : loading ? 'Chargement…' : `${reports.length} PV publié${reports.length > 1 ? 's' : ''}${pendingAck ? ` · ${pendingAck} en attente de votre avis` : ''}`}
      >
        <BackLink />
      </PageHeader>

      {!canRead && (
        <EmptyState
          soft
          title="Consultation non autorisée"
          message="La consultation des PV de réception requiert le droit « Consulter les rapports » ou « Valider les interventions et réceptionner les travaux ». Un administrateur de votre espace peut vous l'accorder."
        />
      )}

      {canRead && error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          {error}
        </div>
      )}

      {canRead && loading && (
        <div className={`${CARD} divide-y divide-stone-100`}>
          {[0, 1, 2].map(i => (
            <div key={i} className="flex items-center gap-3 px-4 sm:px-5 py-4">
              <Skeleton className="w-10 h-10 rounded-xl" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-2/5" />
                <Skeleton className="h-3 w-3/5" />
              </div>
              <Skeleton className="h-5 w-24" />
            </div>
          ))}
        </div>
      )}

      {canRead && !loading && !error && reports.length > 0 && (
        <KpiStrip cols={3} items={[
          { label: 'PV publiés', value: reports.length, valueClassName: 'text-stone-900' },
          { label: 'En attente de votre avis', value: pendingAck, valueClassName: pendingAck ? 'text-amber-600' : 'text-stone-400' },
          { label: 'Réserves à lever', value: openReserves, sub: `${liftedReserves} déjà levée${liftedReserves > 1 ? 's' : ''}`, valueClassName: openReserves ? 'text-orange-600' : 'text-emerald-700' },
        ]} />
      )}

      {canRead && !loading && !error && reports.length === 0 && (
        <EmptyState
          icon={ClipboardCheck}
          title="Aucun PV de réception publié"
          message="Les procès-verbaux publiés par IT Vision apparaîtront ici, avec la position sur chaque réserve et leur avancement."
        />
      )}

      {canRead && !loading && !error && reports.length > 0 && (
        <ul className={`divide-y divide-stone-100 overflow-hidden ${CARD}`}>
          {reports.map(report => {
            const stats = report.stats
            return (
              <li key={report._id}>
                <Link
                  href={`/portail-entreprise/receptions/${report._id}`}
                  className="block px-4 sm:px-5 py-4 transition-colors hover:bg-emerald-50/40 group"
                >
                  <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl border border-emerald-100 bg-emerald-50">
                        <ClipboardCheck className="h-5 w-5 text-emerald-700" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-mono text-sm font-bold text-stone-900 group-hover:text-emerald-800 transition-colors">{report.numero}</p>
                          <StatusBadge status={report.decision} map={acceptanceDecision} fallback="provisional" />
                          <StatusBadge status={report.status} map={acceptanceStatus} fallback="responded" />
                          <StatusBadge status={report.clientAcknowledgement.status} map={acknowledgementStatus} fallback="pending" />
                        </div>
                        {report.title && <p className="mt-1 truncate text-sm font-medium text-stone-700">{report.title}</p>}
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-500">
                          <span>{directionLabel(report.direction)}</span>
                          {(report.site.name || report.site.address) && (
                            <span className="flex min-w-0 items-center gap-1">
                              <MapPin className="h-3 w-3 flex-shrink-0" />
                              <span className="truncate">{[report.site.name, report.site.address].filter(Boolean).join(' · ')}</span>
                            </span>
                          )}
                          <span className="flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            {fmtDate(report.meetingDate)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 pl-12 md:pl-0">
                      {stats.blockingTotal > 0 ? (
                        <div className="min-w-[150px] flex-1 md:w-44 md:flex-none">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-medium text-stone-500">Réserves bloquantes levées</span>
                            <span className={`font-bold tabular-nums ${stats.blockingAllLifted ? 'text-emerald-700' : 'text-stone-700'}`}>{stats.blockingLifted}/{stats.blockingTotal}</span>
                          </div>
                          <ProgressBar value={(stats.blockingLifted / stats.blockingTotal) * 100} size="sm" className="mt-1.5" />
                        </div>
                      ) : (
                        <Pill color={TONE.neutral}>Aucune réserve bloquante</Pill>
                      )}
                      <ChevronRight className="h-4 w-4 flex-shrink-0 text-stone-300 transition-all group-hover:translate-x-0.5 group-hover:text-emerald-600" />
                    </div>
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
