'use client'

import { usePathname } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import {
  Factory,
  LayoutDashboard,
  BarChart3,
  BookOpen,
  FileText,
  FileCheck2,
  Users,
  Building2,
  Package,
  Wrench,
  Calculator,
  Briefcase,
  AlertCircle,
  Settings,
  CreditCard, QrCode,
  ChevronRight,
  ChevronDown,
  ChevronLeft,
  Menu,
  ShoppingCart,
  UsersRound,
  Receipt,
  ClipboardCheck,
  Calendar,
  FolderKanban,
  Shield,
  Download,
  Tags,
  ListChecks,
  Wallet,
  TrendingDown,
  Banknote,
  Star,
  Mail,
  Send,
  Globe,
  Search,
  ImageIcon,
  Eye,
  Scale,
  Store,
  Bot,
  Gift,
  MapPin
} from 'lucide-react'
import { useState, useEffect, useMemo } from 'react'
import { getPageRule } from '@/lib/domains'

interface MenuItem {
  id: string
  label: string
  icon: any
  href?: string
  children?: MenuItem[]
}

/**
 * Un lien de menu est visible si le registre domains.ts l'autorise pour ce rôle.
 * Rôle inconnu (chargement) → tout est visible (comportement historique).
 */
function canSeeHref(href: string | undefined, role: string | null): boolean {
  if (!href || !role) return true
  const rule = getPageRule(href.split('?')[0])
  if (!rule) return true
  const access = rule.access
  if (access === 'public' || access === 'auth') return true
  if ('staffRoles' in access) return access.staffRoles.includes(role)
  if ('profile' in access) return false
  return true
}

function filterItemsByRole(items: MenuItem[], role: string | null): MenuItem[] {
  return items
    .map(item => item.children
      ? { ...item, children: filterItemsByRole(item.children, role) }
      : item)
    .filter(item => item.children ? item.children.length > 0 : canSeeHref(item.href, role))
}

function filterSectionsByRole(sections: MenuSection[], role: string | null): MenuSection[] {
  if (!role) return sections
  return sections
    .map(section => ({ ...section, items: filterItemsByRole(section.items, role) }))
    .filter(section => section.items.length > 0)
}

interface MenuSection {
  id: string
  label: string
  icon: any
  color: 'gray' | 'blue' | 'purple' | 'emerald' | 'slate'
  items: MenuItem[]
}

const SECTION_COLORS: Record<string, {
  activeBg: string; activeText: string; bar: string; header: string; dot: string; collapsedBar: string
}> = {
  gray:    { activeBg: 'bg-stone-100',    activeText: 'text-stone-700',    bar: 'bg-stone-500',    header: 'text-stone-600',    dot: 'bg-stone-500',    collapsedBar: 'bg-stone-400' },
  blue:    { activeBg: 'bg-blue-50',     activeText: 'text-blue-700',   bar: 'bg-blue-500',    header: 'text-blue-600',    dot: 'bg-blue-500',    collapsedBar: 'bg-blue-400' },
  purple:  { activeBg: 'bg-purple-50',   activeText: 'text-purple-700', bar: 'bg-purple-500',  header: 'text-purple-600',  dot: 'bg-purple-500',  collapsedBar: 'bg-purple-400' },
  emerald: { activeBg: 'bg-emerald-50',  activeText: 'text-emerald-700',bar: 'bg-emerald-500', header: 'text-emerald-600', dot: 'bg-emerald-500', collapsedBar: 'bg-emerald-400' },
  slate:   { activeBg: 'bg-slate-100',   activeText: 'text-slate-700',  bar: 'bg-slate-500',   header: 'text-slate-600',   dot: 'bg-slate-500',   collapsedBar: 'bg-slate-400' },
}

