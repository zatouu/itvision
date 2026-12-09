'use client'

import { useEffect, useMemo, useState } from 'react'
import { usePathname } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { AnimatePresence, motion } from 'framer-motion'
import { X, ChevronDown, ChevronRight, Search, Pin, PinOff } from 'lucide-react'
import {
  ADMIN_ESPACES,
  filterEspacesByRole,
  type AdminEspace,
  type AdminNavItem
} from '@/lib/admin/nav'

/**
 * Tiroir de navigation — remplace la sidebar permanente (décision chantier :
 * « on ne doit plus avoir de barres latérales qui ouvrent les options »).
 * Panneau pin sombre, espaces groupés par domaine, filtre instantané.
 */
export default function NavDrawer({ open, onClose, pinned = false, onTogglePin }: {
  open: boolean
  onClose: () => void
  /** Épinglé sur desktop : panneau fixe, pas d'overlay ni de fermeture. */
  pinned?: boolean
  onTogglePin?: () => void
}) {
  const pathname = usePathname()
  const [role, setRole] = useState<string | null>(null)
  const [filter, setFilter] = useState('')
  const [openMenus, setOpenMenus] = useState<string[]>([])

  useEffect(() => {
    fetch('/api/auth/login', { credentials: 'include' })
      .then(r => (r.ok ? r.json() : null))
      .then(d => setRole(String(d?.user?.role || '').toUpperCase() || null))
      .catch(() => {})
  }, [])

  const espaces = useMemo(() => filterEspacesByRole(ADMIN_ESPACES, role), [role])

  const isActive = (href?: string) => {
    if (!href) return false
    const path = href.split('?')[0]
    if (path === '/admin' || path === '/admin/marketplace' || path === '/admin/corporate') {
      return pathname === path
    }
    return pathname === path || pathname.startsWith(path + '/')
  }

  const itemHasActiveChild = (item: AdminNavItem): boolean => {
    if (isActive(item.href)) return true
    return (item.children || []).some(itemHasActiveChild)
  }

  // Auto-expansion du parent contenant la page active, à l'ouverture
  useEffect(() => {
    if (!open) return
    const parents: string[] = []
    for (const espace of espaces) {
      for (const item of espace.items) {
        if (item.children && itemHasActiveChild(item)) parents.push(item.id)
      }
    }
    setOpenMenus(prev => Array.from(new Set([...prev, ...parents])))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pathname])

  // Échap ferme le tiroir
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const toggleMenu = (id: string) => {
    setOpenMenus(prev => (prev.includes(id) ? prev.filter(m => m !== id) : [...prev, id]))
  }

  const q = filter.trim().toLowerCase()
  const matchesFilter = (item: AdminNavItem): boolean => {
    if (!q) return true
    if (item.label.toLowerCase().includes(q)) return true
    return (item.children || []).some(matchesFilter)
  }

  const renderLeaf = (item: AdminNavItem, depth: number) => (
    <Link
      key={item.id}
      href={item.href || '#'}
      onClick={onClose}
      className={`adm-drawer-item flex items-center gap-3 rounded-lg py-2 pr-3 text-sm ${
        isActive(item.href)
          ? 'bg-white/15 font-semibold text-white'
          : 'text-white/70 hover:bg-white/8 hover:text-white'
      }`}
      style={{ paddingLeft: `${12 + depth * 14}px` }}
    >
      <item.icon className={`h-4 w-4 flex-shrink-0 ${isActive(item.href) ? 'text-[var(--adm-accent)]' : ''}`} />
      <span className="truncate">{item.label}</span>
    </Link>
  )

  const renderItem = (item: AdminNavItem, depth: number) => {
    if (!matchesFilter(item)) return null
    if (!item.children) return renderLeaf(item, depth)

    const isOpen = q ? true : openMenus.includes(item.id)
    const active = itemHasActiveChild(item)
    return (
      <div key={item.id}>
        <button
          onClick={() => toggleMenu(item.id)}
          className={`adm-drawer-item flex w-full items-center justify-between rounded-lg py-2 pr-3 text-sm ${
            active ? 'font-semibold text-white' : 'text-white/70 hover:bg-white/8 hover:text-white'
          }`}
          style={{ paddingLeft: `${12 + depth * 14}px` }}
        >
          <span className="flex items-center gap-3 min-w-0">
            <item.icon className="h-4 w-4 flex-shrink-0" />
            <span className="truncate">{item.label}</span>
          </span>
          {isOpen ? <ChevronDown className="h-3.5 w-3.5 flex-shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 flex-shrink-0" />}
        </button>
        {isOpen && (
          <div className="mt-0.5 space-y-0.5 border-l border-white/10 ml-5 pl-1">
            {item.children!.map(child => renderItem(child, depth + 1))}
          </div>
        )}
      </div>
    )
  }

  const renderEspace = (espace: AdminEspace) => {
    const visibleItems = espace.items.filter(matchesFilter)
    if (visibleItems.length === 0) return null
    const hueClass = `adm-hue-${espace.hue}`
    return (
      <div key={espace.id} className={hueClass}>
        {/* En-tête d'espace — le regroupement par domaine doit être explicite */}
        <div className="flex items-center gap-2.5 px-3 pb-1.5 pt-5">
          <span className="adm-icon-chip" style={{ width: '1.75rem', height: '1.75rem', borderRadius: '0.5rem' }}>
            <espace.icon className="h-3.5 w-3.5" />
          </span>
          <span className="text-[11px] font-bold uppercase tracking-widest text-white/90">{espace.label}</span>
          <span className="ml-auto h-1 w-1 rounded-full" style={{ background: 'var(--hue-fg)' }} />
        </div>
        <div className="space-y-0.5">{visibleItems.map(item => renderItem(item, 0))}</div>
      </div>
    )
  }

  return (
    <AnimatePresence>
      {(open || pinned) && (
        <>
          {!pinned && (
          <motion.div
            className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            aria-hidden="true"
          />
          )}
          <motion.aside
            className="fixed inset-y-0 left-0 z-50 flex w-full max-w-[22rem] flex-col shadow-2xl"
            style={{
              // Vert émeraude clair en verre translucide (référence portail) :
              // le contenu de la page transparaît, flouté — pas un panneau opaque.
              background: 'linear-gradient(170deg, rgba(7, 112, 82, 0.78) 0%, rgba(5, 84, 62, 0.85) 55%, rgba(4, 68, 50, 0.9) 100%)',
              backdropFilter: 'blur(24px) saturate(1.5)',
              WebkitBackdropFilter: 'blur(24px) saturate(1.5)',
              borderRight: '1px solid rgba(255, 255, 255, 0.14)'
            }}
            initial={pinned ? false : { x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 300 }}
            role="dialog"
            aria-label="Navigation admin"
          >
            {/* En-tête */}
            <div className="flex items-center gap-3 border-b border-white/10 px-4 py-4">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10">
                <Image src="/Icone.png" alt="IT Vision" width={22} height={22} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-white">Administration</p>
                <p className="text-xs text-white/50">IT Vision — les 3 domaines</p>
              </div>
              {onTogglePin && (
                <button
                  onClick={onTogglePin}
                  className="adm-drawer-item hidden rounded-lg p-2 text-white/60 hover:bg-white/10 hover:text-white lg:inline-flex"
                  aria-label={pinned ? "Désépingler la navigation" : "Épingler la navigation"}
                  title={pinned ? "Désépingler le panneau" : "Épingler le panneau"}
                >
                  {pinned ? <PinOff className="h-4.5 w-4.5" /> : <Pin className="h-4.5 w-4.5" />}
                </button>
              )}
              {!pinned && (
              <button
                onClick={onClose}
                className="adm-drawer-item rounded-lg p-2 text-white/60 hover:bg-white/10 hover:text-white"
                aria-label="Fermer la navigation"
              >
                <X className="h-5 w-5" />
              </button>
              )}
            </div>

            {/* Filtre */}
            <div className="px-3 pt-3">
              <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2">
                <Search className="h-4 w-4 text-white/40" />
                <input
                  value={filter}
                  onChange={e => setFilter(e.target.value)}
                  placeholder="Filtrer les pages…"
                  className="w-full bg-transparent text-sm text-white outline-none placeholder:text-white/35"
                />
              </div>
            </div>

            {/* Espaces */}
            <nav className="flex-1 overflow-y-auto px-2 pb-6">
              <Link
                href="/admin"
                onClick={onClose}
                className={`adm-drawer-item mt-2 flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${
                  pathname === '/admin' ? 'bg-white/15 font-semibold text-white' : 'text-white/70 hover:bg-white/8 hover:text-white'
                }`}
              >
                <span className="flex h-4 w-4 items-center justify-center text-[var(--adm-accent)]">⌂</span>
                Accueil — le hub
              </Link>
              {espaces.map(renderEspace)}
            </nav>

            {/* Pied */}
            <div className="border-t border-white/10 px-4 py-3 text-center text-[11px] text-white/35">
              Ctrl K pour la recherche globale · Échap pour fermer
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}
