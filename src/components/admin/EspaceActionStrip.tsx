'use client'

// Strip « À traiter » partagé — les actions de la file transversale
// (/api/admin/action-queue) filtrées pour un espace. Extrait de la vue
// d'ensemble corporate pour les landings marketplace et xeuy.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import type { ActionQueueItem } from '@/lib/admin/action-queue'

export default function EspaceActionStrip({ espace }: { espace: string }) {
  const [actions, setActions] = useState<ActionQueueItem[]>([])

  useEffect(() => {
    let cancelled = false
    fetch('/api/admin/action-queue', { credentials: 'include' })
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (cancelled || !Array.isArray(data?.items)) return
        setActions(data.items.filter((a: { espace: string }) => a.espace === espace))
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [espace])

  if (actions.length === 0) return null

  return (
    <div className="bg-white rounded-xl border border-stone-200 divide-y divide-stone-100 mb-6">
      <div className="px-4 pt-3 pb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">
        À traiter
      </div>
      {actions.map(action => (
        <Link
          key={action.id}
          href={action.href}
          className="flex items-center gap-3 px-4 py-2.5 hover:bg-stone-50 transition-colors group"
        >
          <span className={`inline-flex items-center justify-center min-w-6 h-6 px-1.5 rounded-lg text-xs font-bold tabular-nums ${
            action.tone === 'urgent' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'
          }`}>
            {action.count}
          </span>
          <span className="flex-1 text-sm text-stone-700 truncate">
            {action.label}
          </span>
          <ArrowRight className="h-4 w-4 text-stone-300 group-hover:text-emerald-600 transition-colors shrink-0" />
        </Link>
      ))}
    </div>
  )
}
