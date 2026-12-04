'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import {
  AlertCircle,
  Building2,
  Calendar,
  CheckCircle,
  ChevronRight,
  ClipboardCheck,
  FileText,
  Loader2,
  MapPin,
  MessageSquare,
  Paperclip,
  ShieldCheck,
  Users,
} from 'lucide-react'
import {
  CARD,
  DetailHeader,
  EmptyState,
  INPUT,
  InfoRow,
  Panel,
  Pill,
  ProgressBar,
  StatusBadge,
  TONE,
  fmtDate,
  fmtDateTime,
} from '@/components/portal-ui'
import {
  acceptanceDecision,
  acceptanceStatus,
  acknowledgementStatus,
  directionLabel,
  reservePerimeter,
  reservePosition,
  reserveStatus,
  type AcceptanceReportDetail,
  type AcceptanceReserveView,
  type AcknowledgementView,
} from '../acceptance-shared'

const RESERVE_STEPS = [
  { id: 'open', label: 'Ouverte' },
  { id: 'in_progress', label: 'En cours' },
  { id: 'lifted', label: 'Levée' },
] as const

function ReserveSteps({ status }: { status: AcceptanceReserveView['status'] }) {
  const rank = status === 'open' ? 0 : status === 'in_progress' ? 1 : status === 'lifted' ? 2 : -1
  return (
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2" aria-label={`Avancement de la réserve : ${reserveStatus[status]?.label || status}`}>
      {RESERVE_STEPS.map((step, index) => {
        const done = rank >= 0 && index < rank
        const current = rank >= 0 && index === rank
        const def = reserveStatus[step.id]
        return (
          <div key={step.id} className="flex items-center gap-1.5">
            {index > 0 && <ChevronRight className="h-3 w-3 text-stone-300" />}
            <Pill
              color={done ? TONE.emerald : current ? def.color : TONE.neutral}
              icon={done ? CheckCircle : def.icon}
            >
              {step.label}
            </Pill>
          </div>
        )
      })}
    </div>
  )
}

