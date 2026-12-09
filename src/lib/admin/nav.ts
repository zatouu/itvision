/**
 * SOURCE UNIQUE DE NAVIGATION ADMIN
 * ═════════════════════════════════
 * Les espaces (ex-« sections » de la sidebar) alimentent à la fois :
 * - le tiroir de navigation (NavDrawer)
 * - les cartes « Vos espaces » du hub /admin
 *
 * Chaque espace porte une promesse (style portail) et une teinte.
 * Le filtrage par rôle reste dérivé du registre `domains.ts` (canSeeHref) —
 * ne jamais dupliquer de logique d'accès ici.
 */

import {
  Factory,
  LayoutDashboard,
  BarChart3,
  BookOpen,
  FileText,
  FileCheck2,
  FileArchive,
  Users,
  Building2,
  Package,
  Wrench,
  Calculator,
  Briefcase,
  AlertCircle,
  Settings,
  CreditCard,
  QrCode,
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
  MapPin,
  type LucideIcon
} from 'lucide-react'
import { getPageRule } from '@/lib/domains'

export interface AdminNavItem {
  id: string
  label: string
  icon: LucideIcon
  href?: string
  children?: AdminNavItem[]
}

export type AdminHue = 'pin' | 'blue' | 'purple' | 'gold' | 'emerald' | 'slate'

export interface AdminEspace {
  id: string
  label: string
  /** Phrase de promesse affichée sur la carte du hub (style portail). */
  promise: string
  icon: LucideIcon
  hue: AdminHue
  /** Page d'atterrissage de l'espace (ouverture depuis le hub). */
  landingHref: string
  items: AdminNavItem[]
}

/** Un lien est visible si le registre domains.ts l'autorise pour ce rôle. */
export function canSeeHref(href: string | undefined, role: string | null): boolean {
  if (!href || !role) return true
  const rule = getPageRule(href.split('?')[0])
  if (!rule) return true
  const access = rule.access
  if (access === 'public' || access === 'auth') return true
  if ('staffRoles' in access) return access.staffRoles.includes(role)
  if ('profile' in access) return false
  return true
}

function filterItemsByRole(items: AdminNavItem[], role: string | null): AdminNavItem[] {
  return items
    .map(item => item.children
      ? { ...item, children: filterItemsByRole(item.children, role) }
      : item)
    .filter(item => item.children ? item.children.length > 0 : canSeeHref(item.href, role))
}

/** Espaces visibles pour un rôle staff donné (null = chargement, tout visible). */
export function filterEspacesByRole(espaces: AdminEspace[], role: string | null): AdminEspace[] {
  if (!role) return espaces
  return espaces
    .map(espace => ({ ...espace, items: filterItemsByRole(espace.items, role) }))
    .filter(espace => espace.items.length > 0)
}

/** Premier lien feuille visible d'un espace (fallback si landingHref non visible). */
export function firstVisibleHref(espace: AdminEspace, role: string | null): string {
  if (canSeeHref(espace.landingHref, role)) return espace.landingHref
  for (const item of espace.items) {
    if (item.href && canSeeHref(item.href, role)) return item.href
    for (const child of item.children || []) {
      if (child.href && canSeeHref(child.href, role)) return child.href
    }
  }
  return '/admin'
}

/** Espace propriétaire d'un chemin (pour le fil d'Ariane du shell). */
export function espaceForPath(pathname: string): AdminEspace | null {
  let best: AdminEspace | null = null
  let bestLen = 0
  for (const espace of ADMIN_ESPACES) {
    for (const item of espace.items) {
      const hrefs = [item.href, ...(item.children || []).map(c => c.href)]
      for (const href of hrefs) {
        if (!href) continue
        const path = href.split('?')[0]
        if ((pathname === path || pathname.startsWith(path + '/')) && path.length > bestLen) {
          best = espace
          bestLen = path.length
        }
      }
    }
  }
  return best
}

/** Label de la page courante (pour le fil d'Ariane), trouvé dans la nav. */
export function labelForPath(pathname: string): string | null {
  let best: string | null = null
  let bestLen = 0
  for (const espace of ADMIN_ESPACES) {
    for (const item of espace.items) {
      const entries: Array<{ label: string; href?: string }> = [item, ...(item.children || [])]
      for (const entry of entries) {
        if (!entry.href) continue
        const path = entry.href.split('?')[0]
        if ((pathname === path || pathname.startsWith(path + '/')) && path.length > bestLen) {
          best = entry.label
          bestLen = path.length
        }
      }
    }
  }
  return best
}

// ─── LES ESPACES ────────────────────────────────────────────────────────────
// Structure reprise à l'identique de l'ancienne sidebar (aucune page ne change
// d'URL) — seuls l'habillage et les intitulés d'espaces sont nouveaux.

