'use client'

import { useEffect, useState, useCallback } from 'react'
import Link from 'next/link'
import {
  Search, Loader2, RefreshCw, Globe, CheckCircle, XCircle,
  AlertTriangle, Clock, Play, Trash2, CalendarClock, Link2, Bot,
} from 'lucide-react'
import NumInput from '@/components/ui/NumInput'

interface Progress {
  found?: number
  scraped?: number
  ok?: number
  review?: number
  rejected?: number
  failed?: number
  imported?: number
  currentLabel?: string
}

interface ScrapeJob {
  _id: string
  keywords: string
  urls?: string[]
  category?: string
  groupBuyEligible?: boolean
  platform: '1688' | 'alibaba'
  limit: number
  status: 'queued' | 'running' | 'done' | 'error' | 'cancelled' | 'waiting_human'
  progress?: Progress
  error?: string
  productIds?: string[]
  recurrence?: 'daily' | 'weekly'
  createdAt: string
}

const STATUS_META: Record<string, { label: string; cls: string }> = {
  queued: { label: 'En file', cls: 'bg-slate-100 text-slate-600' },
  running: { label: 'En cours', cls: 'bg-blue-100 text-blue-700' },
  done: { label: 'Terminé', cls: 'bg-emerald-100 text-emerald-700' },
  error: { label: 'Échoué', cls: 'bg-red-100 text-red-700' },
  cancelled: { label: 'Annulé', cls: 'bg-slate-100 text-slate-500' },
  waiting_human: { label: 'CAPTCHA — action requise', cls: 'bg-amber-100 text-amber-700' },
}