const menuSections: MenuSection[] = [
  // ─── COMMUN / TRANSVERSE ──────────────────────────────────────
  {
    id: 'commun',
    label: 'Commun',
    icon: LayoutDashboard,
    color: 'gray',
    items: [
      {
        id: 'dashboard',
        label: 'Dashboard',
        icon: LayoutDashboard,
        href: '/admin'
      },
      {
        id: 'analytics',
        label: 'Analytics',
        icon: BarChart3,
        href: '/admin/analytics'
      },
      {
        id: 'tickets',
        label: 'Support',
        icon: AlertCircle,
        href: '/admin/tickets'
      },
      {
        id: 'copilot',
        label: 'Copilote IA',
        icon: Bot,
        href: '/admin/copilot'
      },
      {
        id: 'sourcing',
        label: 'Sourcing automatisé',
        icon: Globe,
        href: '/admin/sourcing'
      }
    ]
  },

  // ─── ITVISION CORPORATE (B2B Sécurité électronique) ───────────
  {
    id: 'corporate',
    label: 'ITVision Corporate',
    icon: Building2,
    color: 'blue',
    items: [
      {
        id: 'projets',
        label: 'Projets',
        icon: FolderKanban,
        href: '/admin/projects'
      },
      {
        id: 'receptions',
        label: 'Réceptions',
        icon: FileCheck2,
        href: '/admin/receptions'
      },
      {
        id: 'documents',
        label: 'Documents',
        icon: FileText,
        href: '/admin/documents'
      },
      {
        id: 'planning',
        label: 'Planning',
        icon: Calendar,
        href: '/admin/planning'
      },
      {
        id: 'clients-equipe',
        label: 'Clients & Équipe',
        icon: Users,
        children: [
          {
            id: 'clients-b2b',
            label: 'Clients B2B',
            icon: Users,
            href: '/admin/clients'
          },
          {
            id: 'techniciens',
            label: 'Techniciens',
            icon: Wrench,
            href: '/admin/technicians'
          },
          {
            id: 'satisfaction',
            label: 'Satisfaction clients',
            icon: Star,
            href: '/admin/satisfaction'
          },
          {
            id: 'catalogue-services',
            label: 'Catalogue services',
            icon: ListChecks,
            href: '/admin/catalog'
          }
        ]
      },
      {
        id: 'finance',
        label: 'Finance',
        icon: Wallet,
        children: [
          {
            id: 'tresorerie',
            label: 'Trésorerie 360°',
            icon: Wallet,
            href: '/admin/tresorerie'
          },
          {
            id: 'rapprochement',
            label: 'Rapprochement bancaire',
            icon: Banknote,
            href: '/admin/tresorerie/rapprochement'
          },
          {
            id: 'devis',
            label: 'Devis',
            icon: FileText,
            href: '/admin/devis'
          },
          {
            id: 'factures',
            label: 'Factures',
            icon: Receipt,
            href: '/admin/factures'
          },
          {
            id: 'depenses',
            label: 'Dépenses',
            icon: TrendingDown,
            href: '/admin/depenses'
          },
          {
            id: 'comptabilite',
            label: 'Comptabilité',
            icon: Calculator,
            href: '/admin/comptabilite'
          },
          {
            id: 'paiements-finance',
            label: 'Paiements',
            icon: Banknote,
            href: '/admin/paiements'
          }
        ]
      },
      {
        id: 'maintenance',
        label: 'Maintenance',
        icon: Wrench,
        children: [
          {
            id: 'maintenance-contrats',
            label: 'Contrats',
            icon: Wrench,
            href: '/admin/maintenance'
          },
          {
            id: 'maintenance-rapports',
            label: 'Rapports d\'intervention',
            icon: ClipboardCheck,
            href: '/admin/rapports'
          }
        ]
      },
      {
        id: 'prospects',
        label: 'Prospects B2B',
        icon: Mail,
        children: [
          {
            id: 'leads',
            label: 'Liste prospects',
            icon: Users,
            href: '/admin/prospects'
          },
          {
            id: 'campaigns',
            label: 'Campagnes email',
            icon: Send,
            href: '/admin/campaigns'
          }
        ]
      }
    ]
  },

  // ─── MARKETPLACE (Sourcing Chine) ─────────────────────────────
  {
    id: 'marketplace',
    label: 'Marketplace',
    icon: Briefcase,
    color: 'purple',
    items: [
      {
        id: 'marketplace-dashboard',
        label: 'Dashboard Marketplace',
        icon: Briefcase,
        href: '/admin/marketplace'
      },
      {
        id: 'marketplace-tunnel',
        label: 'Tunnel & apporteurs',
        icon: BarChart3,
        href: '/admin/marketplace/tunnel'
      },
      {
        id: 'vendeurs-boutiques',
        label: 'Boutiques & Vendeurs',
        icon: Store,
        children: [
          {
            id: 'boutiques-validation',
            label: 'Boutiques & retraits',
            icon: Store,
            href: '/admin/marketplace/shops'
          },
          {
            id: 'comptes-pro',
            label: 'Comptes Pro',
            icon: Shield,
            href: '/admin/marketplace/comptes-pro'
          },
          {
            id: 'retours-litiges',
            label: 'Retours & litiges',
            icon: Scale,
            href: '/admin/marketplace/retours'
          },
          {
            id: 'remboursements-ddm',
            label: 'Remboursements clients',
            icon: Wallet,
            href: '/admin/marketplace/remboursements'
          },
          {
            id: 'ambassadeurs-ddm',
            label: 'Ambassadeurs',
            icon: Gift,
            href: '/admin/marketplace/ambassadeurs'
          },
          {
            id: 'avis-produits',
            label: 'Avis produits',
            icon: Star,
            href: '/admin/marketplace/avis'
          },
          {
            id: 'points-retrait',
            label: 'Points de retrait',
            icon: MapPin,
            href: '/admin/marketplace/points-retrait'
          },
          {
            id: 'garanties',
            label: 'Garanties commandes',
            icon: Shield,
            href: '/admin/garanties'
          }
        ]
      },
      {
        id: 'produits',
        label: 'Produits',
        icon: Package,
        children: [
          {
            id: 'produits-liste',
            label: 'Liste produits',
            icon: ListChecks,
            href: '/admin/produits'
          },
          {
            id: 'produits-prix',
            label: 'Gestion des prix',
            icon: Tags,
            href: '/admin/prices'
          },
          {
            id: 'produits-b2b-pricing',
            label: 'Pricing B2B en masse',
            icon: Tags,
            href: '/admin/produits/b2b-pricing'
          },
          {
            id: 'produits-fournisseurs',
            label: 'Grilles fournisseurs',
            icon: Factory,
            href: '/admin/fournisseurs'
          }
        ]
      },
      {
        id: 'commandes',
        label: 'Commandes',
        icon: ShoppingCart,
        href: '/admin/commandes'
      },
      {
        id: 'achats-groupes',
        label: 'Achats Groupés',
        icon: UsersRound,
        href: '/admin/achats-groupes'
      },
      {
        id: 'sourcing-import',
        label: 'Sourcing & Import',
        icon: Download,
        children: [
          {
            id: 'achats-chine',
            label: 'Achats Chine',
            icon: Package,
            href: '/admin/achats-chine'
          },
          {
            id: 'fournisseurs',
            label: 'Grilles fournisseurs',
            icon: Factory,
            href: '/admin/fournisseurs'
          },
          {
            id: 'reconciliation',
            label: 'Réconciliation 1688',
            icon: Scale,
            href: '/admin/reconciliation'
          },
          {
            id: 'prix-alignes',
            label: 'Garantie meilleur prix',
            icon: Scale,
            href: '/admin/prix-alignes'
          },
          {
            id: 'marketplace-sourcing',
            label: 'Trouvez-moi (sourcing)',
            icon: Search,
            href: '/admin/market/sourcing-requests'
          }
        ]
      },
      {
        id: 'contenu-marketplace',
        label: 'Contenu',
        icon: ImageIcon,
        children: [
          {
            id: 'marketplace-promo-slides',
            label: 'Slides promotionnelles',
            icon: ImageIcon,
            href: '/admin/market/promo-slides'
          },
          {
            id: 'marketplace-image-embeddings',
            label: 'Recherche par image',
            icon: Search,
            href: '/admin/market/image-embeddings'
          }
        ]
      }
    ]
  },

  // ─── XEUY BI (App de services) ────────────────────────────────
  {
    id: 'xeuybi',
    label: 'Xeuy Bi',
    icon: Wrench,
    color: 'emerald',
    items: [
      {
        id: 'plateforme',
        label: 'Plateforme',
        icon: Globe,
        children: [
          {
            id: 'plateforme-config',
            label: 'Configuration',
            icon: Settings,
            href: '/admin/platform/config'
          },
          {
            id: 'plateforme-analytics',
            label: 'Analytics Mobile',
            icon: BarChart3,
            href: '/admin/platform/analytics'
          },
          {
            id: 'plateforme-wallets',
            label: 'Wallets',
            icon: Wallet,
            href: '/admin/platform/wallets'
          },
          {
            id: 'plateforme-transactions',
            label: 'Transactions Points',
            icon: CreditCard,
            href: '/admin/platform/transactions'
          },
          {
            id: 'plateforme-remboursements',
            label: 'Remboursements & retraits',
            icon: Wallet,
            href: '/admin/platform/remboursements'
          },
          {
            id: 'plateforme-kyc',
            label: 'KYC Prestataires',
            icon: Shield,
            href: '/admin/platform/kyc'
          },
          {
            id: 'plateforme-visibility',
            label: 'Visibilité & Notifications',
            icon: Eye,
            href: '/admin/platform/visibility'
          }
        ]
      },
      {
        id: 'services',
        label: 'Services & Litiges',
        icon: Wrench,
        children: [
          {
            id: 'services-disputes',
            label: 'Litiges',
            icon: Scale,
            href: '/admin/services/disputes'
          }
        ]
      },
    ]
  },

  // ─── UTILISATEURS & RÔLES (unifié — le rôle/catégorie détermine le scope) ──
  {
    id: 'comptes',
    label: 'Utilisateurs',
    icon: Users,
    color: 'slate',
    items: [
      {
        id: 'utilisateurs-roles',
        label: 'Utilisateurs et rôles',
        icon: Users,
        href: '/admin/users'
      }
    ]
  },

  // ─── SYSTÈME / ADMINISTRATION ─────────────────────────────────
  {
    id: 'systeme',
    label: 'Système',
    icon: Settings,
    color: 'slate',
    items: [
      {
        id: 'administration',
        label: 'Administration',
        icon: Settings,
        children: [
          {
            id: 'how-to',
            label: 'Guide d\'utilisation',
            icon: BookOpen,
            href: '/admin/administration/how-to'
          },
          {
            id: 'emails',
            label: 'Emails',
            icon: Mail,
            href: '/admin/emails'
          },
          {
            id: 'paiements',
            label: 'Paiements',
            icon: CreditCard,
            href: '/admin/paiements'
          },
          {
            id: 'paiements-qr',
            label: 'Paiements QR',
            icon: QrCode,
            href: '/admin/paiements-qr'
          },
          {
            id: 'migration',
            label: 'Paramètres / Migration',
            icon: Settings,
            href: '/admin/migration'
          }
        ]
      }
    ]
  }
]

