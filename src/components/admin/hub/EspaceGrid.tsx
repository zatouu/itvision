'use client'

import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { firstVisibleHref, type AdminEspace } from '@/lib/admin/nav'

/**
 * « Vos espaces » — cartes compactes par domaine (exigence propriétaire :
 * pas de grandes cartes larges peu informatives). Chaque carte porte le
 * compteur des actions en attente de son domaine quand il y en a.
 */
export default function EspaceGrid({
  espaces,
  role,
  countsByEspace
}: {
  espaces: AdminEspace[]
  role: string | null
  countsByEspace: Record<string, number>
}) {
  return (
    <section>
      <h2 className="mb-3 px-1 text-xs font-bold uppercase tracking-widest text-[var(--adm-soft)]">
        Vos espaces
        <span className="ml-2 font-normal text-[var(--adm-faint)]">{espaces.length}</span>
      </h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {espaces.map(espace => {
          const pending = countsByEspace[espace.id] || 0
          return (
            <Link
              key={espace.id}
              href={firstVisibleHref(espace, role)}
              className={`adm-card adm-spring adm-spring-hover adm-press adm-hue-${espace.hue} group relative flex items-center gap-3.5 px-4 py-4`}
            >
              <span className="adm-icon-chip">
                <espace.icon className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-sm font-bold text-[var(--adm-ink)]">{espace.label}</span>
                  {pending > 0 && (
                    <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-red-700">
                      {pending}
                    </span>
                  )}
                </span>
                <span className="mt-0.5 block truncate text-xs text-[var(--adm-soft)]">{espace.promise}</span>
              </span>
              <ArrowUpRight className="h-4 w-4 flex-shrink-0 text-[var(--adm-faint)] transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[var(--hue-fg)]" />
            </Link>
          )
        })}
      </div>
    </section>
  )
}
