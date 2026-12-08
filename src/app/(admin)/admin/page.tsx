'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import HubHero from '@/components/admin/hub/HubHero'
import ForYouFeed from '@/components/admin/hub/ForYouFeed'
import EspaceGrid from '@/components/admin/hub/EspaceGrid'
import { ADMIN_ESPACES, filterEspacesByRole } from '@/lib/admin/nav'
import type { ActionQueueItem } from '@/lib/admin/action-queue'

/**
 * Hub admin — porte d'entrée des 3 domaines.
 * Hero pin compact + file « Pour vous » + cartes espaces.
 * Les KPIs denses de l'ancien dashboard vivent dans les espaces
 * (corporate → /admin/corporate) : ici on oriente et on priorise.
 */
export default function AdminHub() {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [firstName, setFirstName] = useState<string | null>(null)
  const [role, setRole] = useState<string | null>(null)
  const [queues, setQueues] = useState<ActionQueueItem[] | null>(null)
  const [queueTotal, setQueueTotal] = useState<number | null>(null)

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const response = await fetch('/api/auth/login', { credentials: 'include' })
        if (!response.ok) {
          router.push('/login')
          return
        }
        const data = await response.json().catch(() => null)
        const name = String(data?.user?.name || '').trim()
        setFirstName(name ? name.split(' ')[0] : null)
        setRole(String(data?.user?.role || '').toUpperCase() || null)
      } catch {
        router.push('/login')
      } finally {
        setLoading(false)
      }
    }
    checkAuth()
  }, [router])

  useEffect(() => {
    if (loading) return
    fetch('/api/admin/action-queue', { credentials: 'include' })
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (data?.success) {
          setQueues(data.queues || [])
          setQueueTotal(typeof data.total === 'number' ? data.total : 0)
        } else {
          setQueues([])
          setQueueTotal(0)
        }
      })
      .catch(() => {
        setQueues([])
        setQueueTotal(0)
      })
  }, [loading])

  const espaces = useMemo(() => filterEspacesByRole(ADMIN_ESPACES, role), [role])

  const espaceLabels = useMemo(() => {
    const map: Record<string, string> = {}
    for (const espace of ADMIN_ESPACES) map[espace.id] = espace.label
    return map
  }, [])

  const countsByEspace = useMemo(() => {
    const map: Record<string, number> = {}
    for (const queue of queues || []) {
      map[queue.espace] = (map[queue.espace] || 0) + queue.count
    }
    return map
  }, [queues])

  const espacesConcerned = useMemo(
    () => Object.values(countsByEspace).filter(count => count > 0).length,
    [countsByEspace]
  )

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-[3px] border-[var(--adm-pin-800)] border-t-transparent" />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-4 py-6 sm:px-6 lg:py-8">
      <HubHero firstName={firstName} totalPending={queueTotal} espacesConcerned={espacesConcerned} />
      <ForYouFeed queues={queues} loading={queues === null} espaceLabels={espaceLabels} />
      <EspaceGrid espaces={espaces} role={role} countsByEspace={countsByEspace} />
    </div>
  )
}
