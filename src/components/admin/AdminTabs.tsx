'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'

type Tab = { label: string; href: string }

type Props = {
  context: 'services' | 'devis' | 'team' | 'admin' | 'finance' | 'xeuy' | 'apresvente' | 'vendeurs'
}

const tabsByContext: Record<Props['context'], Tab[]> = {
  // Fusion finance (chantier consolidation 08/12) : les 5 pages coquilles
  // montent chacune un composant autonome de la même réalité caisse/facturation —
  // elles se comportent désormais comme les onglets d'une même page Finance,
  // sans changer d'URL (liens profonds préservés). Rapprochement bancaire reste
  // une sous-page de Trésorerie, volontairement hors onglets.
  finance: [
    { label: 'Trésorerie 360°', href: '/admin/tresorerie' },
    { label: 'Devis', href: '/admin/devis' },
    { label: 'Factures', href: '/admin/factures' },
    { label: 'Dépenses', href: '/admin/depenses' },
    { label: 'Comptabilité', href: '/admin/comptabilite' }
  ],
  // Console Xeuy Bi (chantier consolidation 08/12) : 7 pages plateforme
  // éclatées en entrées de menu — même réalité d'exploitation de l'app.
  // Ordre métier : mesure, flux de points, validations, réglages.
  xeuy: [
    { label: 'Vue d’ensemble', href: '/admin/platform' },
    { label: 'Analytics', href: '/admin/platform/analytics' },
    { label: 'Wallets', href: '/admin/platform/wallets' },
    { label: 'Transactions', href: '/admin/platform/transactions' },
    { label: 'Remboursements', href: '/admin/platform/remboursements' },
    { label: 'KYC', href: '/admin/platform/kyc' },
    { label: 'Visibilité', href: '/admin/platform/visibility' },
    { label: 'Configuration', href: '/admin/platform/config' }
  ],
  // Après-vente marketplace (consolidation 08/12) : le cycle post-commande.
  // NB : garanties garde son thème sombre — pas de barre insérée dans sa page
  // tant qu'elle n'est pas harmonisée, mais l'onglet y mène.
  apresvente: [
    { label: 'Retours & litiges', href: '/admin/marketplace/retours' },
    { label: 'Remboursements', href: '/admin/marketplace/remboursements' },
    { label: 'Garanties', href: '/admin/garanties' },
    { label: 'Avis produits', href: '/admin/marketplace/avis' }
  ],
  // Cycle vendeur : validation, comptes et animation du réseau.
  vendeurs: [
    { label: 'Boutiques & retraits', href: '/admin/marketplace/shops' },
    { label: 'Comptes Pro', href: '/admin/marketplace/comptes-pro' },
    { label: 'Ambassadeurs', href: '/admin/marketplace/ambassadeurs' }
  ],
  services: [
    { label: 'Produits', href: '/admin/produits' },
    { label: 'Prix', href: '/admin/prices' },
    { label: 'Pricing B2B', href: '/admin/produits/b2b-pricing' }
  ],
  devis: [
    { label: 'Devis', href: '/admin/devis' },
    { label: 'Projets', href: '/admin/projects' }
  ],
  team: [
    { label: 'Planning', href: '/admin/planning' },
    { label: 'Techniciens', href: '/admin/technicians' },
    { label: 'Affectations', href: '/admin/planning/assignations' }
  ],
  admin: [
    { label: 'Clients marketplace', href: '/admin/users?userCategory=MARKETPLACE_CLIENT' },
    { label: 'Clients entreprise', href: '/admin/users?userCategory=ENTERPRISE_CLIENT' },
    { label: 'Utilisateurs plateforme', href: '/admin/users?userCategory=PLATFORM_USER' },
    { label: 'Paramètres', href: '/admin/migration' }
  ]
}

export default function AdminTabs({ context }: Props) {
  const pathname = usePathname()
  const [search, setSearch] = useState('')
  const tabs = tabsByContext[context]

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setSearch(window.location.search)
    }
  }, [pathname])

  if (!Array.isArray(tabs) || tabs.length === 0) {
    return null
  }

  const bestMatch = tabs
    .map(t => t.href.split('?')[0])
    .filter(p => pathname === p || pathname.startsWith(p + '/'))
    .sort((a, b) => b.length - a.length)[0] ?? null

  return (
    <div className="border-b border-stone-200 mb-6">
      <div className="flex items-center gap-2 overflow-x-auto">
        {tabs.map((tab, index) => {
          const [tabPath, tabQuery = ''] = tab.href.split('?')
          // Le plus long préfixe gagne — sinon un onglet racine (ex. la vue
          // d'ensemble /admin/platform) resterait actif sur tous ses frères.
          let active = tabPath === bestMatch

          if (active && tabQuery) {
            const expectedParams = new URLSearchParams(tabQuery)
            const currentParams = new URLSearchParams(search)
            active = Array.from(expectedParams.entries()).every(([key, value]) => currentParams.get(key) === value)
          }

          return (
            <Link
              key={`${tab.href}-${tab.label}-${index}`}
              href={tab.href}
              className={`px-3 py-2 rounded-t-lg text-sm font-medium border-b-2 -mb-px shrink-0 whitespace-nowrap ${
                active ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-stone-600 hover:text-stone-900'
              }`}
            >
              {tab.label}
            </Link>
          )
        })}
      </div>
    </div>
  )
}