export default function AdminSidebar() {
  const pathname = usePathname()
  const [search, setSearch] = useState('')
  const [openMenus, setOpenMenus] = useState<string[]>(['administration'])
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [role, setRole] = useState<string | null>(null)

  // Rôle du staff connecté → le menu suit le registre domains.ts
  // (un ACCOUNTANT ne voit pas les sections marketplace/Xeuy, etc.)
  useEffect(() => {
    fetch('/api/auth/login', { credentials: 'include' })
      .then(r => r.ok ? r.json() : null)
      .then(d => setRole(String(d?.user?.role || '').toUpperCase() || null))
      .catch(() => {})
  }, [])

  const visibleSections = useMemo(
    () => filterSectionsByRole(menuSections, role),
    [role]
  )

  const isActive = (href?: string) => {
    if (!href) return false
    const [targetPath, targetQuery = ''] = href.split('?')

    if (targetPath === '/admin' || targetPath === '/admin/marketplace') {
      return pathname === targetPath
    }

    const active = pathname.startsWith(targetPath)
    if (!active) return false

    if (!targetQuery) {
      // "Tous les comptes" n'est actif que si aucun filtre de catégorie n'est posé
      if (targetPath === '/admin/users' && new URLSearchParams(search).has('userCategory')) return false
      return true
    }

    const expectedParams = new URLSearchParams(targetQuery)
    const currentParams = new URLSearchParams(search)
    return Array.from(expectedParams.entries()).every(([key, value]) => currentParams.get(key) === value)
  }

  const hasActiveChild = (item: MenuItem): boolean => {
    if (item.href && isActive(item.href)) return true
    if (item.children) {
      return item.children.some(child => hasActiveChild(child))
    }
    return false
  }

  // Charger l'état de collapse depuis localStorage
  useEffect(() => {
    const saved = localStorage.getItem('admin-sidebar-collapsed')
    if (saved !== null) {
      setIsCollapsed(saved === 'true')
    }
  }, [])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setSearch(window.location.search)
    }
    // Auto-expand any submenu whose child is active
    const activeParents: string[] = []
    for (const section of visibleSections) {
      for (const item of section.items) {
        if (item.children && hasActiveChild(item)) {
          activeParents.push(item.id)
        }
      }
    }
    if (activeParents.length > 0) {
      setOpenMenus(prev => {
        const merged = new Set([...prev, ...activeParents])
        return Array.from(merged)
      })
    }
  }, [pathname])

  // Ouvrir/fermer le menu sur mobile depuis le header
  useEffect(() => {
    const onToggle = () => setMobileOpen(prev => !prev)
    window.addEventListener('admin:toggle-mobile', onToggle)
    return () => window.removeEventListener('admin:toggle-mobile', onToggle)
  }, [])

  // Sauvegarder l'état de collapse
  const toggleCollapse = () => {
    const newState = !isCollapsed
    setIsCollapsed(newState)
    localStorage.setItem('admin-sidebar-collapsed', String(newState))
  }

  const toggleMenu = (menuId: string) => {
    setOpenMenus(prev =>
      prev.includes(menuId)
        ? prev.filter(id => id !== menuId)
        : [...prev, menuId]
    )
  }

  const renderMenuItem = (item: MenuItem, level: number = 0, colors?: { activeBg: string; activeText: string }) => {
    const hasChildren = item.children && item.children.length > 0
    const isOpen = openMenus.includes(item.id)
    const active = isActive(item.href) || hasActiveChild(item)
    const activeBg = colors?.activeBg || 'bg-stone-100'
    const activeText = colors?.activeText || 'text-stone-700'

    if (hasChildren) {
      return (
        <div key={item.id}>
          <button
            onClick={() => !isCollapsed && toggleMenu(item.id)}
            title={isCollapsed ? item.label : undefined}
            className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg transition-colors ${
              active
                ? `${activeBg} ${activeText}`
                : 'text-stone-700 hover:bg-stone-50'
            } ${isCollapsed ? 'justify-center' : ''}`}
          >
            <div className={`flex items-center ${isCollapsed ? '' : 'gap-3'}`}>
              <item.icon className="h-5 w-5 flex-shrink-0" />
              {!isCollapsed && <span className="font-medium text-sm">{item.label}</span>}
            </div>
            {!isCollapsed && (
              isOpen ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )
            )}
          </button>
          {isOpen && !isCollapsed && (
            <div className="ml-4 mt-1 space-y-1 border-l-2 border-stone-200 pl-3">
              {item.children!.map(child => renderMenuItem(child, level + 1, colors))}
            </div>
          )}
        </div>
      )
    }

    return (
      <Link
        key={item.id}
        href={item.href || '#'}
        onClick={() => setMobileOpen(false)}
        title={isCollapsed ? item.label : undefined}
        className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-3'} px-3 py-2.5 rounded-lg transition-colors ${
          active
            ? `${activeBg} ${activeText} font-medium`
            : 'text-stone-700 hover:bg-stone-50'
        }`}
        style={!isCollapsed ? { paddingLeft: `${12 + level * 12}px` } : undefined}
      >
        <item.icon className="h-5 w-5 flex-shrink-0" />
        {!isCollapsed && <span className="text-sm">{item.label}</span>}
      </Link>
    )
  }

  const renderSection = (section: MenuSection) => {
    const sectionActive = section.items.some(item => hasActiveChild(item))
    const c = SECTION_COLORS[section.color]

    return (
      <div key={section.id} className="space-y-1">
        {/* Section header */}
        {!isCollapsed ? (
          <div className="flex items-center gap-2 px-3 pt-4 pb-1.5">
            <div className={`w-1 h-4 rounded-full ${c.bar}`} />
            <span className={`text-[11px] font-bold uppercase tracking-wider ${c.header}`}>
              {section.label}
            </span>
            {sectionActive && (
              <div className={`ml-auto w-1.5 h-1.5 rounded-full ${c.dot} animate-pulse`} />
            )}
          </div>
        ) : (
          <div className="pt-3 pb-1 flex justify-center">
            <div className={`w-6 h-0.5 rounded-full ${c.collapsedBar}`} />
          </div>
        )}
        {/* Section items */}
        {section.items.map(item => renderMenuItem(item, 0, { activeBg: c.activeBg, activeText: c.activeText }))}
      </div>
    )
  }

  return (
    <>
      {/* Overlay mobile */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/30 z-40 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside
        className={`
          fixed lg:sticky top-0 left-0 z-50 h-screen
          bg-white border-r border-stone-200 flex-shrink-0
          transition-all duration-300 ease-in-out flex flex-col
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}
          lg:translate-x-0
          w-64
          ${isCollapsed ? 'lg:w-16' : 'lg:w-64'}
        `}
      >
        {/* Header avec logo */}
        <div className={`p-4 border-b border-stone-200 flex items-center ${isCollapsed ? 'lg:justify-center' : 'justify-between'}`}>
          {!isCollapsed ? (
            <>
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-emerald-950 rounded-lg flex items-center justify-center">
                  <Image src="/Icone.png" alt="IT Vision" width={24} height={24} />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-stone-900">Admin Panel</h2>
                  <p className="text-xs text-stone-500">IT Vision</p>
                </div>
              </div>
              <button
                onClick={toggleCollapse}
                className="hidden lg:block p-1.5 rounded-lg hover:bg-stone-100 text-stone-500 transition-colors"
                title="Réduire le menu"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            </>
          ) : (
            <button
              onClick={toggleCollapse}
              className="hidden lg:block p-2 rounded-lg hover:bg-stone-100 text-stone-500 transition-colors"
              title="Agrandir le menu"
            >
              <Menu className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-2 space-y-0 overflow-y-auto">
          {visibleSections.map(section => renderSection(section))}
        </nav>

        {/* Footer avec version */}
        {!isCollapsed && (
          <div className="p-3 border-t border-stone-200 text-xs text-stone-400 text-center">
            Admin · IT Vision
          </div>
        )}
      </aside>
    </>
  )
}
