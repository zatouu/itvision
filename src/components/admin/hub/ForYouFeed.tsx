'use client'

import Link from 'next/link'
import { ChevronRight, CheckCircle2 } from 'lucide-react'
import type { ActionQueueItem } from '@/lib/admin/action-queue'

const TONE_CLASSES: Record<ActionQueueItem['tone'], string> = {
  urgent: 'bg-red-100 text-red-700',
  warning: 'bg-amber-100 text-amber-700',
  info: 'bg-blue-100 text-blue-700',
  default: 'bg-[var(--adm-bg)] text-[var(--adm-ink)]'
}

/**
 * « Pour vous » — la file d'actions en attente, cœur du hub.
 * Lignes denses (exigence : compacité), triées par volume décroissant.
 */
export default function ForYouFeed({
  queues,
  loading,
  espaceLabels
}: {
  queues: ActionQueueItem[] | null
  loading: boolean
  espaceLabels: Record<string, string>
}) {
  return (
    <section className="adm-card overflow-hidden">
      <header className="flex items-center justify-between border-b border-[var(--adm-line)] px-5 py-3.5">
        <h2 className="text-xs font-bold uppercase tracking-widest text-[var(--adm-soft)]">
          Pour vous
          {queues && queues.length > 0 && (
            <span className="ml-2 rounded-full bg-[var(--adm-pin-900)] px-2 py-0.5 text-[10px] font-bold text-white">
              {queues.reduce((sum, queue) => sum + queue.count, 0)}
            </span>
          )}
        </h2>
      </header>

      {loading && (
        <div className="divide-y divide-[var(--adm-line)]">
          {[0, 1, 2].map(i => (
            <div key={i} className="flex items-center gap-3 px-5 py-3.5">
              <span className="h-6 w-8 animate-pulse rounded-full bg-[var(--adm-bg)]" />
              <span className="h-4 flex-1 animate-pulse rounded bg-[var(--adm-bg)]" />
            </div>
          ))}
        </div>
      )}

      {!loading && (!queues || queues.length === 0) && (
        <div className="flex items-center gap-3 px-5 py-6 text-sm text-[var(--adm-soft)]">
          <CheckCircle2 className="h-5 w-5 text-[var(--adm-accent)]" />
          Rien en attente — les validations sont à jour.
        </div>
      )}

      {!loading && queues && queues.length > 0 && (
        <ul className="divide-y divide-[var(--adm-line)]">
          {queues.map(queue => (
            <li key={queue.id}>
              <Link
                href={queue.href}
                className="adm-spring group flex items-center gap-3 px-5 py-3 hover:bg-[var(--adm-bg)]"
              >
                <span className={`min-w-[2rem] rounded-full px-2 py-0.5 text-center text-xs font-bold tabular-nums ${TONE_CLASSES[queue.tone]}`}>
                  {queue.count}
                </span>
                <span className="min-w-0 flex-1 text-sm text-[var(--adm-ink)]">
                  <span className="block truncate sm:inline">{queue.label}</span>
                  <span className="ml-0 text-xs text-[var(--adm-faint)] sm:ml-2">{espaceLabels[queue.espace] || queue.espace}</span>
                </span>
                <ChevronRight className="h-4 w-4 flex-shrink-0 text-[var(--adm-faint)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--adm-soft)]" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
