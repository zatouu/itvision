'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { formatFcfa } from '@/components/market/storefront/formatFcfa'

interface PriceMatchItem {
  _id: string
  url: string
  merchant?: string
  externalName?: string
  externalPriceFcfa?: number
  externalIncludesShipping?: boolean
  productId?: string
  productName?: string
  salePriceFcfa?: number
  confidence?: string
  verdict?: {
    outcome?: string
    floorPriceFcfa?: number
    suggestedPriceFcfa?: number
    marginPctAtSuggested?: number
    deltaPct?: number
    explanation?: string
  }
  contact?: string
  status: string
  createdAt: string
}

const OUTCOME_LABELS: Record<string, { label: string; cls: string }> = {
  matchable: { label: 'Alignable', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' },
  already_cheaper: { label: 'Déjà moins cher', cls: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
  floor_too_high: { label: 'Sous le plancher', cls: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200' },
  not_comparable: { label: 'Non comparable', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200' },
}

export default function PrixAlignesPage() {
  const [items, setItems] = useState<PriceMatchItem[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [status, setStatus] = useState('pending')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/admin/price-match?status=${status}`, { credentials: 'include' })
      const data = await res.json()
      if (!res.ok || !data?.success) throw new Error(data?.error || 'Erreur de chargement')
      setItems(data.requests || [])
      setCounts(data.counts || {})
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur de chargement')
    } finally {
      setLoading(false)
    }
  }, [status])

  useEffect(() => { void load() }, [load])

  const decide = async (id: string, decision: 'approved' | 'declined') => {
    setBusy(id)
    try {
      const res = await fetch('/api/admin/price-match', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, decision }),
      })
      const data = await res.json()
      if (!res.ok || !data?.success) throw new Error(data?.error || 'Erreur')
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">Garantie meilleur prix</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Liens clients moins chers — vérifier, approuver, répondre. Aucune application automatique.
          </p>
        </div>
        <div className="flex gap-2">
          {['pending', 'approved', 'declined', 'all'].map((s) => (
            <button
              key={s}
              onClick={() => setStatus(s)}
              className={`min-h-9 rounded-lg px-3 text-[13px] font-bold transition ${
                status === s
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {s === 'pending' ? `En attente (${counts.pending || 0})` : s === 'approved' ? 'Approuvées' : s === 'declined' ? 'Déclinées' : 'Toutes'}
            </button>
          ))}
        </div>
      </div>

      {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-950/50 dark:text-red-300">{error}</p>}
      {loading && <p className="py-8 text-center text-sm text-slate-500">Chargement…</p>}
      {!loading && items.length === 0 && (
        <p className="py-8 text-center text-sm text-slate-500">Aucune demande{status === 'pending' ? ' en attente' : ''}.</p>
      )}

      <ul className="space-y-3">
        {items.map((item) => {
          const outcome = OUTCOME_LABELS[item.verdict?.outcome || ''] || { label: item.verdict?.outcome || '—', cls: 'bg-slate-100 text-slate-600' }
          return (
            <li key={item._id} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${outcome.cls}`}>{outcome.label}</span>
                    <span className="text-[11px] text-slate-400">{new Date(item.createdAt).toLocaleString('fr-FR')}</span>
                    {item.confidence && <span className="text-[11px] text-slate-400">confiance {item.confidence}</span>}
                  </div>
                  <p className="mt-1.5 truncate text-sm font-bold text-slate-900 dark:text-white">
                    {item.productName || 'Produit'}{' '}
                    {item.productId && (
                      <Link href={`/produits/${item.productId}`} target="_blank" className="ml-1 text-[11px] font-semibold text-emerald-700 underline dark:text-emerald-300">fiche ↗</Link>
                    )}
                  </p>
                  <a href={item.url} target="_blank" rel="noopener noreferrer nofollow" className="mt-0.5 block truncate text-[12px] text-slate-500 hover:underline dark:text-slate-400 [overflow-wrap:anywhere]">
                    {item.externalName || item.url} — {item.merchant} ↗
                  </a>
                </div>
                <div className="grid shrink-0 grid-cols-3 gap-3 text-right text-[13px]">
                  <div>
                    <p className="text-[10px] font-bold uppercase text-slate-400">Externe</p>
                    <p className="font-extrabold tabular-nums text-slate-900 dark:text-white">{item.externalPriceFcfa ? formatFcfa(item.externalPriceFcfa) : '—'}</p>
                    {!item.externalIncludesShipping && <p className="text-[10px] text-amber-600">hors transport</p>}
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase text-slate-400">DDM livré</p>
                    <p className="font-extrabold tabular-nums text-slate-900 dark:text-white">{item.salePriceFcfa ? formatFcfa(item.salePriceFcfa) : '—'}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase text-slate-400">Proposition</p>
                    <p className="font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300">
                      {item.verdict?.suggestedPriceFcfa ? formatFcfa(item.verdict.suggestedPriceFcfa) : '—'}
                    </p>
                    {item.verdict?.marginPctAtSuggested != null && <p className="text-[10px] text-slate-400">marge {item.verdict.marginPctAtSuggested} %</p>}
                  </div>
                </div>
              </div>
              {item.verdict?.explanation && (
                <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-[12px] text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">{item.verdict.explanation}</p>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {item.contact && (
                  <span className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[12px] font-bold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
                    📞 {item.contact}
                  </span>
                )}
                {item.status === 'pending' && (
                  <>
                    <button
                      onClick={() => decide(item._id, 'approved')}
                      disabled={busy === item._id}
                      className="min-h-9 rounded-lg bg-emerald-600 px-3 text-[13px] font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                    >
                      Approuver l’alignement
                    </button>
                    <button
                      onClick={() => decide(item._id, 'declined')}
                      disabled={busy === item._id}
                      className="min-h-9 rounded-lg bg-slate-100 px-3 text-[13px] font-bold text-slate-600 transition hover:bg-slate-200 disabled:opacity-50 dark:bg-slate-800 dark:text-slate-300"
                    >
                      Décliner
                    </button>
                  </>
                )}
                {item.status !== 'pending' && (
                  <span className="text-[12px] font-semibold text-slate-400">
                    {item.status === 'approved' ? '✓ Approuvée' : '✗ Déclinée'}
                  </span>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
