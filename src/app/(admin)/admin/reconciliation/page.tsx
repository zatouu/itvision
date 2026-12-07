'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import ReconcileProductDrawer, { type DrawerProduct } from '@/components/admin/ReconcileProductDrawer'
import {
  ArrowLeft,
  CheckCircle,
  ExternalLink,
  Loader2,
  Pencil,
  RefreshCw,
  ShieldCheck,
  XCircle
} from 'lucide-react'

interface Candidate {
  offerId: string
  offerUrl?: string
  title?: string
  priceCny?: number
  moq?: number
  salesCount?: number
  shopName?: string
  imageUrl?: string
  visualScore?: number
  rank?: number
  verdict?: 'meme_modele' | 'meme_type' | 'different'
  confidence?: number
  reason?: string
  priceNote?: string
  priceReliability?: string
  offerDetail?: { variantMin?: number; variantMax?: number }
}

interface Entry {
  productId: string
  name: string
  platform?: string
  sourceUrl?: string
  image?: string
  priceFcfa?: number
  price1688?: number
  searchUrl?: string
  candidates: Candidate[]
  error?: string
  status: 'pending' | 'approved' | 'rejected' | 'applied'
  liveProduct?: { name?: string; price?: number; price1688?: number; marketPriceFcfa?: number }
  approvedOfferId?: string
}

interface Run {
  _id: string
  label?: string
  model?: string
  createdAt: string
  summary: { total: number; withCandidates: number; validated: number; errors: number; applied: number }
  entries?: Entry[]
}

const verdictBadge: Record<string, { label: string; color: string }> = {
  meme_modele: { label: 'même modèle', color: 'bg-emerald-100 text-emerald-800' },
  meme_type: { label: 'même type', color: 'bg-amber-100 text-amber-800' },
  different: { label: 'différent', color: 'bg-red-100 text-red-800' },
}

function bestCandidate(entry: Entry): Candidate | undefined {
  const scored = [...entry.candidates].sort((a, b) => {
    const rank = (c: Candidate) => (c.verdict === 'meme_modele' ? 0 : c.verdict === 'meme_type' ? 1 : 2)
    return rank(a) - rank(b) || (b.confidence || 0) - (a.confidence || 0)
  })
  return scored[0]
}

function deltaPct(entry: Entry, candidate?: Candidate): number | null {
  if (!candidate?.priceCny || !entry.price1688) return null
  return Math.round(((candidate.priceCny - entry.price1688) / entry.price1688) * 1000) / 10
}

