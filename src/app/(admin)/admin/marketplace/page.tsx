'use client'

// Vue d'ensemble DDM+ — landing dense de l'espace marketplace, même
// pattern que corporate : strip « À traiter », stats compactes cliquables,
// accès rapides. L'ancien contenu (missions de maintenance corporate,
// mal placé) vit désormais dans /admin/maintenance/missions.
import { useEffect, useState, type ComponentType } from 'react'
import Link from 'next/link'
import {
  ArrowRight, ShoppingBag, Store, PackageCheck, RotateCcw,
  Star, Users, GitBranch
} from 'lucide-react'
import EspaceActionStrip from '@/components/admin/EspaceActionStrip'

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

export default function MarketplaceOverviewPage() {
  const [loading, setLoading] = useState(true)
  const [ordersPending, setOrdersPending] = useState(0)
  const [ordersToday, setOrdersToday] = useState(0)
  const [shopsPending, setShopsPending] = useState(0)
  const [returnsPending, setReturnsPending] = useState(0)

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const [ordersRes, shopsRes, returnsRes] = await Promise.all([
          fetch('/api/admin/orders', { credentials: 'include' }),
          fetch('/api/admin/shops?status=pending', { credentials: 'include' }),
          fetch('/api/returns?status=requested', { credentials: 'include' })
        ])
        const orders = ordersRes.ok ? await ordersRes.json() : null
        const shops = shopsRes.ok ? await shopsRes.json() : null
        const returns = returnsRes.ok ? await returnsRes.json() : null
        if (cancelled) return

        if (Array.isArray(orders?.orders)) {
          const today = new Date().toDateString()
          setOrdersToday(orders.orders.filter((o: any) => o.createdAt && new Date(o.createdAt).toDateString() === today).length)
          setOrdersPending(orders.orders.filter((o: any) => ['pending', 'paid', 'processing'].includes(String(o.status)) && !o.deliveredAt).length)
        }
        setShopsPending(shops?.total ?? shops?.shops?.length ?? (Array.isArray(shops) ? shops.length : 0))
        setReturnsPending(returns?.total ?? returns?.returns?.length ?? (Array.isArray(returns) ? returns.length : 0))
      } catch {
        // landing best-effort — les pages spécialisées restent accessibles
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Marketplace — vue d'ensemble</h1>
          <p className="text-sm text-stone-500 mt-1">DDM+ : commandes, boutiques, après-vente et réseau de vendeurs.</p>
        </div>
      </div>

      <EspaceActionStrip espace="marketplace" />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
        <StatCard
          icon={ShoppingBag}
          label="Commandes du jour"
          value={loading ? '—' : ordersToday}
          href="/admin/commandes"
          tone="emerald"
        />
        <StatCard
          icon={PackageCheck}
          label="Commandes à traiter"
          value={loading ? '—' : ordersPending}
          href="/admin/commandes"
          tone={ordersPending > 0 ? 'amber' : 'stone'}
        />
        <StatCard
          icon={Store}
          label="Boutiques en attente"
          value={loading ? '—' : shopsPending}
          href="/admin/marketplace/shops"
          tone={shopsPending > 0 ? 'amber' : 'stone'}
        />
        <StatCard
          icon={RotateCcw}
          label="Retours demandés"
          value={loading ? '—' : returnsPending}
          href="/admin/marketplace/retours"
          tone={returnsPending > 0 ? 'amber' : 'stone'}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { href: '/admin/marketplace/retours', icon: RotateCcw, label: 'Après-vente', desc: 'Retours, remboursements, garanties, avis' },
          { href: '/admin/marketplace/shops', icon: Store, label: 'Cycle vendeur', desc: 'Boutiques, comptes pro, ambassadeurs' },
          { href: '/admin/produits', icon: PackageCheck, label: 'Catalogue produits', desc: 'Publication et validation' },
          { href: '/admin/marketplace/tunnel', icon: GitBranch, label: 'Tunnel & apporteurs', desc: 'Conversion et attribution' },
          { href: '/admin/marketplace/ambassadeurs', icon: Users, label: 'Réseau ambassadeurs', desc: 'Commissions et versements' },
          { href: '/admin/marketplace/avis', icon: Star, label: 'Avis produits', desc: 'Modération des avis clients' }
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
