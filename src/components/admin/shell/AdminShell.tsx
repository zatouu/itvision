'use client'

import { ReactNode, useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import AdminTopbar from './AdminTopbar'
import NavDrawer from './NavDrawer'

const PIN_KEY = 'adm-nav-pinned'

/**
 * Shell admin refondu : topbar (hamburger + fil d'Ariane + horloge Dakar +
 * recherche Ctrl K) et tiroir de navigation. Par défaut le tiroir est un
 * overlay — mais il peut être épinglé sur desktop (persisté en localStorage) :
 * le panneau devient alors fixe et le contenu se décale à droite.
 */
export default function AdminShell({ children }: { children: ReactNode }) {
  const [navOpen, setNavOpen] = useState(false)
  const [pinned, setPinned] = useState(false)
  const [isDesktop, setIsDesktop] = useState(false)
  const pathname = usePathname()
  const isHub = pathname === '/admin'

  // Préférence persistée + breakpoint — lecture après montage (SSR-safe)
  useEffect(() => {
    setPinned(window.localStorage.getItem(PIN_KEY) === '1')
    const mq = window.matchMedia('(min-width: 1024px)')
    const update = () => setIsDesktop(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])

  const togglePin = () => {
    setPinned(prev => {
      const next = !prev
      try { window.localStorage.setItem(PIN_KEY, next ? '1' : '0') } catch {}
      return next
    })
  }

  // L'épinglage ne s'applique que sur desktop — sur mobile le tiroir reste
  // un overlay, même si la préférence est enregistrée.
  const pinnedDesktop = pinned && isDesktop

  return (
    <div className="min-h-screen bg-[var(--adm-bg)]">
      <div className={pinnedDesktop ? 'lg:pl-[22rem]' : ''}>
        <AdminTopbar onOpenNav={() => setNavOpen(true)} />
        <main className={isHub ? '' : 'min-w-0'}>{children}</main>
      </div>
      <NavDrawer
        open={navOpen}
        onClose={() => setNavOpen(false)}
        pinned={pinnedDesktop}
        onTogglePin={togglePin}
      />
    </div>
  )
}