/** Images externes (alicdn anti-leech) → proxy admin ; nos uploads restent directs. */
function proxiedImage(url: string): string {
  if (!/^https?:\/\//i.test(url)) return url
  if (/ddm\.sn|itvisionplus\.sn|localhost/i.test(url)) return url
  return `/api/admin/image-proxy?url=${encodeURIComponent(url)}`
}

export default function ReconciliationAdminPage() {
  const [runs, setRuns] = useState<Run[]>([])
  const [run, setRun] = useState<Run | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [choices, setChoices] = useState<Record<string, string>>({})
  const [editing, setEditing] = useState<DrawerProduct | null>(null)

  const loadRuns = useCallback(async (selectId?: string) => {
    setLoading(true)
    try {
      const res = await fetch('/api/admin/reconcile-1688', { credentials: 'include' })
      const data = await res.json()
      const list = data.runs || []
      setRuns(list)
      const target = selectId || list[0]?._id
      if (target) {
        const detail = await fetch(`/api/admin/reconcile-1688?runId=${target}`, { credentials: 'include' })
        const detailData = await detail.json()
        setRun(detailData.run || null)
      } else {
        setRun(null)
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadRuns() }, [loadRuns])

  const act = async (key: string, fn: () => Promise<Response>, okText: string) => {
    setBusy(key)
    setMessage(null)
    try {
      const res = await fn()
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      setMessage(okText)
      if (run) await loadRuns(run._id)
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Erreur')
    } finally {
      setBusy(null)
    }
  }

  const decide = (entry: Entry, decision: string) => {
    const offerId = decision === 'approved' ? (choices[entry.productId] || bestCandidate(entry)?.offerId) : undefined
    return act(`${decision}-${entry.productId}`, () => fetch('/api/admin/reconcile-1688', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ runId: run?._id, productId: entry.productId, decision, offerId }),
    }), decision === 'approved' ? 'Candidat approuvé' : 'Décision enregistrée')
  }

  const apply = (entry: Entry) => act(`apply-${entry.productId}`, () => fetch('/api/admin/reconcile-1688', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ action: 'apply', runId: run?._id, productId: entry.productId }),
  }), `Prix appliqué — sourcing basculé sur 1688`)

  const stats = useMemo(() => run?.summary, [run])

  return (
    <div className="min-h-screen bg-gray-50 p-4 md:p-8">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <Link href="/admin" className="flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900">
            <ArrowLeft className="h-4 w-4" /> Admin
          </Link>
          <h1 className="text-xl font-bold text-gray-900 md:text-2xl">Réconciliation prix 1688</h1>
          <button onClick={() => loadRuns(run?._id)} className="ml-auto flex items-center gap-1 rounded-lg border px-3 py-1.5 text-sm hover:bg-white">
            <RefreshCw className="h-4 w-4" /> Actualiser
          </button>
        </div>

        <div className="mb-4 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
          <ShieldCheck className="mr-1 inline h-4 w-4" />
          Aucun prix n'est appliqué sans ta validation. « Approuver » choisit l'offre 1688, « Appliquer » bascule le sourcing du produit sur 1688 et recalcule ses prix de vente.
        </div>

        {message && <div className="mb-4 rounded-xl border border-gray-200 bg-white p-3 text-sm text-gray-800">{message}</div>}

        {runs.length > 1 && (
          <div className="mb-4 flex flex-wrap gap-2">
            {runs.map((r) => (
              <button key={r._id} onClick={() => loadRuns(r._id)}
                className={`rounded-lg border px-3 py-1.5 text-xs ${run?._id === r._id ? 'border-blue-500 bg-blue-600 text-white' : 'bg-white hover:bg-gray-100'}`}>
                {new Date(r.createdAt).toLocaleDateString('fr-FR')} · {r.summary.total} produits
              </button>
            ))}
          </div>
        )}

        {stats && (
          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-5">
            {[
              ['Produits', stats.total],
              ['Avec candidats', stats.withCandidates],
              ['Avec même modèle', stats.validated],
              ['Erreurs extraction', stats.errors],
              ['Prix appliqués', stats.applied],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border bg-white p-3 text-center">
                <div className="text-2xl font-bold text-gray-900">{value}</div>
                <div className="text-xs text-gray-500">{label}</div>
              </div>
            ))}
          </div>
        )}

        {loading && <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>}

        {!loading && !run && (
          <div className="rounded-xl border bg-white p-8 text-center text-gray-500">
            Aucun run de réconciliation versé pour l'instant. Lancer localement :<br />
            <code className="mt-2 inline-block rounded bg-gray-100 px-2 py-1 text-xs">npm run reconcile:1688:sample puis npm run reconcile:1688:validate</code>
          </div>
        )}

        {!loading && run?.entries?.map((entry) => {
          const best = bestCandidate(entry)
          const chosen = choices[entry.productId] || best?.offerId
          const chosenCandidate = entry.candidates.find((c) => c.offerId === chosen) || best
          const delta = deltaPct(entry, chosenCandidate)
          const badge = chosenCandidate?.verdict ? verdictBadge[chosenCandidate.verdict] : null
          return (
            <div key={entry.productId} className="mb-4 rounded-xl border bg-white p-4 shadow-sm">
              <div className="flex flex-col gap-4 md:flex-row">
                <div className="flex shrink-0 items-start gap-2">
                  {entry.image && (
                    <div className="text-center">
                      <img src={proxiedImage(entry.image)} alt="" referrerPolicy="no-referrer" className="h-20 w-20 rounded-lg border object-cover" />
                      <span className="mt-0.5 block text-[10px] font-semibold text-gray-400">DDM</span>
                    </div>
                  )}
                  {chosenCandidate?.imageUrl && (
                    <div className="text-center">
                      <img src={proxiedImage(chosenCandidate.imageUrl)} alt="" referrerPolicy="no-referrer" className="h-20 w-20 rounded-lg border border-blue-200 object-cover" />
                      <span className="mt-0.5 block text-[10px] font-semibold text-blue-500">candidat 1688</span>
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/admin/produits?search=${encodeURIComponent(entry.name)}`} className="font-semibold text-gray-900 hover:text-blue-700">
                      {entry.name}
                    </Link>
                    <span className="rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600">{entry.platform}</span>
                    <button
                      onClick={() => setEditing({ productId: entry.productId, name: entry.name, image: entry.image, liveProduct: entry.liveProduct })}
                      title="Édition rapide — titre et prix"
                      className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-200 hover:text-slate-900"
                    >
                      <Pencil className="h-3 w-3" /> éditer
                    </button>
                    {entry.status === 'applied' && <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-xs text-white">appliqué</span>}
                    {entry.status === 'approved' && <span className="rounded bg-blue-600 px-1.5 py-0.5 text-xs text-white">approuvé</span>}
                    {entry.status === 'rejected' && <span className="rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-700">rejeté</span>}
                  </div>
                  <div className="mt-1 text-sm text-gray-600">
                    Achat actuel : <b>¥{entry.price1688 ?? '?'}</b> · vente {entry.priceFcfa?.toLocaleString('fr-FR') ?? '?'} FCFA
                  </div>

                  {entry.error && <div className="mt-2 text-sm text-red-600">Erreur extraction : {entry.error}</div>}

                  {chosenCandidate && (
                    <div className="mt-3 rounded-lg border border-gray-100 bg-gray-50 p-3">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-medium text-gray-900">¥{chosenCandidate.priceCny ?? '?'} sur 1688</span>
                        {delta !== null && (
                          <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${delta < 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>
                            {delta > 0 ? '+' : ''}{delta} %
                          </span>
                        )}
                        {badge && <span className={`rounded px-1.5 py-0.5 text-xs ${badge.color}`}>{badge.label} {chosenCandidate.confidence ?? '?'}%</span>}
                        <span className="text-xs text-gray-500">MOQ {chosenCandidate.moq ?? '?'} · {chosenCandidate.shopName}</span>
                        {chosenCandidate.offerDetail?.variantMin != null && (
                          <span className={`rounded px-1.5 py-0.5 text-xs ${chosenCandidate.priceReliability === 'fiable' ? 'bg-gray-100 text-gray-600' : 'bg-orange-100 text-orange-800'}`}>
                            variantes ¥{chosenCandidate.offerDetail.variantMin}–{chosenCandidate.offerDetail.variantMax}{chosenCandidate.priceReliability === 'carte_sous_variante' ? ' ⚠ prix carte leurre' : ''}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 truncate text-xs text-gray-500" title={chosenCandidate.title}>{chosenCandidate.title}</div>
                      {chosenCandidate.reason && <div className="mt-1 text-xs text-gray-600">LLM : {chosenCandidate.reason}{chosenCandidate.priceNote ? ` — prix : ${chosenCandidate.priceNote}` : ''}</div>}
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {entry.candidates.length > 1 && entry.status !== 'applied' && (
                          <select
                            value={chosen}
                            onChange={(e) => setChoices((prev) => ({ ...prev, [entry.productId]: e.target.value }))}
                            className="max-w-full rounded border px-2 py-1 text-xs md:max-w-md"
                          >
                            {entry.candidates.map((c) => (
                              <option key={c.offerId} value={c.offerId}>
                                ¥{c.priceCny ?? '?'} · {c.verdict === 'meme_modele' ? '✓' : c.verdict === 'meme_type' ? '~' : '✗'} {(c.title || '').slice(0, 60)}
                              </option>
                            ))}
                          </select>
                        )}
                        {chosenCandidate.offerUrl && (
                          <a href={chosenCandidate.offerUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-blue-600 hover:underline">
                            fiche 1688 <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        {entry.searchUrl && (
                          <a href={entry.searchUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-gray-500 hover:underline">
                            recherche image <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {entry.status !== 'applied' && !entry.error && entry.candidates.length > 0 && (
                  <div className="flex shrink-0 flex-row gap-2 md:flex-col">
                    {entry.status !== 'approved' ? (
                      <button
                        disabled={busy !== null}
                        onClick={() => decide(entry, 'approved')}
                        className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {busy === `approved-${entry.productId}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />} Approuver
                      </button>
                    ) : (
                      <button
                        disabled={busy !== null}
                        onClick={() => apply(entry)}
                        className="flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        {busy === `apply-${entry.productId}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />} Appliquer le prix
                      </button>
                    )}
                    {entry.status === 'pending' && (
                      <button
                        disabled={busy !== null}
                        onClick={() => decide(entry, 'rejected')}
                        className="flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50"
                      >
                        <XCircle className="h-4 w-4" /> Rejeter
                      </button>
                    )}
                    {entry.status === 'approved' && (
                      <button
                        disabled={busy !== null}
                        onClick={() => decide(entry, 'pending')}
                        className="rounded-lg border px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-50"
                      >
                        Annuler
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>
      {editing && (
        <ReconcileProductDrawer
          product={editing}
          onClose={() => setEditing(null)}
          onSaved={(productId, patch) => {
            // Refleter immediatement les corrections dans la liste sans recharger
            if (run) {
              setRun({
                ...run,
                entries: (run.entries || []).map((e) =>
                  e.productId === productId
                    ? {
                        ...e,
                        name: patch.name ?? e.name,
                        priceFcfa: patch.price ?? e.priceFcfa,
                        price1688: patch.price1688 ?? e.price1688,
                        liveProduct: { ...e.liveProduct, ...patch },
                      }
                    : e
                ),
              })
            }
            setEditing((cur) => (cur ? { ...cur, name: patch.name ?? cur.name, liveProduct: { ...cur.liveProduct, ...patch } } : cur))
          }}
        />
      )}
    </div>
  )
}