export default function AdminSourcingPage() {
  const [jobs, setJobs] = useState<ScrapeJob[]>([])
  const [templates, setTemplates] = useState<ScrapeJob[]>([])
  const [categories, setCategories] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [launching, setLaunching] = useState(false)
  const [formError, setFormError] = useState('')
  const [notice, setNotice] = useState('')

  const [platform, setPlatform] = useState<'alibaba' | '1688'>('alibaba')
  const [keywords, setKeywords] = useState('')
  const [urls, setUrls] = useState('')
  const [category, setCategory] = useState('')
  const [limit, setLimit] = useState<number | undefined>(10)
  const [groupBuyEligible, setGroupBuyEligible] = useState(true)
  const [recurrence, setRecurrence] = useState<'none' | 'daily' | 'weekly'>('none')

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/scrape-jobs', { credentials: 'include' })
      const data = await res.json()
      if (res.ok) {
        setJobs(data.jobs || [])
        setTemplates(data.templates || [])
        setCategories(data.categories || [])
      }
    } catch {} finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  // Rafraîchit tant qu'un scan est actif
  useEffect(() => {
    const active = jobs.some((j) => j.status === 'queued' || j.status === 'running' || j.status === 'waiting_human')
    if (!active) return
    const t = setInterval(() => void load(), 10000)
    return () => clearInterval(t)
  }, [jobs, load])

  const launch = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError('')
    setNotice('')
    const urlList = urls.split('\n').map((u) => u.trim()).filter((u) => /^https?:/.test(u))
    if (!keywords.trim() && urlList.length === 0) {
      setFormError('Indique des mots-clés ou au moins une URL de produit.')
      return
    }
    setLaunching(true)
    try {
      const res = await fetch('/api/admin/scrape-jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          keywords: keywords.trim() || undefined,
          urls: urlList.length ? urlList : undefined,
          category: category.trim() || undefined,
          platform,
          limit: limit ?? 10,
          groupBuyEligible,
          isTemplate: recurrence !== 'none',
          recurrence: recurrence !== 'none' ? recurrence : undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setFormError(data.error || 'Erreur au lancement')
      } else {
        setNotice(recurrence !== 'none'
          ? 'Scan programmé enregistré — il se lancera à chaque échéance.'
          : 'Scan en file — le démon local le prendra en charge dès qu\'il tourne.')
        if (recurrence === 'none') { setKeywords(''); setUrls('') }
        await load()
      }
    } catch {
      setFormError('Erreur réseau')
    } finally {
      setLaunching(false)
    }
  }

  const remove = async (id: string) => {
    await fetch(`/api/admin/scrape-jobs?id=${id}`, { method: 'DELETE', credentials: 'include' })
    await load()
  }

  const fmtDate = (iso: string) => new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900 sm:text-2xl">
          <Globe className="h-6 w-6 text-indigo-600" /> Sourcing automatisé
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Le robot parcourt Alibaba ou 1688, extrait les fiches, écarte les normes électriques non-EU
          et les marques contrefaites, puis crée des <strong>brouillons</strong> à valider dans le catalogue.
        </p>
      </div>

      {/* Avertissement démon */}
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        <div className="flex items-start gap-2">
          <Bot className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <strong>Le démon local doit tourner</strong> sur le poste de scraping (Chrome debug ouvert, connecté
            à la plateforme et à l'admin) : <code className="rounded bg-amber-100 px-1">npm run scrape:daemon</code>.
            Les scans en file sont exécutés dès qu'il démarre — même programmés la veille.
            Si un CAPTCHA apparaît, résous-le dans le Chrome debug : le scan reprend tout seul.
          </div>
        </div>
      </div>

      {/* Formulaire de lancement */}
      <form onSubmit={launch} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <h2 className="mb-4 flex items-center gap-2 font-semibold text-slate-800">
          <Play className="h-4 w-4 text-indigo-600" /> Nouveau scan
        </h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Plateforme</label>
            <div className="flex gap-2">
              {([['alibaba', 'Alibaba', 'français natif, prix export'], ['1688', '1688', 'prix usine, chinois']] as const).map(([val, label, hint]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setPlatform(val)}
                  className={`flex-1 rounded-lg border px-3 py-2 text-sm transition ${platform === val ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-600 hover:border-slate-300'}`}
                >
                  <div className="font-medium">{label}</div>
                  <div className="text-xs opacity-70">{hint}</div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Quantité max</label>
            <NumInput
              value={limit}
              onChange={setLimit}
              integer
              min={1}
              max={100}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              placeholder="10"
            />
          </div>
        </div>

        <div className="mt-4">
          <label className="mb-1 block text-sm font-medium text-slate-700">
            <Search className="mr-1 inline h-3.5 w-3.5" /> Mots-clés
            <span className="ml-1 font-normal text-slate-400">({platform === 'alibaba' ? 'en français' : 'en chinois — ex. 智能开关'})</span>
          </label>
          <input
            type="text"
            value={keywords}
            onChange={(e) => setKeywords(e.target.value)}
            placeholder={platform === 'alibaba' ? 'ex. interrupteur wifi tuya' : 'ex. 涂鸦智能开关'}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
          />
        </div>

        <div className="mt-4">
          <label className="mb-1 block text-sm font-medium text-slate-700">
            <Link2 className="mr-1 inline h-3.5 w-3.5" /> URLs directes
            <span className="ml-1 font-normal text-slate-400">(optionnel — liens de tes contacts, une par ligne ; remplace la recherche)</span>
          </label>
          <textarea
            value={urls}
            onChange={(e) => setUrls(e.target.value)}
            rows={3}
            placeholder="https://detail.1688.com/offer/…&#10;https://www.alibaba.com/product-detail/…"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs"
          />
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Catégorie</label>
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              list="sourcing-categories"
              placeholder="ex. Domotique"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
            <datalist id="sourcing-categories">
              {categories.map((c) => <option key={c} value={c} />)}
            </datalist>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              <CalendarClock className="mr-1 inline h-3.5 w-3.5" /> Récurrence
            </label>
            <select
              value={recurrence}
              onChange={(e) => setRecurrence(e.target.value as 'none' | 'daily' | 'weekly')}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="none">Une seule fois</option>
              <option value="daily">Chaque jour</option>
              <option value="weekly">Chaque semaine</option>
            </select>
          </div>
        </div>

        <label className="mt-4 flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={groupBuyEligible}
            onChange={(e) => setGroupBuyEligible(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300"
          />
          Éligible aux achats groupés
        </label>

        {formError && (
          <div className="mt-3 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            <XCircle className="h-4 w-4" /> {formError}
          </div>
        )}
        {notice && (
          <div className="mt-3 flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
            <CheckCircle className="h-4 w-4" /> {notice}
          </div>
        )}

        <button
          type="submit"
          disabled={launching}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50 sm:w-auto"
        >
          {launching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
          {recurrence === 'none' ? 'Lancer le scan' : 'Programmer'}
        </button>
      </form>

      {/* Scans programmés */}
      {templates.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <h2 className="mb-3 flex items-center gap-2 font-semibold text-slate-800">
            <CalendarClock className="h-4 w-4 text-indigo-600" /> Scans programmés
          </h2>
          <ul className="divide-y divide-slate-100">
            {templates.map((t) => (
              <li key={t._id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-slate-800">
                    {t.keywords || `${t.urls?.length || 0} URL(s) directe(s)`}
                    <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500">{t.platform}</span>
                  </div>
                  <div className="text-xs text-slate-400">
                    {t.recurrence === 'daily' ? 'chaque jour' : 'chaque semaine'} · {t.limit} produits
                  </div>
                </div>
                <button onClick={() => remove(t._id)} className="rounded-lg p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-600" title="Supprimer">
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Historique */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-semibold text-slate-800">
            <Clock className="h-4 w-4 text-indigo-600" /> Historique des scans
          </h2>
          <button onClick={() => void load()} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-50 hover:text-slate-600" title="Rafraîchir">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {loading && jobs.length === 0 ? (
          <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-slate-300" /></div>
        ) : jobs.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-400">Aucun scan pour l'instant — lance le premier ci-dessus.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {jobs.map((j) => {
              const meta = STATUS_META[j.status] || STATUS_META.queued
              const p = j.progress || {}
              return (
                <li key={j._id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-slate-800">
                        {j.keywords || `${j.urls?.length || 0} URL(s) directe(s)`}
                        <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500">{j.platform}</span>
                        {j.category && <span className="ml-1 rounded bg-indigo-50 px-1.5 py-0.5 text-xs text-indigo-600">{j.category}</span>}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-400">{fmtDate(j.createdAt)}</div>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${meta.cls}`}>{meta.label}</span>
                  </div>

                  {(j.status === 'running' || j.status === 'done' || j.status === 'error' || j.status === 'waiting_human') && (
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                      {p.found != null && <span>{p.found} trouvés</span>}
                      {p.scraped != null && <span>{p.scraped} analysés</span>}
                      {p.imported != null && p.imported > 0 && <span className="font-medium text-emerald-600">{p.imported} brouillons créés</span>}
                      {p.rejected != null && p.rejected > 0 && <span className="text-amber-600">{p.rejected} écartés (norme/marque)</span>}
                      {p.failed != null && p.failed > 0 && <span className="text-red-500">{p.failed} illisibles</span>}
                    </div>
                  )}
                  {j.status === 'running' && p.currentLabel && (
                    <div className="mt-1 truncate text-xs italic text-slate-400">en cours : {p.currentLabel}</div>
                  )}
                  {j.status === 'error' && j.error && (
                    <div className="mt-1 flex items-start gap-1 text-xs text-red-600">
                      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" /> {j.error}
                    </div>
                  )}
                  {j.status === 'done' && (p.imported ?? 0) > 0 && (
                    <Link href="/admin/produits" className="mt-1.5 inline-block text-xs font-medium text-indigo-600 hover:underline">
                      Voir les brouillons dans le catalogue →
                    </Link>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