export const ADMIN_ESPACES: AdminEspace[] = [
  {
    id: 'pilotage',
    label: 'Pilotage',
    promise: 'L’entreprise d’un coup d’œil, pour décider.',
    icon: LayoutDashboard,
    hue: 'pin',
    landingHref: '/admin/analytics',
    items: [
      { id: 'analytics', label: 'Analytics', icon: BarChart3, href: '/admin/analytics' },
      { id: 'tickets', label: 'Support', icon: AlertCircle, href: '/admin/tickets' },
      { id: 'copilot', label: 'Copilote IA', icon: Bot, href: '/admin/copilot' },
      { id: 'sourcing', label: 'Sourcing automatisé', icon: Globe, href: '/admin/sourcing' }
    ]
  },

  {
    id: 'corporate',
    label: 'Corporate',
    promise: 'Projets, clients et maintenance B2B.',
    icon: Building2,
    hue: 'blue',
    landingHref: '/admin/corporate',
    items: [
      { id: 'espace-corporate', label: 'Vue d’ensemble', icon: LayoutDashboard, href: '/admin/corporate' },
      { id: 'projets', label: 'Projets', icon: FolderKanban, href: '/admin/projects' },
      { id: 'receptions', label: 'Réceptions', icon: FileCheck2, href: '/admin/receptions' },
      { id: 'execution-doe', label: 'Exécution (DOE)', icon: FileArchive, href: '/admin/doe' },
      { id: 'documents', label: 'Documents', icon: FileText, href: '/admin/documents' },
      { id: 'planning', label: 'Planning', icon: Calendar, href: '/admin/planning' },
      {
        id: 'clients-equipe',
        label: 'Clients & Équipe',
        icon: Users,
        children: [
          { id: 'clients-b2b', label: 'Clients B2B', icon: Users, href: '/admin/clients' },
          { id: 'techniciens', label: 'Techniciens', icon: Wrench, href: '/admin/technicians' },
          { id: 'satisfaction', label: 'Satisfaction clients', icon: Star, href: '/admin/satisfaction' },
          { id: 'catalogue-services', label: 'Catalogue services', icon: ListChecks, href: '/admin/catalog' }
        ]
      },
      {
        id: 'finance',
        label: 'Finance',
        icon: Wallet,
        children: [
          { id: 'tresorerie', label: 'Trésorerie 360°', icon: Wallet, href: '/admin/tresorerie' },
          { id: 'rapprochement', label: 'Rapprochement bancaire', icon: Banknote, href: '/admin/tresorerie/rapprochement' },
          { id: 'devis', label: 'Devis', icon: FileText, href: '/admin/devis' },
          { id: 'factures', label: 'Factures', icon: Receipt, href: '/admin/factures' },
          { id: 'depenses', label: 'Dépenses', icon: TrendingDown, href: '/admin/depenses' },
          { id: 'comptabilite', label: 'Comptabilité', icon: Calculator, href: '/admin/comptabilite' }
          // NB : /admin/paiements est la CONFIGURATION des moyens de paiement → espace Système,
          // pas une page de flux financier corporate (doublon supprimé le 08/12).
        ]
      },
      {
        id: 'maintenance',
        label: 'Maintenance',
        icon: Wrench,
        children: [
          { id: 'maintenance-contrats', label: 'Contrats', icon: Wrench, href: '/admin/maintenance' },
          { id: 'maintenance-missions', label: 'Missions & enchères', icon: Wrench, href: '/admin/maintenance/missions' },
          { id: 'maintenance-rapports', label: 'Rapports d\'intervention', icon: ClipboardCheck, href: '/admin/rapports' }
        ]
      },
      {
        id: 'prospects',
        label: 'Prospects B2B',
        icon: Mail,
        children: [
          { id: 'leads', label: 'Liste prospects', icon: Users, href: '/admin/prospects' },
          { id: 'campaigns', label: 'Campagnes email', icon: Send, href: '/admin/campaigns' }
        ]
      }
    ]
  },

  {
    id: 'marketplace',
    label: 'Marketplace',
    promise: 'Vos ventes et vos importations DDM.',
    icon: Briefcase,
    hue: 'purple',
    landingHref: '/admin/marketplace',
    items: [
      { id: 'marketplace-dashboard', label: 'Vue d’ensemble', icon: Briefcase, href: '/admin/marketplace' },
      { id: 'marketplace-tunnel', label: 'Tunnel & apporteurs', icon: BarChart3, href: '/admin/marketplace/tunnel' },
      {
        id: 'vendeurs-boutiques',
        label: 'Boutiques & Vendeurs',
        icon: Store,
        children: [
          { id: 'boutiques-validation', label: 'Boutiques & retraits', icon: Store, href: '/admin/marketplace/shops' },
          { id: 'comptes-pro', label: 'Comptes Pro', icon: Shield, href: '/admin/marketplace/comptes-pro' },
          { id: 'retours-litiges', label: 'Retours & litiges', icon: Scale, href: '/admin/marketplace/retours' },
          { id: 'remboursements-ddm', label: 'Remboursements clients', icon: Wallet, href: '/admin/marketplace/remboursements' },
          { id: 'ambassadeurs-ddm', label: 'Ambassadeurs', icon: Gift, href: '/admin/marketplace/ambassadeurs' },
          { id: 'avis-produits', label: 'Avis produits', icon: Star, href: '/admin/marketplace/avis' },
          { id: 'points-retrait', label: 'Points de retrait', icon: MapPin, href: '/admin/marketplace/points-retrait' },
          { id: 'garanties', label: 'Garanties commandes', icon: Shield, href: '/admin/garanties' }
        ]
      },
      {
        id: 'produits',
        label: 'Produits',
        icon: Package,
        children: [
          { id: 'produits-liste', label: 'Liste produits', icon: ListChecks, href: '/admin/produits' },
          { id: 'produits-prix', label: 'Gestion des prix', icon: Tags, href: '/admin/prices' },
          { id: 'produits-b2b-pricing', label: 'Pricing B2B en masse', icon: Tags, href: '/admin/produits/b2b-pricing' }
          // NB : « Grilles fournisseurs » vit dans Sourcing & Import (c'est la chaîne
          // d'import, pas la gestion du catalogue) — doublon supprimé le 08/12.
        ]
      },
      { id: 'commandes', label: 'Commandes', icon: ShoppingCart, href: '/admin/commandes' },
      { id: 'achats-groupes', label: 'Achats Groupés', icon: UsersRound, href: '/admin/achats-groupes' },
      {
        id: 'sourcing-import',
        label: 'Sourcing & Import',
        icon: Download,
        children: [
          { id: 'achats-chine', label: 'Achats Chine', icon: Package, href: '/admin/achats-chine' },
          { id: 'fournisseurs', label: 'Grilles fournisseurs', icon: Factory, href: '/admin/fournisseurs' },
          { id: 'reconciliation', label: 'Réconciliation 1688', icon: Scale, href: '/admin/reconciliation' },
          { id: 'prix-alignes', label: 'Garantie meilleur prix', icon: Scale, href: '/admin/prix-alignes' },
          { id: 'marketplace-sourcing', label: 'Trouvez-moi (sourcing)', icon: Search, href: '/admin/market/sourcing-requests' }
        ]
      },
      {
        id: 'contenu-marketplace',
        label: 'Contenu',
        icon: ImageIcon,
        children: [
          { id: 'marketplace-promo-slides', label: 'Slides promotionnelles', icon: ImageIcon, href: '/admin/market/promo-slides' },
          { id: 'marketplace-image-embeddings', label: 'Recherche par image', icon: Search, href: '/admin/market/image-embeddings' }
        ]
      }
    ]
  },

  {
    id: 'xeuybi',
    label: 'Xeuy Bi',
    promise: 'L’app de services, en main.',
    icon: Globe,
    hue: 'emerald',
    landingHref: '/admin/platform',
    items: [
      {
        id: 'plateforme',
        label: 'Plateforme',
        icon: Globe,
        children: [
          { id: 'plateforme-config', label: 'Configuration', icon: Settings, href: '/admin/platform/config' },
          { id: 'plateforme-analytics', label: 'Analytics Mobile', icon: BarChart3, href: '/admin/platform/analytics' },
          { id: 'plateforme-wallets', label: 'Wallets', icon: Wallet, href: '/admin/platform/wallets' },
          { id: 'plateforme-transactions', label: 'Transactions Points', icon: CreditCard, href: '/admin/platform/transactions' },
          { id: 'plateforme-remboursements', label: 'Remboursements & retraits', icon: Wallet, href: '/admin/platform/remboursements' },
          { id: 'plateforme-kyc', label: 'KYC Prestataires', icon: Shield, href: '/admin/platform/kyc' },
          { id: 'plateforme-visibility', label: 'Visibilité & Notifications', icon: Eye, href: '/admin/platform/visibility' }
        ]
      },
      {
        id: 'services',
        label: 'Services & Litiges',
        icon: Wrench,
        children: [
          { id: 'services-disputes', label: 'Litiges', icon: Scale, href: '/admin/services/disputes' }
        ]
      }
    ]
  },

  {
    id: 'comptes',
    label: 'Comptes',
    promise: 'Qui accède à quoi.',
    icon: Users,
    hue: 'gold',
    landingHref: '/admin/users',
    items: [
      { id: 'utilisateurs-roles', label: 'Utilisateurs et rôles', icon: Users, href: '/admin/users' }
    ]
  },

  {
    id: 'systeme',
    label: 'Système',
    promise: 'Réglages de la plateforme.',
    icon: Settings,
    hue: 'slate',
    landingHref: '/admin/administration/how-to',
    items: [
      {
        id: 'administration',
        label: 'Administration',
        icon: Settings,
        children: [
          { id: 'how-to', label: 'Guide d\'utilisation', icon: BookOpen, href: '/admin/administration/how-to' },
          { id: 'emails', label: 'Emails', icon: Mail, href: '/admin/emails' },
          { id: 'paiements', label: 'Paiements', icon: CreditCard, href: '/admin/paiements' },
          { id: 'paiements-qr', label: 'Paiements QR', icon: QrCode, href: '/admin/paiements-qr' },
          { id: 'migration', label: 'Paramètres / Migration', icon: Settings, href: '/admin/migration' }
        ]
      }
    ]
  }
]
