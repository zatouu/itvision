'use client'

import { useEffect, useState, useCallback } from 'react'
import Link from 'next/link'
import {
  Bot, CheckCircle2, Clock, Globe, Loader2, Play, RefreshCw, Repeat,
  Search, Trash2, XCircle, PackageSearch, AlertTriangle, PauseCircle,
} from 'lucide-react'

type Job = {
  _id: string
  keywords: string
  platform: '1688' | 'alibaba'
  limit: number
  status: 'queued' | 'running' | 'done' | 'error' | 'waiting_captcha' | 'cancelled'
  progress: { found: number; scraped: number; ok: number; review: number; rejected: number; failed: number; imported: number; currentLabel?: string }
  productIds: string[]
  error?: string
  recurrence?: 'daily' | 'weekly'
  createdAt: string
}

const STATUS: Record<string, { label: string; color: string; icon: any }> = {
  queued: { label: 'En file d’attente', color: 'bg-stone-100 text-stone-700', icon: Clock },
  running: { label: 'Robot en cours…', color: 'bg-blue-100 text-blue-800', icon: Loader2 },
  waiting_captcha: { label: 'Action requise : vérification dans le navigateur', color: 'bg-amber-100 text-amber-800', icon: AlertTriangle },
  done: { label: 'Terminé', color: 'bg-emerald-100 text-emerald-800', icon: CheckCircle2 },
  error: { label: 'Erreur', color: 'bg-red-100 text-red-700', icon: XCircle },
  cancelled: { label: 'Annulé', color: 'bg-stone-100 text-stone-500', icon: PauseCircle },
}

