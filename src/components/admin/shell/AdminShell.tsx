'use client'

import { ReactNode, useState } from 'react'
import { usePathname } from 'next/navigation'
import AdminTopbar from './AdminTopbar'
import NavDrawer from './NavDrawer'

/**
 * Shell admin refondu : topbar (hamburger + fil d'Ariane + horloge Dakar +
 * recherche Ctrl K) et tiroir de navigation en overlay. Plus de sidebar
 * permanente — le contenu occupe toute la largeur, y compris sur desktop.
 */
export default function AdminShell({ children }: { children: ReactNode }) {
  const [navOpen, setNavOpen] = useState(false)
  const pathname = usePathname()
  const isHub = pathname === '/admin'

  return (
    <div className="min-h-screen bg-[var(--adm-bg)]">
      <AdminTopbar onOpenNav={() => setNavOpen(true)} />
      <NavDrawer open={navOpen} onClose={() => setNavOpen(false)} />
      <main className={isHub ? '' : 'min-w-0'}>{children}</main>
    </div>
  )
}
