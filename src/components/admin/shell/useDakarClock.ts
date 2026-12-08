'use client'

import { useEffect, useState } from 'react'

/** Horloge de Dakar (GMT+0) — tick à la seconde, rendu HH:MM:SS + date longue. */
export function useDakarClock() {
  const [now, setNow] = useState<Date | null>(null)

  useEffect(() => {
    setNow(new Date())
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  if (!now) {
    // SSR / premier rendu : éviter tout mismatch d'hydratation
    return { time: '', seconds: '', date: '', ready: false }
  }

  const parts = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Africa/Dakar',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).formatToParts(now)

  const get = (type: string) => parts.find(p => p.type === type)?.value || ''

  return {
    time: `${get('hour')}:${get('minute')}`,
    seconds: get('second'),
    date: new Intl.DateTimeFormat('fr-FR', {
      timeZone: 'Africa/Dakar',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }).format(now),
    ready: true
  }
}
