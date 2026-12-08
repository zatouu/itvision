'use client'

import { useDakarClock } from '@/components/admin/shell/useDakarClock'

/**
 * Hero du hub — dégradé pin sobre (pas de photo, décision chantier).
 * Compact par exigence propriétaire : pas de carte large et longue inutile.
 */
export default function HubHero({
  firstName,
  totalPending,
  espacesConcerned
}: {
  firstName: string | null
  totalPending: number | null
  espacesConcerned: number
}) {
  const clock = useDakarClock()

  const greeting = () => {
    if (!firstName) return 'Bonjour'
    return `Bonjour, ${firstName}`
  }

  return (
    <section className="adm-pin-hero relative overflow-hidden px-5 py-6 sm:px-8 sm:py-7">
      <div className="relative z-10 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{greeting()}</h1>
          <p className="mt-1 text-sm capitalize text-white/65">{clock.ready ? clock.date : ' '}</p>
          <p className="mt-3 text-sm text-white/85">
            {totalPending === null ? (
              <span className="inline-block h-4 w-48 animate-pulse rounded bg-white/15" />
            ) : totalPending === 0 ? (
              <>Aucune action en attente — tout est sous contrôle.</>
            ) : (
              <>
                <span className="font-semibold text-[var(--adm-accent)]">{totalPending} action{totalPending > 1 ? 's' : ''}</span>
                {' '}en attente
                {espacesConcerned > 0 && (
                  <span className="text-white/60">
                    {' '}· {espacesConcerned} espace{espacesConcerned > 1 ? 's' : ''} concerné{espacesConcerned > 1 ? 's' : ''}
                  </span>
                )}
              </>
            )}
          </p>
        </div>

        {clock.ready && (
          <div className="tabular-nums" aria-label="Heure de Dakar">
            <div className="flex items-baseline gap-1 text-white">
              <span className="text-4xl font-extrabold tracking-tight sm:text-5xl">{clock.time}</span>
              <span className="text-lg font-semibold text-[var(--adm-accent)]">:{clock.seconds}</span>
            </div>
            <p className="mt-0.5 text-right text-[11px] uppercase tracking-widest text-white/45">Dakar</p>
          </div>
        )}
      </div>
    </section>
  )
}