export default function SourcingAdminPage() {
  const [jobs, setJobs] = useState<Job[]>([])
  const [templates, setTemplates] = useState<Job[]>([])
  const [keywords, setKeywords] = useState('')
  const [platform, setPlatform] = useState<'alibaba' | '1688'>('alibaba')
  const [limit, setLimit] = useState(10)
  const [launching, setLaunching] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const load = useCallback(async () => {
    const res = await fetch('/api/admin/scrape-jobs')
    if (!res.ok) return
    const data = await res.json()
    setJobs(data.jobs || [])
    setTemplates(data.templates || [])
  }, [])

  useEffect(() => {
    load()
    const t = setInterval(load, 15000)
    return () => clearInterval(t)
  }, [load])

  const launch = async (asTemplate?: 'daily' | 'weekly') => {
    if (!keywords.trim()) return
    setLaunching(true)
    setMsg(null)
    const res = await fetch('/api/admin/scrape-jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keywords, platform, limit, isTemplate: !!asTemplate, recurrence: asTemplate }),
    })
    setLaunching(false)
    if (res.ok) {
      setMsg(asTemplate ? 'Scan automatique programmé.' : 'Recherche ajoutée à la file — le robot la traitera dès que le démon tourne.')
      if (!asTemplate) setKeywords('')
      load()
    } else {
      const d = await res.json().catch(() => ({}))
      setMsg(d.error || 'Erreur au lancement')
    }
  }

  const remove = async (id: string) => {
    await fetch(`/api/admin/scrape-jobs?id=${id}`, { method: 'DELETE' })
    load()
  }

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-stone-900 flex items-center gap-2">
          <PackageSearch className="w-7 h-7 text-emerald-600" /> Sourcing automatisé
        </h1>
        <p className="text-stone-600 mt-1 text-sm sm:text-base">
          Le robot cherche des produits sur Alibaba ou 1688, filtre ceux qui ne conviennent pas au Sénégal
          (normes électriques, contrefaçons) et prépare des fiches <strong>en brouillon</strong> — rien n'est
          publié sans ta validation dans le catalogue.
        </p>
      </div>

      <section className="bg-white rounded-xl border border-stone-200 p-4 sm:p-5 space-y-4">
        <h2 className="font-semibold text-stone-900 flex items-center gap-2"><Search className="w-5 h-5" /> Que veux-tu sourcer ?</h2>
        <input
          type="text"
          value={keywords}
          onChange={(e) => setKeywords(e.target.value)}
          placeholder={platform === 'alibaba' ? 'ex. interrupteur wifi, lampe solaire, caméra surveillance…' : 'ex. 智能锁 (mots-clés chinois requis sur 1688)'}
          className="w-full border border-stone-300 rounded-lg px-4 py-3 text-base focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
        />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="text-sm font-medium text-stone-700 flex items-center gap-1"><Globe className="w-4 h-4" /> Plateforme</label>
            <select value={platform} onChange={(e) => setPlatform(e.target.value as any)} className="mt-1 w-full border border-stone-300 rounded-lg px-3 py-2.5">
              <option value="alibaba">Alibaba — en français, prix export</option>
              <option value="1688">1688 — en chinois, prix usine les plus bas</option>
            </select>
          </div>
          <div>
            <label className="text-sm font-medium text-stone-700">Nombre de produits</label>
            <select value={limit} onChange={(e) => setLimit(Number(e.target.value))} className="mt-1 w-full border border-stone-300 rounded-lg px-3 py-2.5">
              {[5, 10, 20, 50].map((n) => <option key={n} value={n}>{n} produits</option>)}
            </select>
          </div>
          <div className="flex items-end">
            <button onClick={() => launch()} disabled={launching || !keywords.trim()} className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-300 text-white font-semibold rounded-lg px-4 py-2.5 flex items-center justify-center gap-2">
              {launching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />} Lancer
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          <span className="text-sm text-stone-500 py-1.5">ou programmer :</span>
          <button onClick={() => launch('daily')} disabled={launching || !keywords.trim()} className="text-sm border border-emerald-600 text-emerald-700 rounded-lg px-3 py-1.5 flex items-center gap-1 disabled:opacity-40"><Repeat className="w-3.5 h-3.5" /> chaque jour</button>
          <button onClick={() => launch('weekly')} disabled={launching || !keywords.trim()} className="text-sm border border-emerald-600 text-emerald-700 rounded-lg px-3 py-1.5 flex items-center gap-1 disabled:opacity-40"><Repeat className="w-3.5 h-3.5" /> chaque semaine</button>
        </div>
        {msg && <p className="text-sm bg-emerald-50 text-emerald-800 rounded-lg px-3 py-2">{msg}</p>}
      </section>

      <section className="bg-amber-50 border border-amber-200 rounded-xl p-4 sm:p-5">
        <h2 className="font-semibold text-amber-900 flex items-center gap-2"><Bot className="w-5 h-5" /> Le robot travaille depuis le poste de scraping</h2>
        <p className="text-sm text-amber-800 mt-1">
          Les recherches se font avec le navigateur connecté du bureau (les plateformes bloquent les robots distants).
          Sur ce poste : Chrome lancé en mode debug, puis <code className="bg-amber-100 px-1.5 py-0.5 rounded font-mono text-xs">npm run scrape:daemon</code> —
          la fenêtre doit rester ouverte. Si une vérification « CAPTCHA » apparaît, glisser le curseur dans ce navigateur : le robot reprend tout seul.
        </p>
      </section>

      {templates.length > 0 && (
        <section className="bg-white rounded-xl border border-stone-200 p-4 sm:p-5">
          <h2 className="font-semibold text-stone-900 flex items-center gap-2 mb-3"><Repeat className="w-5 h-5" /> Scans programmés</h2>
          <ul className="divide-y divide-stone-100">
            {templates.map((t) => (
              <li key={t._id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <span className="font-medium text-stone-800">{t.keywords}</span>
                  <span className="text-sm text-stone-500 ml-2">{t.platform} · {t.limit} produits · {t.recurrence === 'daily' ? 'chaque jour' : 'chaque semaine'}</span>
                </div>
                <button onClick={() => remove(t._id)} className="text-red-500 hover:text-red-700 p-1" title="Supprimer"><Trash2 className="w-4 h-4" /></button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="bg-white rounded-xl border border-stone-200 p-4 sm:p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold text-stone-900">Recherches récentes</h2>
          <button onClick={load} className="text-stone-500 hover:text-stone-700 p-1" title="Rafraîchir"><RefreshCw className="w-4 h-4" /></button>
        </div>
        {jobs.length === 0 && <p className="text-sm text-stone-500">Aucune recherche pour l'instant — lance la première ci-dessus.</p>}
        <ul className="space-y-3">
          {jobs.map((j) => {
            const st = STATUS[j.status] || STATUS.queued
            const Icon = st.icon
            return (
              <li key={j._id} className="border border-stone-200 rounded-lg p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-medium text-stone-900">{j.keywords}</span>
                    <span className="text-xs text-stone-500 ml-2">{j.platform} · {new Date(j.createdAt).toLocaleDateString('fr-FR')}</span>
                  </div>
                  <span className={`text-xs font-medium px-2.5 py-1 rounded-full flex items-center gap-1.5 ${st.color}`}>
                    <Icon className={`w-3.5 h-3.5 ${j.status === 'running' ? 'animate-spin' : ''}`} /> {st.label}
                  </span>
                </div>
                {j.status === 'running' && j.progress.currentLabel && (
                  <p className="text-xs text-stone-500 mt-1.5 truncate">en cours : {j.progress.currentLabel}</p>
                )}
                <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-sm text-stone-600">
                  <span>{j.progress.found} trouvés</span>
                  <span>{j.progress.scraped} analysés</span>
                  <span className="text-emerald-700 font-medium">{j.progress.imported} brouillons créés</span>
                  {j.progress.rejected > 0 && <span className="text-stone-500">{j.progress.rejected} écartés (norme/marque)</span>}
                  {j.progress.failed > 0 && <span className="text-stone-500">{j.progress.failed} illisibles</span>}
                </div>
                {j.error && <p className="text-xs text-red-600 mt-1.5">{j.error}</p>}
                {j.productIds.length > 0 && (
                  <Link href="/admin/produits" className="inline-flex items-center gap-1 text-sm text-emerald-700 hover:underline mt-2 font-medium">
                    Voir les brouillons dans le catalogue →
                  </Link>
                )}
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