function ReserveCard({ reserve, index }: { reserve: AcceptanceReserveView; index: number }) {
  return (
    <article className={`${CARD} p-4 sm:p-5 space-y-4`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-stone-400">Réserve {index + 1}</span>
            {reserve.system && <Pill color={TONE.stone}>{reserve.system}</Pill>}
          </div>
          <p className="mt-2 text-sm font-medium leading-6 text-stone-900">{reserve.description}</p>
        </div>
        <StatusBadge status={reserve.status} map={reserveStatus} fallback="open" className="flex-shrink-0" />
      </div>

      <div className="flex flex-wrap gap-2">
        <StatusBadge status={reserve.perimeter} map={reservePerimeter} />
        <StatusBadge status={reserve.position} map={reservePosition} />
      </div>

      {reserve.positionNote && (
        <div className="rounded-xl border border-stone-200 bg-stone-50 px-4 py-3">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-stone-400">
            <MessageSquare className="h-3.5 w-3.5" /> Position d&apos;IT Vision
          </p>
          <p className="mt-1.5 whitespace-pre-line text-sm text-stone-700">{reserve.positionNote}</p>
        </div>
      )}

      {(reserve.commitment || reserve.dueDate) && (
        <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 px-4 py-3">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" /> Engagement d&apos;IT Vision
          </p>
          {reserve.commitment && <p className="mt-1.5 whitespace-pre-line text-sm text-emerald-950">{reserve.commitment}</p>}
          {reserve.dueDate && (
            <p className="mt-1 flex items-center gap-1 text-xs text-emerald-800">
              <Calendar className="h-3.5 w-3.5" /> Échéance : {fmtDate(reserve.dueDate)}
            </p>
          )}
        </div>
      )}

      <div className="border-t border-stone-100 pt-3">
        {reserve.status === 'dropped' ? (
          <Pill color={TONE.neutral}>Réserve abandonnée — elle ne bloque plus la réception</Pill>
        ) : (
          <ReserveSteps status={reserve.status} />
        )}
        {(reserve.liftedAt || reserve.liftNote) && (
          <div className="mt-3 rounded-xl border border-emerald-100 bg-emerald-50/50 px-3 py-2.5 text-sm text-emerald-900">
            {reserve.liftedAt && <p className="text-xs font-semibold text-emerald-700">Levée le {fmtDate(reserve.liftedAt)}</p>}
            {reserve.liftNote && <p className="mt-0.5 whitespace-pre-line">{reserve.liftNote}</p>}
          </div>
        )}
      </div>
    </article>
  )
}

function AcknowledgementPanel({
  reportId,
  acknowledgement,
  archived,
  canAck,
  onUpdate,
}: {
  reportId: string
  acknowledgement: AcknowledgementView
  archived: boolean
  canAck: boolean
  onUpdate: (ack: AcknowledgementView) => void
}) {
  const [contestOpen, setContestOpen] = useState(false)
  const [comment, setComment] = useState('')
  const [submitting, setSubmitting] = useState<'acknowledge' | 'contest' | null>(null)
  const [error, setError] = useState('')

  async function submit(action: 'acknowledge' | 'contest') {
    setSubmitting(action)
    setError('')
    const trimmedComment = action === 'contest' ? comment.trim() : ''
    try {
      const res = await fetch(`/api/client-enterprise/acceptance-reports/${reportId}/ack`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...(trimmedComment ? { comment: trimmedComment } : {}) }),
      })
      const data = await res.json().catch(() => ({})) as { acknowledgement?: AcknowledgementView; error?: string }
      if (!res.ok) throw new Error(data.error || 'Votre réponse n’a pas pu être enregistrée.')
      onUpdate(data.acknowledgement || {
        status: action === 'acknowledge' ? 'acknowledged' : 'contested',
        at: new Date().toISOString(),
        ...(trimmedComment ? { comment: trimmedComment } : {}),
      })
      setContestOpen(false)
      setComment('')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Votre réponse n’a pas pu être enregistrée.')
    } finally {
      setSubmitting(null)
    }
  }

  if (acknowledgement.status !== 'pending') {
    const contested = acknowledgement.status === 'contested'
    return (
      <section className={`rounded-2xl border p-4 sm:p-5 ${contested ? 'border-red-200 bg-red-50/60' : 'border-emerald-200 bg-emerald-50/60'}`}>
        <div className="flex items-start gap-3">
          <span className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl ${contested ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>
            {contested ? <AlertCircle className="h-5 w-5" /> : <CheckCircle className="h-5 w-5" />}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-stone-900">
              {contested ? 'Vous avez contesté ce PV' : 'Vous avez accusé réception de ce PV'}
            </h2>
            <p className="mt-0.5 text-xs text-stone-500">{fmtDateTime(acknowledgement.at)}</p>
            {acknowledgement.comment && (
              <p className="mt-2 whitespace-pre-line rounded-xl bg-white/80 px-3 py-2 text-sm text-stone-700 ring-1 ring-stone-200/70">{acknowledgement.comment}</p>
            )}
          </div>
        </div>
      </section>
    )
  }

  return (
    <section className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-amber-950">
            <ClipboardCheck className="h-4 w-4" /> Votre accusé de réception
          </h2>
          <p className="mt-1 text-sm text-amber-900">
            Accusez réception du PV publié, ou contestez-le en précisant les points concernés.
          </p>
          {!canAck && (
            <p className="mt-2 text-xs text-amber-800">
              Cette action requiert le droit « Valider les interventions et réceptionner les travaux », accordé par un administrateur de votre espace.
            </p>
          )}
          {archived && <p className="mt-2 text-xs font-medium text-stone-500">Ce PV est archivé : il ne peut plus recevoir de réponse.</p>}
        </div>
        {canAck && !archived && (
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-shrink-0">
            <button
              type="button"
              onClick={() => void submit('acknowledge')}
              disabled={submitting !== null}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-emerald-800 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-900 disabled:opacity-60"
            >
              {submitting === 'acknowledge' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Accuser réception
            </button>
            <button
              type="button"
              onClick={() => setContestOpen(open => !open)}
              aria-expanded={contestOpen}
              disabled={submitting !== null}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-red-200 bg-white px-4 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:opacity-60"
            >
              Contester
            </button>
          </div>
        )}
      </div>

      {canAck && !archived && contestOpen && (
        <form
          className="mt-4 space-y-3 border-t border-amber-200/70 pt-4"
          onSubmit={event => {
            event.preventDefault()
            void submit('contest')
          }}
        >
          <div>
            <label htmlFor="contest-comment" className="mb-1.5 block text-xs font-medium text-amber-950">
              Commentaire de contestation (facultatif)
            </label>
            <textarea
              id="contest-comment"
              rows={3}
              maxLength={2000}
              value={comment}
              onChange={event => setComment(event.target.value)}
              placeholder="Précisez les réserves ou mentions que vous contestez…"
              className={`${INPUT} resize-none border-amber-200 bg-white`}
            />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setContestOpen(false)}
              disabled={submitting !== null}
              className="inline-flex items-center justify-center rounded-full border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-50 disabled:opacity-60"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={submitting !== null}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60"
            >
              {submitting === 'contest' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Envoyer la contestation
            </button>
          </div>
        </form>
      )}

      {!contestOpen && error && <p className="mt-3 text-sm text-red-600">{error}</p>}
    </section>
  )
}

export default function ReceptionDetail({ canRead, canAck }: { canRead: boolean; canAck: boolean }) {
  const { id } = useParams() as { id: string }
  const [report, setReport] = useState<AcceptanceReportDetail | null>(null)
  const [loading, setLoading] = useState(canRead)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!canRead) return
    let cancelled = false
    fetch(`/api/client-enterprise/acceptance-reports/${id}`, { credentials: 'include' })
      .then(async res => {
        const data = await res.json().catch(() => ({})) as { report?: AcceptanceReportDetail; error?: string }
        if (!res.ok) throw new Error(data.error || 'Impossible de charger le PV de réception.')
        return data
      })
      .then(data => {
        if (cancelled) return
        if (!data.report) throw new Error('PV de réception introuvable.')
        setReport(data.report)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(err instanceof Error ? err.message : 'Impossible de charger le PV de réception.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [id, canRead])

  if (!canRead) {
    return (
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-6 lg:py-10">
        <EmptyState
          icon={ClipboardCheck}
          title="Consultation non autorisée"
          message="La consultation des PV de réception requiert le droit « Consulter les rapports » ou « Valider les interventions et réceptionner les travaux »."
          action={<Link href="/portail-entreprise/receptions" className="text-sm font-semibold text-emerald-800 hover:text-emerald-950">Retour aux réceptions</Link>}
        />
      </div>
    )
  }

  if (loading) {
    return <div className="flex h-64 items-center justify-center p-6"><Loader2 className="h-6 w-6 animate-spin text-stone-300" /></div>
  }

  if (error || !report) {
    return (
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-6 lg:py-10">
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <AlertCircle className="mx-auto mb-2 h-8 w-8 text-red-500" />
          <p className="text-sm text-red-700">{error || 'PV de réception introuvable.'}</p>
          <Link href="/portail-entreprise/receptions" className="mt-4 inline-flex text-sm font-semibold text-emerald-800 hover:text-emerald-950">
            Retour aux réceptions
          </Link>
        </div>
      </div>
    )
  }

  const stats = report.stats
  const blockingReserveCount = stats.blockingTotal

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-6 lg:py-10 space-y-6">
      <DetailHeader
        back={{ href: '/portail-entreprise/receptions', label: 'Réceptions' }}
        icon={ClipboardCheck}
        title={report.title || `PV ${report.numero}`}
        badges={
          <>
            <StatusBadge status={report.decision} map={acceptanceDecision} fallback="provisional" />
            <StatusBadge status={report.status} map={acceptanceStatus} fallback="responded" />
            <StatusBadge status={report.clientAcknowledgement.status} map={acknowledgementStatus} fallback="pending" />
          </>
        }
        meta={<><span className="font-mono">{report.numero}</span> · {directionLabel(report.direction)} · réunion du {fmtDate(report.meetingDate)}</>}
      />

      <AcknowledgementPanel
        reportId={report._id}
        acknowledgement={report.clientAcknowledgement}
        archived={report.status === 'archived'}
        canAck={canAck}
        onUpdate={ack => setReport(current => current ? { ...current, clientAcknowledgement: ack } : current)}
      />

      {report.liftVisitDate && (
        <div className="flex items-start gap-3 rounded-2xl border border-sky-200 bg-sky-50/70 px-4 py-3">
          <Calendar className="mt-0.5 h-5 w-5 flex-shrink-0 text-sky-700" />
          <div>
            <p className="text-sm font-semibold text-sky-950">Contre-visite de levée des réserves</p>
            <p className="text-sm text-sky-800">Planifiée le {fmtDate(report.liftVisitDate)}.</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className={`${CARD} p-5`}>
          <p className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-stone-400">
            <MapPin className="h-3.5 w-3.5 text-emerald-700" /> Site
          </p>
          <p className="text-sm font-semibold text-stone-900">{report.site.name || '—'}</p>
          {report.site.address && <p className="mt-1 text-sm text-stone-600">{report.site.address}</p>}
        </div>
        <div className={`${CARD} p-5`}>
          <p className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-stone-400">
            <Calendar className="h-3.5 w-3.5 text-emerald-700" /> Réunion
          </p>
          <div className="space-y-2">
            <InfoRow label="Date" value={fmtDate(report.meetingDate)} />
            <InfoRow label="Sens" value={directionLabel(report.direction)} />
            {report.definitiveAt && <InfoRow label="Définitive le" value={fmtDate(report.definitiveAt)} />}
          </div>
        </div>
        <div className={`${CARD} p-5`}>
          <p className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-stone-400">
            <ClipboardCheck className="h-3.5 w-3.5 text-emerald-700" /> Avancement
          </p>
          {blockingReserveCount > 0 ? (
            <>
              <div className="flex items-center justify-between text-sm">
                <span className="text-stone-500">Réserves bloquantes levées</span>
                <span className="font-bold tabular-nums text-stone-900">{stats.blockingLifted}/{stats.blockingTotal}</span>
              </div>
              <ProgressBar value={(stats.blockingLifted / stats.blockingTotal) * 100} className="mt-2" />
              <p className="mt-2 text-xs text-stone-400">
                {Math.max(0, stats.blockingTotal - stats.blockingLifted)} bloquante{Math.max(0, stats.blockingTotal - stats.blockingLifted) > 1 ? 's' : ''} à lever · {stats.pendingPosition} position{stats.pendingPosition > 1 ? 's' : ''} en préparation
              </p>
            </>
          ) : (
            <p className="text-sm text-stone-500">Aucune réserve bloquante sur ce PV.</p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,360px)]">
        <Panel title="Systèmes réceptionnés" icon={ClipboardCheck}>
          {report.systems.length === 0 ? (
            <p className="px-4 py-6 text-sm text-stone-400 sm:px-5">Aucun inventaire détaillé sur ce PV.</p>
          ) : (
            <ul className="divide-y divide-stone-100">
              {report.systems.map((system, index) => (
                <li key={`${system.label}-${index}`} className="px-4 py-4 sm:px-5">
                  <p className="text-sm font-semibold text-stone-900">{system.label || `Système ${index + 1}`}</p>
                  {system.inventory && <p className="mt-1 whitespace-pre-line text-sm leading-6 text-stone-600">{system.inventory}</p>}
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <div className="space-y-4">
          <Panel title="Client" icon={Building2}>
            <div className="px-4 py-4 sm:px-5">
              <p className="text-sm font-semibold text-stone-900">{report.client.name || '—'}</p>
              {report.client.address && <p className="mt-1 text-sm text-stone-600">{report.client.address}</p>}
              {(report.client.email || report.client.phone) && (
                <p className="mt-1 text-xs text-stone-400">{[report.client.email, report.client.phone].filter(Boolean).join(' · ')}</p>
              )}
            </div>
          </Panel>

          {report.attendees.length > 0 && (
            <Panel title="Participants" icon={Users}>
              <ul className="divide-y divide-stone-100">
                {report.attendees.map((attendee, index) => (
                  <li key={`${attendee.name}-${index}`} className="px-4 py-3 sm:px-5">
                    <p className="text-sm font-medium text-stone-900">{attendee.name}</p>
                    <p className="text-xs text-stone-500">{[attendee.organization, attendee.role].filter(Boolean).join(' · ')}</p>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {report.attachments.length > 0 && (
            <Panel title={`Pièces jointes (${report.attachments.length})`} icon={Paperclip}>
              <ul className="divide-y divide-stone-100">
                {report.attachments.map((attachment, index) => (
                  <li key={`${attachment.url}-${index}`}>
                    <a
                      href={attachment.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-emerald-50/40 sm:px-5"
                    >
                      <FileText className="h-4 w-4 flex-shrink-0 text-stone-400" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-stone-900">{attachment.name}</span>
                        {attachment.uploadedAt && <span className="text-xs text-stone-400">{fmtDate(attachment.uploadedAt)}</span>}
                      </span>
                      <ChevronRight className="h-4 w-4 flex-shrink-0 text-stone-300" />
                    </a>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>

      <section className="space-y-4">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-brand text-xl font-bold tracking-tight text-stone-900">Réserves</h2>
            <p className="text-sm text-stone-500">
              {report.reserves.length === 0
                ? 'Aucune réserve consignée sur ce PV.'
                : stats.blockingTotal > 0
                  ? `${report.reserves.length} point${report.reserves.length > 1 ? 's' : ''} consigné${report.reserves.length > 1 ? 's' : ''} · ${stats.blockingLifted}/${stats.blockingTotal} bloquante${stats.blockingLifted > 1 ? 's' : ''} levée${stats.blockingLifted > 1 ? 's' : ''}`
                  : `${report.reserves.length} point${report.reserves.length > 1 ? 's' : ''} consigné${report.reserves.length > 1 ? 's' : ''} · aucune réserve bloquante`}
            </p>
          </div>
          {stats.outOfScope > 0 && <Pill color={TONE.sky}>{stats.outOfScope} travaux complémentaires</Pill>}
        </div>

        {report.reserves.length === 0 ? (
          <EmptyState
            icon={CheckCircle}
            title="Aucune réserve"
            message="La réception a été constatée sans point à reprendre sur ce PV."
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {report.reserves.map((reserve, index) => (
              <ReserveCard key={reserve._id || index} reserve={reserve} index={index} />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
