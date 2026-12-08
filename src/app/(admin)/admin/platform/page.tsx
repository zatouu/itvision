'use client'

// Vue d'ensemble Xeuy Bi — landing dense de l'espace, même pattern que
// /admin/corporate : strip « À traiter », stats compactes cliquables,
// accès rapides. Les flux détaillés restent dans les onglets (analytics,
// wallets, transactions, remboursements, KYC, visibilité, configuration).
import { useEffect, useState, type ComponentType } from 'react'
import Link from 'next/link'
import {
  ArrowRight, Wallet, ShieldCheck, HandCoins, ArrowLeftRight,
  Eye, Settings, BarChart3
} from 'lucide-react'
import EspaceActionStrip from '@/components/admin/EspaceActionStrip'
import AdminTabs from '@/components/admin/AdminTabs'

function StatCard({ icon: Icon, label, value, sub, href, tone = 'stone' }: {
  icon: ComponentType<{ className?: string }>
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

export default function PlatformOverviewPage() {
  const [loading, setLoading] = useState(true)
  const [walletsCount, setWalletsCount] = useState(0)
  const [kycPending, setKycPending] = useState(0)
  const [refundsPending, setRefundsPending] = useState(0)
  const [withdrawalsPending, setWithdrawalsPending] = useState(0)

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const [walletsRes, kycRes, refundsRes, withdrawalsRes] = await Promise.all([
          fetch('/api/admin/platform/wallets?limit=1', { credentials: 'include' }),
          fetch('/api/admin/kyc?status=pending', { credentials: 'include' }),
          fetch('/api/admin/platform/refunds?status=pending', { credentials: 'include' }),
          fetch('/api/admin/withdrawals?status=pending&limit=100', { credentials: 'include' })
        ])
        const wallets = walletsRes.ok ? await walletsRes.json() : null
        const kyc = kycRes.ok ? await kycRes.json() : null
        const refunds = refundsRes.ok ? await refundsRes.json() : null
        const withdrawals = withdrawalsRes.ok ? await withdrawalsRes.json() : null
        if (cancelled) return

        setWalletsCount(wallets?.total ?? wallets?.items?.length ?? wallets?.wallets?.length ?? 0)
        setKycPending(kyc?.total ?? kyc?.items?.length ?? (Array.isArray(kyc) ? kyc.length : 0))
        setRefundsPending(refunds?.total ?? refunds?.items?.length ?? (Array.isArray(refunds) ? refunds.length : 0))
        setWithdrawalsPending(withdrawals?.total ?? withdrawals?.items?.length ?? (Array.isArray(withdrawals) ? withdrawals.length : 0))
      } catch {
        // landing best-effort — les onglets restent accessibles
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <AdminTabs context="xeuy" />

      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Xeuy Bi — vue d'ensemble</h1>
          <p className="text-sm text-stone-500 mt-1">Points, validations et flux de la plateforme.</p>
        </div>
      </div>

      <EspaceActionStrip espace="xeuybi" />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
        <StatCard
          icon={Wallet}
          label="Wallets"
          value={loading ? '—' : walletsCount}
          href="/admin/platform/wallets"
          tone="emerald"
        />
        <StatCard
          icon={ShieldCheck}
          label="KYC en attente"
          value={loading ? '—' : kycPending}
          href="/admin/platform/kyc"
          tone={kycPending > 0 ? 'amber' : 'stone'}
        />
        <StatCard
          icon={HandCoins}
          label="Remboursements en attente"
          value={loading ? '—' : refundsPending}
          href="/admin/platform/remboursements"
          tone={refundsPending > 0 ? 'amber' : 'stone'}
        />
        <StatCard
          icon={ArrowLeftRight}
          label="Retraits en attente"
          value={loading ? '—' : withdrawalsPending}
          href="/admin/platform/remboursements"
          tone={withdrawalsPending > 0 ? 'amber' : 'stone'}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { href: '/admin/platform/transactions', icon: ArrowLeftRight, label: 'Transactions points', desc: 'Mouvements de la plateforme' },
          { href: '/admin/platform/analytics', icon: BarChart3, label: 'Analytics', desc: 'Mesure d’usage et revenus' },
          { href: '/admin/platform/visibility', icon: Eye, label: 'Visibilité', desc: 'Mise en avant des prestataires' },
          { href: '/admin/platform/config', icon: Settings, label: 'Configuration', desc: 'Paramètres de monétisation' }
        ].map(({ href, icon: Icon, label, desc }) => (
          <Link key={href} href={href} className="group flex items-center gap-3 bg-white rounded-xl border border-stone-200 px-4 py-3 hover:border-emerald-300 hover:shadow-sm transition-all">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-stone-100 text-stone-600 shrink-0">
              <Icon className="h-4 w-4" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-medium text-stone-800 truncate">{label}</span>
              <span className="block text-xs text-stone-500 truncate">{desc}</span>
            </span>
            <ArrowRight className="h-4 w-4 text-stone-300 group-hover:text-emerald-600 transition-colors shrink-0" />
          </Link>
        ))}
      </div>
    </div>
  )
}
