'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import {
  RefreshCw,
  Building2,
  ArrowRight,
  ShieldCheck,
  FileText,
  AlertCircle,
  Plus,
  FolderKanban,
  Users2,
  Wallet,
  Wrench,
  type LucideIcon
} from 'lucide-react'

/**
 * Corporate — vue d'ensemble.
 * Landing de l'espace : orienter, résumer, agir. Dense et compacte
 * (exigence propriétaire : pas de grandes cartes peu informatives) —
 * le détail de chaque flux vit dans sa page dédiée, liée depuis les lignes.
 */

type ProjectHighlight = {
  id: string
  name: string
  client: string
  status: string
  serviceType?: string
  progress?: number
}

type ClientRow = {
  id: string
  name: string
  company?: string
  activeContracts: number
}

type ContractRow = {
  id: string
  name: string
  clientName: string
  status: string
  annualPrice: number
  daysUntilExpiration: number | null
  isNearExpiration: boolean
  isExpired: boolean
}

type QueueItem = {
  id: string
  espace: string
  label: string
  count: number
  href: string
  priority: 'high' | 'medium' | 'low'
}

function formatFcfa(value: number) {
  if (!Number.isFinite(value) || value <= 0) return '0 F'
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)} M F`
  if (value >= 1_000) return `${Math.round(value / 1_000)} K F`
  return `${value.toLocaleString('fr-FR')} F`
}

function expirationLabel(days: number | null, isExpired: boolean) {
  if (isExpired || (days !== null && days < 0)) return { text: 'Expiré', cls: 'bg-red-100 text-red-700' }
  if (days === null) return { text: '—', cls: 'bg-stone-100 text-stone-500' }
  if (days === 0) return { text: "Aujourd'hui", cls: 'bg-red-100 text-red-700' }
  if (days <= 30) return { text: `${days} j`, cls: 'bg-red-100 text-red-700' }
  if (days <= 60) return { text: `${days} j`, cls: 'bg-amber-100 text-amber-700' }
  return { text: `${days} j`, cls: 'bg-stone-100 text-stone-600' }
}

function StatCard({ icon: Icon, label, value, sub, href, tone = 'stone' }: {
  icon: LucideIcon
  label: string
  value: string | number
  sub?: string
  href: string
  tone?: 'emerald' | 'amber' | 'stone'
}) {
  const tones = {
    emerald: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    stone: 'bg-stone-100 text-stone-600'
  }
  return (
    <Link href={href} className="group bg-white rounded-xl border border-stone-200 p-4 hover:border-emerald-300 hover:shadow-sm transition-all">
      <div className="flex items-center justify-between mb-2">
        <span className={`inline-flex h-7 w-7 items-center justify-center rounded-lg ${tones[tone]}`}>
          <Icon className="h-4 w-4" />
        </span>
        <ArrowRight className="h-3.5 w-3.5 text-stone-300 group-hover:text-emerald-600 transition-colors" />
      </div>
      <p className="text-2xl font-bold text-stone-900 tabular-nums leading-none">{value}</p>
      <p className="mt-1.5 text-xs font-medium text-stone-500">{label}</p>
      {sub && <p className="text-[11px] text-stone-400 mt-0.5">{sub}</p>}
    </Link>
  )
}

function SectionCard({ title, count, href, children }: {
  title: string
  count?: number
  href: string
  children: React.ReactNode
}) {
  return (
    <section className="bg-white rounded-xl border border-stone-200 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-stone-100">
        <h2 className="text-sm font-semibold text-stone-900 flex items-center gap-2">
          {title}
          {typeof count === 'number' && count > 0 && (
            <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-stone-100 text-stone-600 text-[11px] font-bold tabular-nums">{count}</span>
          )}
        </h2>
        <Link href={href} className="text-xs font-medium text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1">
          Voir tout <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
      {children}
    </section>
  )
}

function EmptyRow({ text }: { text: string }) {
  return <p className="px-4 py-6 text-center text-xs text-stone-400">{text}</p>
}

export default function CorporateOverview() {
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null)
  const [quotesCount, setQuotesCount] = useState(0)
  const [projects, setProjects] = useState<ProjectHighlight[]>([])
  const [projectsTotal, setProjectsTotal] = useState(0)
  const [techs, setTechs] = useState({ total: 0, available: 0 })
  const [clients, setClients] = useState<ClientRow[]>([])
  const [clientsTotal, setClientsTotal] = useState(0)
  const [contracts, setContracts] = useState<ContractRow[]>([])
  const [contractStats, setContractStats] = useState({ active: 0, expiringSoon: 0, annualRevenue: 0 })
  const [actions, setActions] = useState<QueueItem[]>([])

  const loadDashboardData = async () => {
    setRefreshing(true)
    try {
      const [quotesRes, projectsRes, techListRes, techAvailableRes, clientsRes, contractsRes, queueRes] = await Promise.all([
        fetch('/api/quotes', { credentials: 'include' }),
        fetch('/api/projects?status=in_progress&limit=6', { credentials: 'include' }),
        fetch('/api/technicians?limit=1', { credentials: 'include' }),
        fetch('/api/technicians?available=true&limit=1', { credentials: 'include' }),
        fetch('/api/tech/clients?limit=5', { credentials: 'include' }),
        fetch('/api/maintenance/contracts?status=all', { credentials: 'include' }),
        fetch('/api/admin/action-queue', { credentials: 'include' })
      ])

      const quotesData = quotesRes.ok ? await quotesRes.json() : null
      const projectsData = projectsRes.ok ? await projectsRes.json() : null
      const techListData = techListRes.ok ? await techListRes.json() : null
      const techAvailableData = techAvailableRes.ok ? await techAvailableRes.json() : null
      const clientsData = clientsRes.ok ? await clientsRes.json() : null
      const contractsData = contractsRes.ok ? await contractsRes.json() : null
      const queueData = queueRes.ok ? await queueRes.json() : null

      setQuotesCount(quotesData?.items?.length || 0)

      if (Array.isArray(projectsData?.projects)) {
        setProjectsTotal(projectsData.total || projectsData.projects.length)
        setProjects(projectsData.projects.slice(0, 5).map((p: any) => ({
          id: p._id || p.id,
          name: p.name,
          client: p.clientId?.name || p.client?.name || 'Client',
          status: String(p.status || 'in_progress'),
          serviceType: p.serviceType,
          progress: typeof p.progress === 'number' ? p.progress : undefined
        })))
      }

      setTechs({
        total: techListData?.total || 0,
        available: techAvailableData?.total || 0
      })

      if (clientsData?.success) {
        setClientsTotal(clientsData.metrics?.totalClients || 0)
        setClients(Array.isArray(clientsData.clients) ? clientsData.clients.map((c: any) => ({
          id: c.id,
          name: c.company || c.name,
          company: c.company,
          activeContracts: Array.isArray(c.activeContracts) ? c.activeContracts.length : 0
        })) : [])
      }

      if (contractsData?.success && Array.isArray(contractsData.contracts)) {
        const rows: ContractRow[] = contractsData.contracts.map((c: any) => ({
          id: c._id?.toString() || c.contractNumber,
          name: c.name || 'Contrat de maintenance',
          clientName: c.clientId?.company || c.clientId?.name || c.client?.name || 'Client',
          status: String(c.status || 'draft').toLowerCase(),
          annualPrice: c.annualPrice || 0,
          daysUntilExpiration: typeof c.daysUntilExpiration === 'number' ? c.daysUntilExpiration : null,
          isNearExpiration: Boolean(c.isNearExpiration),
          isExpired: Boolean(c.isExpired)
        }))
        const active = rows.filter(c => c.status === 'active')
        const expiring = active.filter(c => c.isNearExpiration).length
        const revenue = active.reduce((sum, c) => sum + c.annualPrice, 0)
        setContractStats({ active: active.length, expiringSoon: expiring, annualRevenue: revenue })

        // Les contrats qui demandent une action d'abord : expirés, puis plus proches échéances
        const sorted = [...rows]
          .filter(c => c.status === 'active' || c.isExpired)
          .sort((a, b) => (a.daysUntilExpiration ?? 9999) - (b.daysUntilExpiration ?? 9999))
        setContracts(sorted.slice(0, 6))
      }

      if (Array.isArray(queueData?.items)) {
        setActions(queueData.items.filter((item: QueueItem) => item.espace === 'corporate'))
      }
    } catch (error) {
      console.error('Erreur chargement vue d\'ensemble:', error)
    } finally {
      setLastUpdatedAt(new Date())
      setRefreshing(false)
      setLoading(false)
    }
  }

  useEffect(() => {
    loadDashboardData()
  }, [])

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-emerald-600 border-t-transparent" />
      </div>
    )
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      {/* En-tête compact */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-stone-900">Corporate — vue d'ensemble</h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Projets, clients et maintenance B2B
            {lastUpdatedAt && ` · à jour ${lastUpdatedAt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={loadDashboardData}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-stone-600 bg-white border border-stone-200 rounded-lg hover:bg-stone-50 disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
          <Link
            href="/admin/devis"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            Nouveau devis
          </Link>
        </div>
      </div>

      {/* À traiter — les actions corporate de la file transversale */}
      {actions.length > 0 && (
        <div className="bg-white rounded-xl border border-stone-200 divide-y divide-stone-100">
          {actions.map(action => (
            <Link
              key={action.id}
              href={action.href}
              className="flex items-center gap-3 px-4 py-2.5 hover:bg-stone-50 transition-colors group"
            >
              <span className={`inline-flex items-center justify-center min-w-6 h-6 px-1.5 rounded-lg text-xs font-bold tabular-nums ${
                action.priority === 'high' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'
              }`}>
                {action.count}
              </span>
              <span className="flex-1 text-sm text-stone-700 truncate">
                {action.label}
              </span>
              <ArrowRight className="h-4 w-4 text-stone-300 group-hover:text-emerald-600 transition-colors shrink-0" />
            </Link>
          ))}
        </div>
      )}

      {/* Statistiques clés — strip dense */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        <StatCard icon={FileText} label="Devis" value={quotesCount} href="/admin/devis" />
        <StatCard icon={FolderKanban} label="Projets actifs" value={projectsTotal} href="/admin/projects" tone="emerald" />
        <StatCard icon={Wrench} label="Techniciens dispo" value={`${techs.available}/${techs.total}`} href="/admin/technicians" />
        <StatCard icon={Building2} label="Clients B2B" value={clientsTotal} href="/admin/clients" />
        <StatCard
          icon={ShieldCheck}
          label="Contrats actifs"
          value={contractStats.active}
          sub={contractStats.expiringSoon > 0 ? `${contractStats.expiringSoon} à renouveler` : undefined}
          href="/admin/maintenance"
          tone={contractStats.expiringSoon > 0 ? 'amber' : 'stone'}
        />
        <StatCard icon={Wallet} label="CA maintenance / an" value={formatFcfa(contractStats.annualRevenue)} href="/admin/maintenance" tone="emerald" />
      </div>

      {/* Listes opérationnelles denses */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SectionCard title="Projets en cours" count={projectsTotal} href="/admin/projects">
          {projects.length === 0 ? <EmptyRow text="Aucun projet en cours" /> : (
            <ul className="divide-y divide-stone-100">
              {projects.map(project => (
                <li key={project.id}>
                  <Link href={`/admin/projects/${project.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-stone-50 transition-colors">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-stone-900 truncate">{project.name}</p>
                      <p className="text-xs text-stone-500 truncate">{project.client}{project.serviceType ? ` · ${project.serviceType}` : ''}</p>
                    </div>
                    {typeof project.progress === 'number' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="w-16 h-1.5 rounded-full bg-stone-100 overflow-hidden">
                          <div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.min(100, project.progress)}%` }} />
                        </div>
                        <span className="text-xs text-stone-500 tabular-nums w-8 text-right">{project.progress}%</span>
                      </div>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="Contrats à suivre" count={contractStats.expiringSoon} href="/admin/maintenance">
          {contracts.length === 0 ? <EmptyRow text="Aucun contrat actif" /> : (
            <ul className="divide-y divide-stone-100">
              {contracts.map(contract => {
                const exp = expirationLabel(contract.daysUntilExpiration, contract.isExpired)
                return (
                  <li key={contract.id}>
                    <Link href="/admin/maintenance" className="flex items-center gap-3 px-4 py-2.5 hover:bg-stone-50 transition-colors">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-stone-900 truncate">{contract.clientName}</p>
                        <p className="text-xs text-stone-500 truncate">{contract.name} · {formatFcfa(contract.annualPrice)}/an</p>
                      </div>
                      <span className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums ${exp.cls}`}>
                        {exp.text}
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="Clients récents" count={clientsTotal} href="/admin/clients">
          {clients.length === 0 ? <EmptyRow text="Aucun client" /> : (
            <ul className="divide-y divide-stone-100">
              {clients.map(client => (
                <li key={client.id}>
                  <Link href="/admin/clients" className="flex items-center gap-3 px-4 py-2.5 hover:bg-stone-50 transition-colors">
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 text-xs font-bold">
                      {(client.name || '?').slice(0, 1).toUpperCase()}
                    </span>
                    <span className="flex-1 text-sm font-medium text-stone-900 truncate">{client.name}</span>
                    {client.activeContracts > 0 && (
                      <span className="shrink-0 text-xs text-stone-500">{client.activeContracts} contrat{client.activeContracts > 1 ? 's' : ''}</span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="Accès rapides" href="/admin/planning">
          <ul className="divide-y divide-stone-100">
            {[
              { href: '/admin/planning', icon: FolderKanban, label: 'Planning des interventions', desc: 'Affectations de l’équipe terrain' },
              { href: '/admin/receptions', icon: FileText, label: 'Réceptions & PV', desc: 'Procès-verbaux en attente de réponse' },
              { href: '/admin/factures', icon: Wallet, label: 'Factures', desc: 'Facturation et règlements' },
              { href: '/admin/tresorerie', icon: AlertCircle, label: 'Trésorerie 360°', desc: 'Encaissements, dépenses, rapprochement' }
            ].map(link => (
              <li key={link.href}>
                <Link href={link.href} className="flex items-center gap-3 px-4 py-2.5 hover:bg-stone-50 transition-colors group">
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-stone-600 group-hover:bg-emerald-50 group-hover:text-emerald-700 transition-colors">
                    <link.icon className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-stone-900 truncate">{link.label}</p>
                    <p className="text-xs text-stone-500 truncate">{link.desc}</p>
                  </div>
                  <ArrowRight className="h-4 w-4 text-stone-300 group-hover:text-emerald-600 transition-colors shrink-0" />
                </Link>
              </li>
            ))}
          </ul>
        </SectionCard>
      </div>

      {/* Satisfaction — repère discret, pas une carte large */}
      <p className="text-xs text-stone-400 flex items-center gap-1.5 pt-1">
        <Users2 className="h-3.5 w-3.5" />
        Satisfaction client et rapports d'intervention : espaces dédiés dans la navigation (Corporate › Clients &amp; Équipe, Corporate › Maintenance).
      </p>
    </div>
  )
}
