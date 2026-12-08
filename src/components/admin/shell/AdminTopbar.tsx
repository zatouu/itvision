'use client'

import { useEffect, useMemo, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import Image from 'next/image'
import Link from 'next/link'
import { LogOut, Search, Menu, ChevronRight } from 'lucide-react'
import NotificationCenter from '@/components/NotificationCenter'
import { ADMIN_ESPACES, filterEspacesByRole, espaceForPath, labelForPath, type AdminNavItem } from '@/lib/admin/nav'
import { useDakarClock } from './useDakarClock'

type LeafEntry = { label: string; href: string; espace: string }

function collectLeaves(items: AdminNavItem[], espaceLabel: string, out: LeafEntry[]) {
  for (const item of items) {
    if (item.href) out.push({ label: item.label, href: item.href, espace: espaceLabel })
    if (item.children) collectLeaves(item.children, espaceLabel, out)
  }
}

export default function AdminTopbar({ onOpenNav }: { onOpenNav: () => void }) {
  const router = useRouter()
  const pathname = usePathname()
  const clock = useDakarClock()
  const [kOpen, setKOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)
  const [role, setRole] = useState<string | null>(null)

  useEffect(() => {
    fetch('/api/auth/login', { credentials: 'include' })
      .then(r => (r.ok ? r.json() : null))
      .then(d => setRole(String(d?.user?.role || '').toUpperCase() || null))
      .catch(() => {})
  }, [])

  const leaves = useMemo(() => {
    const out: LeafEntry[] = []
    for (const espace of filterEspacesByRole(ADMIN_ESPACES, role)) {
      collectLeaves(espace.items, espace.label, out)
    }
    return out
  }, [role])

  const filteredLeaves = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return leaves
    return leaves.filter(leaf =>
      leaf.label.toLowerCase().includes(q) || leaf.href.toLowerCase().includes(q) || leaf.espace.toLowerCase().includes(q)
    )
  }, [leaves, query])

  const espace = espaceForPath(pathname)
  const pageLabel = labelForPath(pathname)
  const isHub = pathname === '/admin'

  const handleLogout = async () => {
    if (loggingOut) return
    setLoggingOut(true)
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' })
    } catch {
      // Ignorer les erreurs réseau
    }
    router.replace('/login')
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setKOpen(prev => !prev)
      }
      if (e.key === 'Escape') setKOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const go = (href: string) => {
    setKOpen(false)
    setQuery('')
    router.push(href)
  }

  return (
    <header className="sticky top-0 z-40 h-16 w-full border-b border-[var(--adm-line)] bg-white/85 backdrop-blur">
      <div className="flex h-full items-center gap-3 px-4 lg:px-6">
        {/* Hamburger — ouvre le tiroir de navigation */}
        <button
          onClick={onOpenNav}
          className="adm-spring adm-press rounded-xl border border-[var(--adm-line)] bg-white p-2 text-[var(--adm-soft)] hover:bg-[var(--adm-bg)] hover:text-[var(--adm-ink)]"
          aria-label="Ouvrir la navigation"
        >
          <Menu className="h-5 w-5" />
        </button>

        {/* Logo + fil d'Ariane */}
        <Link href="/admin" className="flex items-center gap-2.5 min-w-0" aria-label="Accueil admin">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--adm-pin-900)]">
            <Image src="/Icone.png" alt="IT Vision" width={20} height={20} />
          </span>
          {!isHub && (
            <span className="hidden sm:flex items-center gap-1.5 text-sm min-w-0">
              <span className="font-semibold text-[var(--adm-ink)]">{espace?.label || 'Admin'}</span>
              {pageLabel && pageLabel !== espace?.label && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 text-[var(--adm-faint)]" />
                  <span className="truncate text-[var(--adm-soft)]">{pageLabel}</span>
                </>
              )}
            </span>
          )}
          {isHub && <span className="hidden sm:block text-sm font-semibold text-[var(--adm-ink)]">Administration</span>}
        </Link>

        {/* Horloge Dakar */}
        <div className="hidden md:flex items-center gap-1.5 rounded-full border border-[var(--adm-line)] bg-[var(--adm-bg)] px-3 py-1.5 text-xs font-medium text-[var(--adm-soft)] tabular-nums">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--adm-accent)]" />
          Dakar
          {clock.ready && (
            <span className="text-[var(--adm-ink)] font-semibold">
              {clock.time}
              <span className="text-[var(--adm-faint)]">:{clock.seconds}</span>
            </span>
          )}
        </div>

        {/* Recherche globale */}
        <div className="flex-1 max-w-xl mx-auto hidden sm:block">
          <button
            onClick={() => setKOpen(true)}
            className="adm-spring flex w-full items-center gap-2 rounded-xl border border-[var(--adm-line)] bg-white px-3 py-2 text-sm text-[var(--adm-faint)] hover:border-[var(--adm-faint)] hover:text-[var(--adm-soft)]"
            aria-label="Recherche globale (Ctrl+K)"
          >
            <Search className="h-4 w-4" />
            <span className="flex-1 text-left">Rechercher une page</span>
            <kbd className="rounded border border-[var(--adm-line)] bg-[var(--adm-bg)] px-1.5 py-0.5 text-xs">Ctrl K</kbd>
          </button>
        </div>

        <div className="flex items-center gap-2 ml-auto sm:ml-0">
          <button
            onClick={() => setKOpen(true)}
            className="sm:hidden rounded-xl border border-[var(--adm-line)] bg-white p-2 text-[var(--adm-soft)]"
            aria-label="Rechercher"
          >
            <Search className="h-4 w-4" />
          </button>
          <NotificationCenter />
          <button
            onClick={handleLogout}
            disabled={loggingOut}
            className="adm-spring inline-flex items-center gap-2 rounded-xl border border-[var(--adm-line)] px-3 py-2 text-sm text-[var(--adm-soft)] hover:bg-[var(--adm-bg)] disabled:opacity-50"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden lg:inline">{loggingOut ? 'Déconnexion…' : 'Déconnexion'}</span>
          </button>
        </div>
      </div>

      {/* Palette Ctrl+K */}
      {kOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 px-4 pt-20 sm:pt-28"
          onClick={e => {
            if (e.target === e.currentTarget) setKOpen(false)
          }}
        >
          <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-[var(--adm-line)] bg-white shadow-2xl">
            <div className="flex items-center gap-2 border-b border-[var(--adm-line)] px-4 py-3">
              <Search className="h-4 w-4 text-[var(--adm-faint)]" />
              <input
                autoFocus
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Aller à une page, un écran…"
                className="w-full text-sm text-[var(--adm-ink)] outline-none placeholder:text-[var(--adm-faint)]"
                onKeyDown={e => {
                  if (e.key === 'Escape') setKOpen(false)
                  if (e.key === 'Enter' && filteredLeaves.length > 0) go(filteredLeaves[0].href)
                }}
              />
            </div>
            <div className="max-h-80 overflow-y-auto p-2">
              {filteredLeaves.length === 0 && (
                <p className="px-3 py-6 text-center text-sm text-[var(--adm-faint)]">Aucune page ne correspond.</p>
              )}
              {filteredLeaves.slice(0, 30).map(leaf => (
                <button
                  key={leaf.href}
                  onClick={() => go(leaf.href)}
                  className="adm-spring flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm text-[var(--adm-ink)] hover:bg-[var(--adm-bg)]"
                >
                  <span>{leaf.label}</span>
                  <span className="text-xs text-[var(--adm-faint)]">{leaf.espace}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </header>
  )
}
