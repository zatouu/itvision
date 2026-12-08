'use client'

import React, { useEffect, useState, useRef, useCallback, lazy, Suspense } from 'react'
import { Plus, Pencil, Trash2, Loader2, Search, Package, Truck, Settings, MapPin, Layers, Sparkles, Image as ImageIcon, Download, Upload, X, Calculator, TrendingUp, DollarSign, BarChart3, Users, TrendingDown, Play, GripVertical, ArrowLeft, ArrowRight, FileImage, Share2, Copy } from 'lucide-react'
import { defaultProductCategories } from '@/lib/data/default-categories'
import { CategorySelect } from '@/components/admin/CategorySelect'
import { productConfigurationError } from '@/lib/pricing/variants'
import { isVideoFileUrl, isYouTubeUrl as isYouTubeMediaUrl } from '@/lib/media'
import { CHINA_INLAND_TRANSPORT_CNY, DEFAULT_EXCHANGE_RATE, SOURCE_CURRENCIES, SOURCE_CURRENCY_RATES } from '@/lib/pricing/constants'

// Éditeur de texte riche chargé dynamiquement
const RichTextEditor = lazy(() => import('./RichTextEditor'))
import { BASE_SHIPPING_RATES } from '@/lib/logistics'
import type { ShippingMethodId } from '@/lib/logistics'
import FileDropZone from '@/components/ui/FileDropZone'
import NumInput from '@/components/ui/NumInput'
import { defaultGroupTiers, maxGroupDiscount } from '@/lib/pricing/group-tiers'
import { uploadFile } from '@/lib/http/upload-file'

type ShippingOverride = {
  methodId: string
  ratePerKg?: number
  ratePerM3?: number
  flatFee?: number
}

// Type pour les variantes de produit (style 1688)
type ProductVariant = {
  id: string
  name: string
  sku?: string
  image?: string
  price1688?: number
  priceFCFA?: number
  stock: number
  isDefault?: boolean
}

type ProductVariantGroup = {
  name: string
  variants: ProductVariant[]
}

type Product = {
  _id?: string
  name: string
  category?: string
  description?: string
  tagline?: string
  condition?: 'new' | 'used' | 'refurbished'
  tags?: string[]
  price?: number
  b2bPrice?: number
  marketPriceFcfa?: number
  marketPriceSource?: string
  marketPriceUpdatedAt?: string
  baseCost?: number
  marginRate?: number
  currency?: string
  image?: string
  gallery?: string[]
  descriptionImages?: string[]
  features?: string[]
  requiresQuote?: boolean
  deliveryDays?: number
  stockStatus?: 'in_stock' | 'preorder' | 'out_of_stock'
  stockQuantity?: number
  leadTimeDays?: number
  // Poids
  netWeightKg?: number // Poids net du produit
  weightKg?: number // Poids brut (legacy)
  grossWeightKg?: number // Poids brut avec emballage
  packagingWeightKg?: number // Poids de l'emballage
  // Dimensions
  lengthCm?: number
  widthCm?: number
  heightCm?: number
  volumeM3?: number
  // Options (legacy)
  colorOptions?: string[]
  variantOptions?: string[]
  // Variantes avec prix et images (style 1688)
  variantGroups?: ProductVariantGroup[]
  availabilityNote?: string
  sourcing?: {
    platform?: string
    supplierName?: string
    supplierContact?: string
    productUrl?: string
    externalId?: string
    notes?: string
    sourcePrice?: number
    sourceCurrency?: string
    inlandTransportCny?: number
  }
  shippingOverrides?: ShippingOverride[]
  isPublished?: boolean
  isFeatured?: boolean
  // Canaux de distribution
  channels?: ('marketplace' | 'corporate' | 'xeuy-bi')[]
  corporateVisible?: boolean
  // Configuration achat groupé
  groupBuyEnabled?: boolean
  groupBuyMinQty?: number
  groupBuyTargetQty?: number
  // Lot minimum par commande standard (MOQ)
  minOrderQty?: number
  priceTiers?: Array<{
    minQty: number
    maxQty?: number
    price: number
    discount?: number
  }>
  // Informations 1688
  price1688?: number // Prix en Yuan (¥)
  price1688Currency?: string // Devise 1688 (par défaut 'CNY')
  exchangeRate?: number // Taux de change (par défaut 1 ¥ = 100 FCFA)
  serviceFeeRate?: number // Frais de service (5%, 10%, 15%)
  insuranceRate?: number // Frais d'assurance (en %)
}

async function fetchProducts(
  q = '',
  category = '',
  condition = '',
  opts?: { skip?: number; limit?: number }
) {
  const skip = Math.max(Number(opts?.skip ?? 0), 0)
  const limit = Math.min(Math.max(Number(opts?.limit ?? 50), 1), 100)
  const params = new URLSearchParams({
    search: q,
    category,
    condition,
    skip: String(skip),
    limit: String(limit)
  })
  const res = await fetch(`/api/products?${params.toString()}`)
  if (!res.ok) throw new Error('Le catalogue est temporairement indisponible.')
  const data = await res.json()
  if (!Array.isArray(data?.items)) throw new Error('La réponse du catalogue est incomplète.')
  return {
    items: (data?.items || []) as Product[],
    total: Number(data?.total) || 0,
    skip: Number(data?.skip) || 0,
    limit: Number(data?.limit) || limit
  }
}

const formatCurrency = (amount?: number, currency = 'FCFA') => {
  if (typeof amount !== 'number') return '-'
  return `${amount.toLocaleString('fr-FR')} ${currency}`
}

const isVideoUrl = (url: string) => isVideoFileUrl(url)

const isYouTubeUrl = (url: string) => isYouTubeMediaUrl(url)

const slugifyCategory = (value: string) => {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

type ProductTab = 'info' | 'details' | 'media' | 'pricing' | 'variants' | 'groupbuy' | 'import'

const ensureOverrides = (overrides?: ShippingOverride[]): ShippingOverride[] => {
  if (!Array.isArray(overrides)) return []
  return overrides.filter(o => o && typeof o.methodId === 'string')
}

const CURRENCY_LABELS: Record<string, string> = {
  CNY: '¥ Yuan (CNY)', USD: '$ Dollar (USD)', EUR: '€ Euro (EUR)', XOF: 'FCFA (XOF)', XAF: 'FCFA CEMAC (XAF)',
  MAD: 'Dirham (MAD)', GBP: '£ Livre (GBP)', AED: 'Dirham EAU (AED)', SAR: 'Riyal (SAR)',
}

type SourcePricingRef = { rates: Record<string, number>; inlandTransportCny: number; b2bDiscountPercent: number; marketUnitDiscountPercent: number }

const round2 = (n: number) => Math.round(n * 100) / 100

/** Montant d'une devise source ramené en yuans (taux exprimés en FCFA par unité). */
const sourceToCny = (amount: number | undefined, currency: string | undefined, rates: Record<string, number>): number | undefined => {
  if (!amount || amount <= 0) return undefined
  const code = (currency || 'CNY').toUpperCase()
  if (code === 'CNY') return round2(amount)
  const rate = rates[code]
  if (!(rate > 0) || !(rates.CNY > 0)) return undefined
  return round2((amount * rate) / rates.CNY)
}

/** Décomposition du prix public automatique — même formule pour le calcul auto, le récapitulatif et l'aperçu. */
const priceBreakdown = (p: Product) => {
  const base = typeof p.baseCost === 'number' && p.baseCost > 0 ? p.baseCost : (p.price1688 || 0) * (p.exchangeRate || DEFAULT_EXCHANGE_RATE)
  if (!(base > 0)) return undefined
  const marginRate = typeof p.marginRate === 'number' ? p.marginRate : 0
  const serviceFeeRate = typeof p.serviceFeeRate === 'number' ? p.serviceFeeRate : 10
  const insuranceRate = typeof p.insuranceRate === 'number' ? p.insuranceRate : 2.5
  const margin = base * (marginRate / 100)
  const serviceFee = base * (serviceFeeRate / 100)
  const insurance = base * (insuranceRate / 100)
  const total = Math.round(base + margin + serviceFee + insurance)
  return { base: Math.round(base), margin: Math.round(margin), serviceFee: Math.round(serviceFee), insurance: Math.round(insurance), total, marginRate, serviceFeeRate, insuranceRate }
}

// Clé pour le localStorage des brouillons
const DRAFT_STORAGE_KEY = 'admin_product_draft'

// Sauvegarde le brouillon dans le localStorage
const saveDraft = (product: Product) => {
  try {
    if (typeof window !== 'undefined') {
      const draft = {
        data: product,
        timestamp: Date.now(),
        version: 1
      }
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft))
    }
  } catch (e) {
    console.warn('Impossible de sauvegarder le brouillon:', e)
  }
}

// Charge le brouillon depuis le localStorage
const loadDraft = (): Product | null => {
  try {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem(DRAFT_STORAGE_KEY)
      if (saved) {
        const draft = JSON.parse(saved)
        // Vérifier que le brouillon n'est pas trop vieux (24h max)
        if (Date.now() - draft.timestamp < 24 * 60 * 60 * 1000) {
          return draft.data
        } else {
          localStorage.removeItem(DRAFT_STORAGE_KEY)
        }
      }
    }
  } catch (e) {
    console.warn('Impossible de charger le brouillon:', e)
  }
  return null
}

// Supprime le brouillon
const clearDraft = () => {
  try {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(DRAFT_STORAGE_KEY)
    }
  } catch (e) {
    // Ignore
  }
}

// Composant de simulation de pricing source (import)
function PricingSimulator({ product }: { product: Product }) {
  const [shippingMethod, setShippingMethod] = useState<ShippingMethodId>('air_express')
  const [orderQuantity, setOrderQuantity] = useState(1)
  const [monthlyVolume, setMonthlyVolume] = useState(0)
  const [simulation, setSimulation] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const runSimulation = async () => {
    // Validation des données requises
    if (!product.price1688 && !product.baseCost) {
      setError('Veuillez renseigner le prix source ou le coût de base')
      return
    }

    // Validation du poids pour le calcul transport
    const weight = product.grossWeightKg || product.weightKg
    if (!weight && !product.volumeM3) {
      setError('Veuillez renseigner le poids brut ou le volume pour calculer le transport')
      return
    }

    setLoading(true)
    setError(null)
    
    try {
      const payload = {
        productId: product._id || undefined,
        price1688: product.price1688 || undefined,
        baseCost: product.baseCost || undefined,
        exchangeRate: product.exchangeRate || 100,
        shippingMethod,
        weightKg: weight || undefined,
        volumeM3: product.volumeM3 || undefined,
        serviceFeeRate: product.serviceFeeRate || 10,
        insuranceRate: typeof product.insuranceRate === 'number' ? product.insuranceRate : 2.5,
        orderQuantity: orderQuantity || 1,
        monthlyVolume: monthlyVolume || undefined
      }

      const response = await fetch('/api/pricing/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Erreur serveur' }))
        throw new Error(errorData.error || 'Erreur lors de la simulation')
      }

      const data = await response.json()
      if (data.success && data.simulation) {
        setSimulation(data.simulation)
      } else {
        throw new Error('Réponse invalide du serveur')
      }
    } catch (err: any) {
      console.error('Erreur simulation:', err)
      setError(err.message || 'Erreur lors de la simulation')
      setSimulation(null)
    } finally {
      setLoading(false)
    }
  }

  if (!product.price1688 && !product.baseCost) {
    return null
  }

  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-emerald-700">
          <Calculator className="h-4 w-4" />
          Simulateur de Coût & Marge
        </div>
        <button
          onClick={runSimulation}
          disabled={loading}
          className="flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Calcul...
            </>
          ) : (
            <>
              <Calculator className="h-4 w-4" />
              Calculer
            </>
          )}
        </button>
      </div>

      {/* Message d'erreur */}
      {error && (
        <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          <strong>Erreur :</strong> {error}
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 gap-4 text-sm text-gray-700 md:grid-cols-3">
        <label className="space-y-1">
          <span>Méthode de transport</span>
          <select
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
            value={shippingMethod}
            onChange={e => setShippingMethod(e.target.value as ShippingMethodId)}
          >
            <option value="air_express">Express (3 jours)</option>
            <option value="air_15">Fret aérien (6-10 jours)</option>
            <option value="sea_freight">Maritime (50-60 jours)</option>
          </select>
        </label>
        <label className="space-y-1">
          <span>Quantité commande</span>
          <NumInput
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
            min="1"
            integer
            emptyValue={0}
            placeholder="1"
            value={orderQuantity}
            onChange={v => setOrderQuantity(v ?? 0)}
          />
        </label>
        <label className="space-y-1">
          <span>Volume mensuel moyen (optionnel)</span>
          <NumInput
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
            min="0"
            integer
            emptyValue={0}
            value={monthlyVolume}
            onChange={v => setMonthlyVolume(v ?? 0)}
          />
        </label>
      </div>

      {simulation && (
        <div className="mt-6 space-y-4">
          <div className="rounded-lg border border-emerald-200 bg-white p-4">
            <h4 className="mb-3 text-sm font-semibold text-gray-800">Détail des coûts</h4>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-gray-500">Coût produit:</span>
                <div className="font-semibold text-gray-800">{formatCurrency(simulation.productCostFCFA)}</div>
              </div>
              <div>
                <span className="text-gray-500">Transport réel:</span>
                <div className="font-semibold text-gray-800">{formatCurrency(simulation.shippingCostReal)}</div>
              </div>
              <div>
                <span className="text-gray-500">Frais service ({product.serviceFeeRate || 10}%):</span>
                <div className="font-semibold text-gray-800">{formatCurrency(simulation.serviceFee)}</div>
              </div>
              <div>
                <span className="text-gray-500">Assurance ({product.insuranceRate || 2.5}%):</span>
                <div className="font-semibold text-gray-800">{formatCurrency(simulation.insuranceFee)}</div>
              </div>
              <div className="col-span-2 border-t border-gray-200 pt-2">
                <span className="text-gray-500">Coût total réel:</span>
                <div className="text-lg font-bold text-red-600">{formatCurrency(simulation.totalRealCost)}</div>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-blue-200 bg-white p-4">
            <h4 className="mb-3 text-sm font-semibold text-gray-800">Prix client</h4>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-gray-500">Transport déclaré:</span>
                <div className="font-semibold text-gray-800">{formatCurrency(simulation.shippingCostClient)}</div>
              </div>
              <div>
                <span className="text-gray-500">Marge transport:</span>
                <div className="font-semibold text-green-600">+{formatCurrency(simulation.shippingMargin)}</div>
              </div>
              <div className="col-span-2 border-t border-gray-200 pt-2">
                <span className="text-gray-500">Prix total facturé:</span>
                <div className="text-lg font-bold text-blue-600">{formatCurrency(simulation.totalClientPrice)}</div>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-purple-200 bg-white p-4">
            <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-800">
              <TrendingUp className="h-4 w-4" />
              Marges & Projections
            </h4>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-gray-500">Marge nette:</span>
                <div className={`text-lg font-bold ${(simulation.netMargin || 0) >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {formatCurrency(simulation.netMargin)}
                </div>
              </div>
              <div>
                <span className="text-gray-500">% de marge:</span>
                <div className={`text-lg font-bold ${(simulation.marginPercentage || 0) >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {(simulation.marginPercentage || 0).toFixed(2)}%
                </div>
              </div>
              {simulation.cumulativeMargin !== undefined && (
                <div>
                  <span className="text-gray-500">Marge cumulée ({orderQuantity} unités):</span>
                  <div className="font-semibold text-purple-600">{formatCurrency(simulation.cumulativeMargin)}</div>
                </div>
              )}
              {simulation.estimatedMonthlyProfit !== undefined && (
                <div>
                  <span className="text-gray-500">Bénéfice mensuel estimé:</span>
                  <div className="font-semibold text-purple-600">{formatCurrency(simulation.estimatedMonthlyProfit)}</div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default function AdminProductManager() {
  const empty: Product = {
    name: '',
    category: '',
    description: '',
    tagline: '',
    condition: 'new',
    tags: [],
    price: undefined, // Prix public direct (optionnel si baseCost ou price1688 défini)
    b2bPrice: undefined,
    baseCost: undefined, // Coût d'achat fournisseur
    marginRate: 0, // Marge par défaut 0%
    currency: 'FCFA',
    image: '',
    gallery: [],
    features: [],
    requiresQuote: false, // Par défaut: afficher un prix (non sur devis)
    stockStatus: 'preorder',
    stockQuantity: 100, // Quantité disponible par défaut
    leadTimeDays: 15,
    deliveryDays: 15,
    // Poids
    netWeightKg: undefined,
    weightKg: undefined,
    grossWeightKg: undefined,
    packagingWeightKg: undefined,
    // Dimensions
    lengthCm: undefined,
    widthCm: undefined,
    heightCm: undefined,
    volumeM3: undefined,
    // Options (legacy)
    colorOptions: [],
    variantOptions: [],
    // Variantes avec prix et images
    variantGroups: [],
    availabilityNote: '',
    sourcing: {},
    shippingOverrides: [],
    isPublished: false,
    isFeatured: false,
    // Canaux de distribution
    channels: ['marketplace'],
    corporateVisible: false,
    // Configuration achat groupé
    groupBuyEnabled: false,
    groupBuyMinQty: 10,
    groupBuyTargetQty: 50,
    minOrderQty: 1,
    priceTiers: [],
    // Informations 1688
    price1688: undefined,
    price1688Currency: 'CNY',
    exchangeRate: 100, // 1 ¥ = 100 FCFA
    serviceFeeRate: 10,
    insuranceRate: 2.5 // Assurance obligatoire par défaut
  }

  const [items, setItems] = useState<Product[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [pageSize, setPageSize] = useState(50)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [listError, setListError] = useState<'refresh' | 'more' | null>(null)
  const [editing, setEditing] = useState<Product | null>(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [conditionFilter, setConditionFilter] = useState<string>('')
  const [categoryOptions, setCategoryOptions] = useState<Array<{ category: string; label: string; count: number; subCategories?: Array<{ slug: string; name: string; label?: string; icon?: string }> }>>([])
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkAction, setBulkAction] = useState<
    'none' | 'publish' | 'unpublish' | 'feature' | 'unfeature' | 'set-category' |
    'set-channel-marketplace' | 'set-channel-corporate' | 'set-channel-xeuy-bi' |
    'unset-channel-marketplace' | 'unset-channel-corporate' | 'unset-channel-xeuy-bi' |
    'set-corporate-visible' | 'set-corporate-hidden' | 'delete'
  >('none')
  const [bulkCategory, setBulkCategory] = useState('')
  const [bulkLoading, setBulkLoading] = useState(false)
  const [autoPrice, setAutoPrice] = useState(true)
  const [sourceRef, setSourceRef] = useState<SourcePricingRef>({
    rates: { ...SOURCE_CURRENCY_RATES },
    inlandTransportCny: CHINA_INLAND_TRANSPORT_CNY,
    b2bDiscountPercent: 15,
    marketUnitDiscountPercent: 10,
  })
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    fetch('/api/admin/settings', { cache: 'no-store' })
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (cancelled || !data?.success) return
        setSourceRef(prev => ({
          rates: { ...prev.rates, ...(data.sourceCurrencyRates || {}) },
          inlandTransportCny: typeof data.inlandTransportCny === 'number' ? data.inlandTransportCny : prev.inlandTransportCny,
          b2bDiscountPercent: typeof data.defaults?.defaultB2BDiscountPercent === 'number' ? data.defaults.defaultB2BDiscountPercent : prev.b2bDiscountPercent,
          marketUnitDiscountPercent: typeof data.defaults?.marketUnitDiscountPercent === 'number' ? data.defaults.marketUnitDiscountPercent : prev.marketUnitDiscountPercent,
        }))
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])
  const [activeTab, setActiveTab] = useState<ProductTab>('info')
  const [uploadingMain, setUploadingMain] = useState(false)
  const [uploadingGallery, setUploadingGallery] = useState(false)
  const [uploadingDescImages, setUploadingDescImages] = useState(false)
  const [newGalleryInput, setNewGalleryInput] = useState('')
  const [newDescInput, setNewDescInput] = useState('')
  const [newTagInput, setNewTagInput] = useState('')
  const [dragOverGallery, setDragOverGallery] = useState(false)
  const [dragOverDesc, setDragOverDesc] = useState(false)
  const [dragItem, setDragItem] = useState<{ type: 'gallery' | 'desc'; index: number } | null>(null)
  const [dragOverItem, setDragOverItem] = useState<{ type: 'gallery' | 'desc'; index: number } | null>(null)
  const [seedingCategories, setSeedingCategories] = useState(false)
  const [creatingCategory, setCreatingCategory] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState('')

  const tabs: { id: ProductTab; label: string; description: string; icon: React.ElementType }[] = [
    { id: 'info', label: 'Fiche produit', description: 'Nom, description, points clés', icon: Sparkles },
    { id: 'media', label: 'Médias', description: 'Visuels et galerie', icon: ImageIcon },
    { id: 'variants', label: 'Variantes', description: 'Choix, coûts source et stock', icon: Settings },
    { id: 'details', label: 'Stock & expédition', description: 'Disponibilité, poids et dimensions', icon: Truck },
    { id: 'pricing', label: 'Prix & transport', description: 'Prix, marges et tarifs', icon: Package },
    { id: 'groupbuy', label: 'Lots & groupes', description: 'Minimum et prix dégressifs', icon: Users },
    { id: 'import', label: 'Import express', description: 'Recherche AliExpress et import', icon: Download }
  ]

  const normalizeItems = (list: Product[]) =>
    list.map(item => ({
      ...item,
      gallery: item.gallery || [],
      features: item.features || [],
      tags: item.tags || [],
      colorOptions: item.colorOptions || [],
      variantOptions: item.variantOptions || [],
      shippingOverrides: ensureOverrides(item.shippingOverrides),
      channels: (Array.isArray(item.channels) && item.channels.length > 0 ? item.channels : ['marketplace']) as Product['channels'],
      corporateVisible: !!item.corporateVisible
    }))

  const refresh = async () => {
    setLoading(true)
    setListError(null)
    try {
      const result = await fetchProducts(query, category, conditionFilter, { skip: 0, limit: pageSize })
      setItems(normalizeItems(result.items))
      setTotalCount(result.total || result.items.length)
      setSelectedIds(new Set())
    } catch {
      setListError('refresh')
    } finally {
      setLoading(false)
    }
  }

  const loadMore = async () => {
    if (loading || loadingMore) return
    if (totalCount > 0 && items.length >= totalCount) return
    setLoadingMore(true)
    setListError(null)
    try {
      const result = await fetchProducts(query, category, conditionFilter, { skip: items.length, limit: pageSize })
      const next = normalizeItems(result.items)
      setItems(prev => {
        const seen = new Set(prev.map(p => String(p._id || '')))
        const merged = [...prev]
        for (const it of next) {
          const id = String(it._id || '')
          if (id && seen.has(id)) continue
          merged.push(it)
          if (id) seen.add(id)
        }
        return merged
      })
      setTotalCount(result.total || totalCount)
    } catch {
      setListError('more')
    } finally {
      setLoadingMore(false)
    }
  }

  const loadCategoryOptions = async () => {
    setCategoryOptions(
      defaultProductCategories.map(c => ({
        category: c.id,
        label: c.name,
        count: 0,
        subCategories: (c.subCategories || []).map((s) => ({
          slug: s.id,
          name: s.name,
          label: s.name,
          icon: s.icon
        }))
      }))
    )

    try {
      const res = await fetch('/api/products/categories', { credentials: 'include' })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data?.success && Array.isArray(data.items) && data.items.length > 0) {
        setCategoryOptions(
          data.items
            .map((it: any) => ({
              category: String(it.category || ''),
              label: String(it.label || it.name || it.category || ''),
              count: Number(it.count) || 0,
              subCategories: (it.subCategories || []).map((s: any) => ({
                slug: String(s.slug || ''),
                name: String(s.label || s.name || s.slug || ''),
                label: String(s.label || s.name || s.slug || ''),
                icon: s.icon || 'tag'
              }))
            }))
            .filter((it: any) => it.category)
        )
      }
    } catch {
      // fallback déjà appliqué au début de la fonction
    }
  }

  const resetCategories = async () => {
    if (seedingCategories) return

    const callSeed = async (dryRun: boolean) => {
      const res = await fetch('/api/admin/catalog/categories/seed', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dryRun })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Impossible de réorganiser les catégories')
      }
      return data
    }

    setSeedingCategories(true)
    try {
      // 1. Aperçu (aucune écriture)
      const preview = (await callSeed(true))?.report
      const products = preview?.products || {}
      const sample = (products.changes || []).slice(0, 12)
        .map((c: any) => `• ${String(c.name || '').slice(0, 45)} : ${c.from || '—'} → ${c.to}`)
        .join('\n')
      const custom = (preview?.customCategories || []).length
        ? `\nCatégories personnalisées conservées : ${preview.customCategories.join(', ')}`
        : ''
      const message = [
        'Réorganiser les catégories en familles / sous-catégories ?',
        '',
        `Familles : ${preview?.families?.created?.length || 0} créées, ${preview?.families?.updated?.length || 0} mises à jour`,
        `Anciennes catégories désactivées : ${preview?.deactivated?.length || 0}`,
        `Produits reclassés : ${products.changed || 0} / ${products.scanned || 0}`,
        custom,
        sample ? `\nExemples :\n${sample}` : '',
      ].filter(Boolean).join('\n')
      if (!window.confirm(message)) return

      // 2. Application
      const applied = (await callSeed(false))?.report
      await Promise.all([loadCategoryOptions(), refresh()])
      alert(`Catégories réorganisées : ${applied?.products?.changed || 0} produit(s) reclassé(s).`)
    } catch (e: any) {
      alert(e?.message || 'Erreur lors de la réorganisation des catégories')
    } finally {
      setSeedingCategories(false)
    }
  }

  const createCategory = async () => {
    const name = newCategoryName.trim()
    if (!name || creatingCategory) return

    const slug = slugifyCategory(name)
    if (!slug) {
      alert('Nom de catégorie invalide')
      return
    }

    setCreatingCategory(true)
    try {
      const res = await fetch('/api/admin/catalog/categories', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, slug })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Impossible d\'ajouter la catégorie')
      }

      setNewCategoryName('')
      await loadCategoryOptions()

      const action = data?.action === 'updated' ? 'mise à jour' : 'ajoutée'
      alert(`Catégorie ${action} avec succès: ${name}`)
    } catch (e: any) {
      alert(e?.message || 'Erreur lors de l\'ajout de la catégorie')
    } finally {
      setCreatingCategory(false)
    }
  }

  useEffect(() => { refresh() }, [])

  // Deep-link : ?produit=<id> ouvre le tiroir dès que la liste est chargée
  useEffect(() => {
    if (typeof window === 'undefined' || editing) return
    const wanted = new URLSearchParams(window.location.search).get('produit')
    if (!wanted || items.length === 0) return
    const found = items.find(p => String(p._id) === wanted)
    if (found) openEditor(found)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items])

  useEffect(() => {
    loadCategoryOptions()
  }, [])

  // État pour le brouillon
  const [hasDraft, setHasDraft] = useState(false)
  const [lastSaved, setLastSaved] = useState<Date | null>(null)
  const [draftRestored, setDraftRestored] = useState(false)

  // Vérifier s'il y a un brouillon au chargement
  useEffect(() => {
    const draft = loadDraft()
    if (draft && !draftRestored) {
      setHasDraft(true)
    }
  }, [draftRestored])

  // Sauvegarde automatique du brouillon (toutes les 5 secondes si modifications)
  useEffect(() => {
    if (!editing || editing._id) return // Ne sauvegarder que les nouveaux produits

    const timeoutId = setTimeout(() => {
      saveDraft(editing)
      setLastSaved(new Date())
    }, 5000)

    return () => clearTimeout(timeoutId)
  }, [editing])

  // Sauvegarde immédiate lors de changements importants
  const saveImmediateDraft = () => {
    if (editing && !editing._id) {
      saveDraft(editing)
      setLastSaved(new Date())
    }
  }

  // Restaurer le brouillon
  const restoreDraft = () => {
    const draft = loadDraft()
    if (draft) {
      setAutoPrice(autoPriceFor(draft))
      setEditing(draft)
      setHasDraft(false)
      setDraftRestored(true)
      setActiveTab('info')
    }
  }

  // Ignorer le brouillon
  const dismissDraft = () => {
    clearDraft()
    setHasDraft(false)
    setDraftRestored(true)
  }

  useEffect(() => {
    if (!editing) {
      setActiveTab('info')
      setAutoPrice(false)
      setUploadingMain(false)
      setUploadingGallery(false)
      setUploadingDescImages(false)
      setNewGalleryInput('')
      setSaveError(null)
    }
  }, [editing])

  useEffect(() => {
    if (!autoPrice || !editing) return
    const computed = priceBreakdown(editing)?.total
    if (computed === undefined || editing.price === computed) return
    setEditing(prev => {
      if (!prev) return prev
      const recomputed = priceBreakdown(prev)?.total
      if (recomputed === undefined || prev.price === recomputed) return prev
      return { ...prev, price: recomputed }
    })
  }, [autoPrice, editing?.baseCost, editing?.price1688, editing?.exchangeRate, editing?.marginRate, editing?.serviceFeeRate, editing?.insuranceRate])

  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const editorRef = useRef<HTMLDivElement>(null)
  const editorSnapshot = useRef('')
  const editorOpen = !!editing
  useEffect(() => {
    if (!editorOpen) return
    editorSnapshot.current = JSON.stringify(editing)
    const previous = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    editorRef.current?.focus()
    return () => { document.body.style.overflow = overflow; previous?.focus() }
  }, [editorOpen])
  const closeEditor = () => {
    if (saving) return
    if (JSON.stringify(editing) !== editorSnapshot.current && !window.confirm('Fermer sans enregistrer les modifications ?')) return
    setEditing(null)
    setSaveError(null)
    syncProductParam(null)
  }

  const onSave = async () => {
    if (!editing) return
    setSaveError(null)
    const configurationError = productConfigurationError(editing)
    if (configurationError) {
      setSaveError(configurationError)
      return
    }

    // Validation basique
    if (!editing.name.trim()) {
      setSaveError('Le nom du produit est requis')
      return
    }
    if (!editing.category?.trim()) {
      setSaveError('La catégorie est requise')
      return
    }
    const hasAnyPrice =
      typeof editing.baseCost === 'number' && editing.baseCost > 0 ||
      typeof editing.price1688 === 'number' && editing.price1688 > 0 ||
      typeof editing.price === 'number' && editing.price > 0
    if (!hasAnyPrice && !editing.requiresQuote) {
      setSaveError('Renseignez un prix, un coût de base ou cochez "Sur devis"')
      return
    }

    setSaving(true)

    try {
      const method = editing._id ? 'PATCH' : 'POST'
      const payload: Record<string, unknown> = {
        ...editing,
        exchangeRate: editing.exchangeRate ?? 100,
        insuranceRate: editing.insuranceRate ?? 2.5,
        minOrderQty: editing.minOrderQty ?? 1,
        ...(editing.groupBuyEnabled ? {
          groupBuyMinQty: editing.groupBuyMinQty || 10,
          groupBuyTargetQty: editing.groupBuyTargetQty || 50,
        } : {}),
        priceTiers: editing.priceTiers?.map(tier => ({ ...tier, minQty: tier.minQty || 1 })),
        gallery: (editing.gallery || []).filter(Boolean),
        descriptionImages: (editing.descriptionImages || []).filter(Boolean),
        features: (editing.features || []).map(feature => feature.trim()).filter(Boolean),
        colorOptions: (editing.colorOptions || []).map(option => option.trim()).filter(Boolean),
        variantOptions: (editing.variantOptions || []).map(option => option.trim()).filter(Boolean),
        shippingOverrides: ensureOverrides(editing.shippingOverrides).map(override => ({
          ...override,
          ratePerKg: override.ratePerKg ?? undefined,
          ratePerM3: override.ratePerM3 ?? undefined,
          flatFee: override.flatFee ?? undefined
        }))
      }
      if (editing._id) payload.id = editing._id

      const res = await fetch('/api/products', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
      
      const data = await res.json()
      
      if (!res.ok) {
        const errorMsg = data?.error || 'Erreur lors de la sauvegarde'
        setSaveError(errorMsg)
        return
      }
      
      // Sauvegarde réussie - supprimer le brouillon
      clearDraft()
      setEditing(null)
      setAutoPrice(false)
      setLastSaved(null)
      syncProductParam(null)
      await refresh()
    } catch (error: any) {
      // Sauvegarder en brouillon en cas d'erreur
      if (editing && !editing._id) {
        saveDraft(editing)
        setLastSaved(new Date())
      }
      setSaveError(error?.message || 'Erreur réseau lors de la sauvegarde')
    } finally {
      setSaving(false)
    }
  }

  const onDelete = async (id?: string) => {
    if (!id) return
    if (!confirm('Supprimer ce produit ?')) return
    const res = await fetch(`/api/products?id=${id}`, { method: 'DELETE' })
    if (!res.ok) return alert('Suppression échouée')
    await refresh()
  }

  // Deep-link du tiroir : ?produit=<id> — URL partageable (vision chantier drawers)
  const syncProductParam = (id: string | null) => {
    if (typeof window === 'undefined') return
    const url = new URL(window.location.href)
    if (id) url.searchParams.set('produit', id)
    else url.searchParams.delete('produit')
    window.history.replaceState(null, '', url.toString())
  }

  const openEditor = (product: Product) => {
    setAutoPrice(autoPriceFor(product))
    setActiveTab('info')
    setEditing({
      ...empty,
      ...product,
      gallery: product.gallery || [],
      features: product.features || [],
      colorOptions: product.colorOptions || [],
      variantOptions: product.variantOptions || [],
      shippingOverrides: ensureOverrides(product.shippingOverrides),
      sourcing: product.sourcing || {}
    })
    if (product._id) syncProductParam(String(product._id))
  }

  // Copie complète côté serveur (non publiée), puis ouverture pour ajustement
  const onDuplicate = async (product: Product) => {
    if (!product._id || duplicatingId) return
    setDuplicatingId(product._id)
    try {
      const res = await fetch('/api/admin/products/duplicate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: product._id })
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.item) {
        alert(data?.error || 'Duplication échouée')
        return
      }
      await refresh()
      openEditor({ ...data.item, _id: String(data.item._id) })
    } finally {
      setDuplicatingId(null)
    }
  }

  const selectedCount = selectedIds.size

  const toggleSelected = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }

  const selectAllOnPage = (checked: boolean) => {
    setSelectedIds(() => {
      if (!checked) return new Set()
      const next = new Set<string>()
      for (const p of items) {
        if (p?._id) next.add(String(p._id))
      }
      return next
    })
  }

  const applyBulkAction = async () => {
    if (selectedCount === 0) return
    if (bulkAction === 'none') return

    const ids = Array.from(selectedIds)

    if (bulkAction === 'delete') {
      if (!confirm(`Supprimer définitivement ${selectedCount} produit(s) ?\n\nCette action est irréversible : les fiches seront effacées du catalogue (les commandes déjà passées conservent leurs lignes).`)) return
      setBulkLoading(true)
      try {
        const res = await fetch('/api/products/bulk', {
          method: 'DELETE',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids })
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data?.success) throw new Error(data?.error || 'Erreur suppression')
        await refresh()
        setSelectedIds(new Set())
        setBulkAction('none')
      } catch (e: any) {
        alert(e?.message || 'Erreur suppression')
      } finally {
        setBulkLoading(false)
      }
      return
    }

    const set: any = {}

    if (bulkAction === 'publish') set.isPublished = true
    if (bulkAction === 'unpublish') set.isPublished = false
    if (bulkAction === 'feature') set.isFeatured = true
    if (bulkAction === 'unfeature') set.isFeatured = false
    if (bulkAction === 'set-category') set.category = bulkCategory
    if (bulkAction === 'set-corporate-visible') set.corporateVisible = true
    if (bulkAction === 'set-corporate-hidden') set.corporateVisible = false

    const channelToggle = bulkAction.startsWith('set-channel-') || bulkAction.startsWith('unset-channel-')
    if (channelToggle) {
      const channel = bulkAction.replace('set-channel-', '').replace('unset-channel-', '') as 'marketplace' | 'corporate' | 'xeuy-bi'
      if (bulkAction.startsWith('set-channel-')) set.addChannel = channel
      else set.removeChannel = channel
    }

    if (bulkAction === 'set-category' && !String(bulkCategory || '').trim()) {
      alert('Veuillez choisir une catégorie dans la liste.')
      return
    }

    const label =
      bulkAction === 'publish'
        ? 'Publier'
        : bulkAction === 'unpublish'
        ? 'Dépublier'
        : bulkAction === 'feature'
        ? 'Mettre en avant'
        : bulkAction === 'unfeature'
        ? 'Retirer mise en avant'
        : bulkAction === 'set-category'
        ? 'Changer catégorie'
        : bulkAction === 'set-corporate-visible'
        ? 'Rendre visible corporate'
        : bulkAction === 'set-corporate-hidden'
        ? 'Masquer corporate'
        : bulkAction.startsWith('set-channel-')
        ? `Ajouter canal ${bulkAction.replace('set-channel-', '')}`
        : `Retirer canal ${bulkAction.replace('unset-channel-', '')}`

    if (!confirm(`${label} sur ${selectedCount} produit(s) ?`)) return

    setBulkLoading(true)
    try {
      const res = await fetch('/api/products/bulk', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids, set })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Erreur bulk update')
      }
      await refresh()
      setBulkAction('none')
      setBulkCategory('')
    } catch (e: any) {
      alert(e?.message || 'Erreur bulk update')
    } finally {
      setBulkLoading(false)
    }
  }

  const computedDisplayPrice = (product: Product) => {
    if (typeof product.price === 'number') return formatCurrency(product.price, product.currency)
    if (typeof product.b2bPrice === 'number') return formatCurrency(product.b2bPrice, product.currency)
    if (typeof product.baseCost === 'number') {
      const margin = typeof product.marginRate === 'number' ? product.marginRate : 0
      const sale = Math.round(product.baseCost * (1 + margin / 100))
      return formatCurrency(sale, product.currency)
    }
    return '-'
  }

  const suggestedSalePrice = (product: Product): number | undefined => priceBreakdown(product)?.total

  const suggestedPrice = editing ? suggestedSalePrice(editing) : undefined

  /** Calcul auto activé à l'ouverture si le prix actuel est vide ou déjà celui de la formule (sinon prix saisi à la main conservé). */
  const autoPriceFor = (product: Product) => !product.price || product.price === suggestedSalePrice(product)

  const handleImportedProduct = async (product: Product) => {
    setAutoPrice(true)
    setActiveTab('info')
    setEditing({
      ...empty,
      ...product,
      gallery: product.gallery || [],
      features: product.features || [],
      tags: product.tags || [],
      colorOptions: product.colorOptions || [],
      variantOptions: product.variantOptions || [],
      shippingOverrides: ensureOverrides(product.shippingOverrides),
      sourcing: product.sourcing || {}
    })
    await refresh()
  }

  const uploadMediaFile = async (file: File) => {
    const formData = new FormData()
    formData.append('file', file)
    formData.append('type', 'products') // Type spécifique pour les produits
    
    const res = await fetch('/api/upload', {
      method: 'POST',
      body: formData,
      credentials: 'include' // Important pour l'authentification
    })
    
    if (!res.ok) {
      const errorData = await res.json().catch(() => ({ error: 'Erreur inconnue' }))
      console.error('Erreur upload:', res.status, errorData)
      throw new Error(errorData.error || `Erreur ${res.status}`)
    }
    
    const data = await res.json()
    const url = data?.url
    if (typeof url !== 'string') {
      throw new Error('Réponse inattendue du serveur')
    }
    return url
  }

  const handleMainImageUpload = async (file: File) => {
    if (!file) return
    try {
      setUploadingMain(true)
      const url = await uploadMediaFile(file)
      setEditing(prev => (prev
        ? {
            ...prev,
            image: url,
            gallery: prev.gallery && prev.gallery.length > 0 ? prev.gallery : [url]
          }
        : prev))
    } catch (error) {
      console.error('Upload image principale', error)
      alert('Téléversement de l’image impossible. Ajoutez une URL ou réessayez.')
    } finally {
      setUploadingMain(false)
    }
  }

  const handleGalleryUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    try {
      setUploadingGallery(true)
      const uploads: string[] = []
      for (const file of Array.from(files)) {
        try {
          const url = await uploadMediaFile(file)
          uploads.push(url)
        } catch (error) {
          console.error('Upload galerie', error)
        }
      }
      if (uploads.length > 0) {
        setEditing(prev => (prev ? { ...prev, gallery: [...(prev.gallery || []), ...uploads] } : prev))
      }
    } catch (error) {
      console.error('Galerie import', error)
      alert('Impossible d\'ajouter certains fichiers.')
    } finally {
      setUploadingGallery(false)
    }
  }

  const handleDescImagesUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    try {
      setUploadingDescImages(true)
      const uploads: string[] = []
      for (const file of Array.from(files)) {
        try {
          const url = await uploadMediaFile(file)
          uploads.push(url)
        } catch (error) {
          console.error('Upload description image', error)
        }
      }
      if (uploads.length > 0) {
        setEditing(prev => (prev ? { ...prev, descriptionImages: [...(prev.descriptionImages || []), ...uploads] } : prev))
      }
    } catch (error) {
      console.error('Description images import', error)
    } finally {
      setUploadingDescImages(false)
    }
  }

  const handleDropUpload = async (e: React.DragEvent, target: 'gallery' | 'desc') => {
    e.preventDefault()
    if (target === 'gallery') setDragOverGallery(false)
    else setDragOverDesc(false)

    if (dragItem) {
      handleImageReorderDrop(target)
      return
    }

    const files = e.dataTransfer.files
    if (!files || files.length === 0) return
    const imageFiles = Array.from(files).filter(f => f.type.startsWith('image/') || f.type.startsWith('video/'))
    if (imageFiles.length === 0) return

    const fileList = Object.assign(imageFiles, { item: (i: number) => imageFiles[i] }) as unknown as FileList
    if (target === 'gallery') {
      await handleGalleryUpload(fileList)
    } else {
      await handleDescImagesUpload(fileList)
    }
  }

  const handleDragOver = (e: React.DragEvent, target: 'gallery' | 'desc') => {
    e.preventDefault()
    e.dataTransfer.dropEffect = dragItem ? 'move' : 'copy'
    if (target === 'gallery') setDragOverGallery(true)
    else setDragOverDesc(true)
  }

  const handleDragLeave = (target: 'gallery' | 'desc') => {
    if (target === 'gallery') setDragOverGallery(false)
    else setDragOverDesc(false)
  }

  const moveImage = (type: 'gallery' | 'desc', fromIndex: number, toIndex: number) => {
    if (!editing) return
    const field = type === 'gallery' ? 'gallery' : 'descriptionImages'
    const arr = [...(editing[field] || [])]
    if (fromIndex < 0 || fromIndex >= arr.length || toIndex < 0 || toIndex >= arr.length) return
    const [moved] = arr.splice(fromIndex, 1)
    arr.splice(toIndex, 0, moved)
    setEditing({ ...editing, [field]: arr })
  }

  const handleImageReorderDrop = (targetType: 'gallery' | 'desc') => {
    if (!dragItem || !dragOverItem || !editing) {
      setDragItem(null)
      setDragOverItem(null)
      return
    }
    if (dragItem.type === targetType && dragOverItem.type === targetType) {
      moveImage(targetType, dragItem.index, dragOverItem.index)
    } else if (dragItem.type !== targetType) {
      const sourceField = dragItem.type === 'gallery' ? 'gallery' : 'descriptionImages'
      const targetField = targetType === 'gallery' ? 'gallery' : 'descriptionImages'
      const sourceArr = [...(editing[sourceField] || [])]
      const targetArr = [...(editing[targetField] || [])]
      const [moved] = sourceArr.splice(dragItem.index, 1)
      const insertAt = dragOverItem ? dragOverItem.index : targetArr.length
      targetArr.splice(insertAt, 0, moved)
      setEditing({ ...editing, [sourceField]: sourceArr, [targetField]: targetArr })
    }
    setDragItem(null)
    setDragOverItem(null)
  }

  const transferImage = (fromType: 'gallery' | 'desc', index: number) => {
    if (!editing) return
    const sourceField = fromType === 'gallery' ? 'gallery' : 'descriptionImages'
    const targetField = fromType === 'gallery' ? 'descriptionImages' : 'gallery'
    const sourceArr = [...(editing[sourceField] || [])]
    const targetArr = [...(editing[targetField] || [])]
    const [moved] = sourceArr.splice(index, 1)
    targetArr.push(moved)
    setEditing({ ...editing, [sourceField]: sourceArr, [targetField]: targetArr })
  }

  const renderInfoTab = () => {
    if (!editing) return null
    return (
      <div className="space-y-6">
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-emerald-700">
            <Sparkles className="h-4 w-4" />
            Fiche produit
          </div>
          <div className="mt-4 space-y-3">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-gray-500">Nom du produit *</span>
              <input
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                placeholder="Ex: Caméra Hikvision 4MP PoE"
                value={editing.name}
                onChange={e => setEditing({ ...editing, name: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-gray-500">Accroche / bénéfice principal</span>
              <input
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                placeholder="Ex: Surveillance HD, vision nocturne 30m, installation plug & play"
                value={editing.tagline || ''}
                onChange={e => setEditing({ ...editing, tagline: e.target.value })}
              />
            </label>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-500">Catégorie *</label>
              <CategorySelect
                value={editing.category || ''}
                options={categoryOptions}
                onChange={(val) => setEditing({ ...editing, category: val })}
                placeholder="Choisir une catégorie"
                showSubCategories={true}
                showCounts={true}
                allowEmpty={false}
                className="w-full"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <label className="space-y-1">
                <span className="block text-xs font-medium text-gray-500">État</span>
                <select
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm bg-white"
                  value={editing.condition || 'new'}
                  onChange={e => setEditing({ ...editing, condition: (e.target.value as any) || 'new' })}
                >
                  <option value="new">Neuf</option>
                  <option value="used">Occasion (Seconde main)</option>
                  <option value="refurbished">Refurb (Reconditionné)</option>
                </select>
              </label>
              <div className="flex items-end">
                <div className="flex flex-wrap gap-2">
                  {(editing.condition === 'used') && (
                    <span className="inline-flex items-center rounded-full bg-amber-50 text-amber-700 px-2 py-0.5 text-xs font-semibold">Occasion</span>
                  )}
                  {(editing.condition === 'refurbished') && (
                    <span className="inline-flex items-center rounded-full bg-indigo-50 text-indigo-700 px-2 py-0.5 text-xs font-semibold">Refurb</span>
                  )}
                  {(editing.condition === 'new' || !editing.condition) && (
                    <span className="inline-flex items-center rounded-full bg-emerald-50 text-emerald-700 px-2 py-0.5 text-xs font-semibold">Neuf</span>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
              <div className="text-xs font-medium text-gray-600 mb-2">Tags</div>
              <div className="flex flex-wrap gap-2">
                {(editing.tags || []).length === 0 && (
                  <span className="text-xs text-gray-500 italic">Aucun tag</span>
                )}
                {(editing.tags || []).map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    className="inline-flex items-center gap-2 rounded-full bg-white border border-gray-200 px-2 py-1 text-xs text-gray-700 hover:border-red-200 hover:bg-red-50"
                    onClick={() => setEditing(prev => (prev
                      ? { ...prev, tags: (prev.tags || []).filter(t => t !== tag) }
                      : prev))}
                    title="Retirer"
                  >
                    <span>#{tag}</span>
                    <span className="text-gray-400">×</span>
                  </button>
                ))}
              </div>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <input
                  className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm"
                  placeholder="Ajouter un tag (ex: promo, hikvision, poe...)"
                  value={newTagInput}
                  onChange={(e) => setNewTagInput(e.target.value)}
                />
                <button
                  type="button"
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                  onClick={() => {
                    const tag = newTagInput.trim().replace(/^#/, '')
                    if (!tag) return
                    setEditing(prev => {
                      if (!prev) return prev
                      const next = Array.isArray(prev.tags) ? [...prev.tags] : []
                      if (!next.some(t => String(t).toLowerCase() === tag.toLowerCase())) next.push(tag)
                      return { ...prev, tags: next }
                    })
                    setNewTagInput('')
                  }}
                >
                  <Plus className="h-4 w-4" /> Ajouter
                </button>
              </div>
              <p className="mt-2 text-xs text-gray-500">
                Les tags <span className="font-semibold">occasion</span> / <span className="font-semibold">refurb</span> sont ajoutés automatiquement selon l’état lors de l’enregistrement.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">
                Description détaillée
              </label>
              <Suspense fallback={
                <div className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm h-[160px] flex items-center justify-center bg-gray-50">
                  <Loader2 className="h-5 w-5 animate-spin text-gray-400" />
                </div>
              }>
                <RichTextEditor
                  value={editing.description || ''}
                  onChange={(html) => setEditing({ ...editing, description: html })}
                  placeholder="Décrivez le produit : caractéristiques, avantages, utilisations..."
                />
              </Suspense>
              <p className="mt-1 text-xs text-gray-400">
                Utilisez la barre d&apos;outils pour mettre en forme : gras, italique, listes, titres...
              </p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-gray-100 pt-3 text-sm text-gray-600">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={!!editing.isPublished} onChange={e => setEditing({ ...editing, isPublished: e.target.checked })} />
              Visible sur la boutique
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={!!editing.isFeatured} onChange={e => setEditing({ ...editing, isFeatured: e.target.checked })} />
              Mettre en avant
            </label>
          </div>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-emerald-700">
            <Layers className="h-4 w-4" />
            Points clés & options
          </div>
          <div className="mt-4 space-y-4 text-sm text-gray-700">
            <label className="space-y-1">
              <span>Points forts (1 par ligne)</span>
              <textarea
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                rows={4}
                value={(editing.features || []).join('\n')}
                onChange={e => setEditing({
                  ...editing,
                  features: e.target.value.split(/\r?\n/)
                })}
              />
            </label>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <label className="space-y-1">
                <span>Options couleur (1 par ligne)</span>
                <textarea
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                  rows={3}
                  value={(editing.colorOptions || []).join('\n')}
                  onChange={e => setEditing({
                    ...editing,
                    colorOptions: e.target.value.split(/\r?\n/)
                  })}
                />
              </label>
              <label className="space-y-1">
                <span>Variantes / conditionnements (1 par ligne)</span>
                <textarea
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                  rows={3}
                  value={(editing.variantOptions || []).join('\n')}
                  onChange={e => setEditing({
                    ...editing,
                    variantOptions: e.target.value.split(/\r?\n/)
                  })}
                />
              </label>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-emerald-700">
            <MapPin className="h-4 w-4" />
            Sourcing Chine & fournisseur
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 text-sm text-gray-700 md:grid-cols-2">
            <label className="space-y-1">
              <span>Plateforme</span>
              <select
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                value={editing.sourcing?.platform || ''}
                onChange={e => setEditing({
                  ...editing,
                  sourcing: { ...editing.sourcing, platform: e.target.value || undefined }
                })}
              >
                <option value="">--</option>
                <option value="aliexpress">Plateforme A</option>
                <option value="1688">Plateforme B</option>
                <option value="alibaba">Plateforme C</option>
                <option value="taobao">Plateforme D</option>
                <option value="factory">Fournisseur direct</option>
              </select>
            </label>
            <label className="space-y-1">
              <span>Fournisseur / contact</span>
              <input
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                value={editing.sourcing?.supplierName || ''}
                onChange={e => setEditing({
                  ...editing,
                  sourcing: { ...editing.sourcing, supplierName: e.target.value || undefined }
                })}
              />
            </label>
            <label className="space-y-1">
              <span>Coordonnées (WeChat / téléphone)</span>
              <input
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                value={editing.sourcing?.supplierContact || ''}
                onChange={e => setEditing({
                  ...editing,
                  sourcing: { ...editing.sourcing, supplierContact: e.target.value || undefined }
                })}
              />
            </label>
            <label className="space-y-1">
              <span>Lien produit</span>
              <input
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                value={editing.sourcing?.productUrl || ''}
                onChange={e => setEditing({
                  ...editing,
                  sourcing: { ...editing.sourcing, productUrl: e.target.value || undefined }
                })}
              />
            </label>
            <label className="space-y-1 md:col-span-2">
              <span>Notes internes</span>
              <textarea
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                rows={3}
                value={editing.sourcing?.notes || ''}
                onChange={e => setEditing({
                  ...editing,
                  sourcing: { ...editing.sourcing, notes: e.target.value || undefined }
                })}
              />
            </label>
          </div>
        </div>

        <div className="rounded-xl border border-blue-200 bg-blue-50 p-5 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-blue-700">
            <Share2 className="h-4 w-4" />
            Canaux de distribution
          </div>
          <div className="mt-4 flex flex-wrap gap-4">
            {(['marketplace', 'corporate', 'xeuy-bi'] as const).map((channel) => (
              <label key={channel} className="inline-flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={(editing.channels || []).includes(channel)}
                  onChange={(e) => {
                    const current = new Set(editing.channels || [])
                    if (e.target.checked) {
                      current.add(channel)
                    } else {
                      current.delete(channel)
                    }
                    setEditing({ ...editing, channels: Array.from(current) as Product['channels'] })
                  }}
                />
                <span className="capitalize">{channel === 'xeuy-bi' ? 'Xeuy Bi (pièces)' : channel}</span>
              </label>
            ))}
          </div>
          <label className="mt-3 inline-flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={!!editing.corporateVisible}
              onChange={(e) => setEditing({ ...editing, corporateVisible: e.target.checked })}
            />
            <span className="font-medium text-blue-900">Visible sur le catalogue corporate (itvisionplus.sn/produits)</span>
          </label>
        </div>
      </div>
    )
  }

  const renderDetailsTab = () => {
    if (!editing) return null
    return (
      <div className="space-y-6">
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-emerald-700">
            <Layers className="h-4 w-4" />
            Disponibilité & opérations
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 text-sm text-gray-700 md:grid-cols-2">
            <label className="space-y-1">
              <span>Statut de disponibilité</span>
              <select
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                value={editing.stockStatus || 'preorder'}
                onChange={e => setEditing({ ...editing, stockStatus: e.target.value as Product['stockStatus'] })}
              >
                <option value="in_stock">Disponible à Dakar</option>
                <option value="preorder">Commande Chine</option>
                <option value="out_of_stock">Rupture temporaire</option>
              </select>
            </label>
            <label className="space-y-1">
              <span>Stock disponible (unités)</span>
              <NumInput
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                integer
                value={editing.stockQuantity}
                onChange={v => setEditing({ ...editing, stockQuantity: v })}
              />
            </label>
            <label className="space-y-1">
              <span>Délai moyen côté Chine (jours)</span>
              <NumInput
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                integer
                value={editing.leadTimeDays}
                onChange={v => setEditing({ ...editing, leadTimeDays: v })}
              />
            </label>
            <label className="space-y-1">
              <span>Délai indicatif (jours)</span>
              <NumInput
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                integer
                value={editing.deliveryDays}
                onChange={v => setEditing({ ...editing, deliveryDays: v })}
              />
            </label>
          </div>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-emerald-700">
            <Truck className="h-4 w-4" />
            Poids & dimensions
          </div>
          <p className="text-xs text-gray-500 mt-1">Le poids brut est utilisé pour calculer les frais de transport</p>
          <div className="mt-4 grid grid-cols-1 gap-4 text-sm text-gray-700 md:grid-cols-4">
            <label className="space-y-1">
              <span>Poids net (kg)</span>
              <NumInput
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                min="0"
                step="0.01"
                placeholder="Sans emballage"
                value={editing.netWeightKg}
                onChange={v => setEditing({ ...editing, netWeightKg: v })}
              />
            </label>
            <label className="space-y-1">
              <span>Poids brut (kg) *</span>
              <NumInput
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium"
                min="0"
                step="0.01"
                placeholder="Avec emballage"
                value={editing.grossWeightKg ?? editing.weightKg}
                onChange={v => {
                  const val = v
                  setEditing({ ...editing, grossWeightKg: val, weightKg: val })
                }}
              />
            </label>
            <label className="space-y-1">
              <span>Poids emballage (kg)</span>
              <NumInput
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                min="0"
                step="0.01"
                placeholder="Auto-calculé"
                value={editing.packagingWeightKg}
                onChange={v => setEditing({ ...editing, packagingWeightKg: v })}
              />
            </label>
            <label className="space-y-1">
              <span>Volume (m³)</span>
              <NumInput
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                min="0"
                step="0.001"
                placeholder="Auto si dimensions"
                value={editing.volumeM3}
                onChange={v => setEditing({ ...editing, volumeM3: v })}
              />
            </label>
            <label className="space-y-1">
              <span>Longueur (cm)</span>
              <NumInput
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                min="0"
                step="0.1"
                value={editing.lengthCm}
                onChange={v => setEditing({ ...editing, lengthCm: v })}
              />
            </label>
            <label className="space-y-1">
              <span>Largeur (cm)</span>
              <NumInput
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                min="0"
                step="0.1"
                value={editing.widthCm}
                onChange={v => setEditing({ ...editing, widthCm: v })}
              />
            </label>
            <label className="space-y-1">
              <span>Hauteur (cm)</span>
              <NumInput
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                min="0"
                step="0.1"
                value={editing.heightCm}
                onChange={v => setEditing({ ...editing, heightCm: v })}
              />
            </label>
          </div>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-emerald-700">
            <MapPin className="h-4 w-4" />
            Message logistique & disponibilité
          </div>
          <textarea
            className="mt-4 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
            rows={3}
            placeholder="Ex: Import Chine (freight 3j / 15j / 60j). Stock à Dakar sous 48h."
            value={editing.availabilityNote || ''}
            onChange={e => setEditing({ ...editing, availabilityNote: e.target.value })}
          />
        </div>
      </div>
    )
  }

  const renderMediaTab = () => {
    if (!editing) return null

    const renderImageGrid = (
      images: string[],
      type: 'gallery' | 'desc',
      field: 'gallery' | 'descriptionImages'
    ) => (
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
        {images.map((url, index) => (
          <div
            key={`${type}-${url}-${index}`}
            draggable
            onDragStart={() => setDragItem({ type, index })}
            onDragOver={(e) => { e.preventDefault(); setDragOverItem({ type, index }) }}
            onDragEnd={() => { setDragItem(null); setDragOverItem(null) }}
            onDrop={(e) => { e.preventDefault(); e.stopPropagation(); handleImageReorderDrop(type) }}
            className={`group relative overflow-hidden rounded-lg border-2 transition-all cursor-grab active:cursor-grabbing ${
              dragOverItem?.type === type && dragOverItem?.index === index
                ? 'border-emerald-400 bg-emerald-50 scale-105'
                : dragItem?.type === type && dragItem?.index === index
                  ? 'border-emerald-300 opacity-50'
                  : 'border-gray-200 hover:border-gray-300'
            }`}
          >
            {isVideoUrl(url) ? (
              <div className="relative h-24 w-full bg-black">
                <video src={url} muted playsInline preload="metadata" className="h-24 w-full object-cover opacity-90" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="rounded-full bg-black/60 text-white p-2"><Play className="h-4 w-4" /></div>
                </div>
              </div>
            ) : isYouTubeUrl(url) ? (
              <div className="relative h-24 w-full bg-gray-900 flex items-center justify-center text-white">
                <div className="flex items-center gap-2 text-xs font-semibold"><Play className="h-4 w-4" /> YouTube</div>
              </div>
            ) : (
              <img src={url} alt={`${type} ${index + 1}`} className="h-24 w-full object-cover" />
            )}
            <div className="absolute left-1 top-1 hidden group-hover:flex">
              <div className="rounded bg-black/60 p-0.5 text-white"><GripVertical className="h-3.5 w-3.5" /></div>
            </div>
            <div className="absolute top-1 right-1 hidden group-hover:flex gap-1">
              {index > 0 && (
                <button type="button" className="rounded-full bg-black/60 p-1 text-white hover:bg-black/80"
                  onClick={() => moveImage(type, index, index - 1)}>
                  <ArrowLeft className="h-3 w-3" />
                </button>
              )}
              {index < images.length - 1 && (
                <button type="button" className="rounded-full bg-black/60 p-1 text-white hover:bg-black/80"
                  onClick={() => moveImage(type, index, index + 1)}>
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
              <button type="button" className="rounded-full bg-purple-600/80 p-1 text-white hover:bg-purple-700"
                title={type === 'gallery' ? 'Déplacer vers Description' : 'Déplacer vers Galerie'}
                onClick={() => transferImage(type, index)}>
                <FileImage className="h-3 w-3" />
              </button>
              <button type="button" className="rounded-full bg-red-600/80 p-1 text-white hover:bg-red-700"
                onClick={() => setEditing(prev => (prev
                  ? { ...prev, [field]: (prev[field] || []).filter((_: string, idx: number) => idx !== index) }
                  : prev))}>
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
            <div className="absolute bottom-0 left-0 right-0 bg-black/50 text-white text-[10px] text-center py-0.5 hidden group-hover:block">
              {index + 1}/{images.length}
            </div>
          </div>
        ))}
      </div>
    )

    return (
      <div className="space-y-6">
        {/* Image principale */}
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-emerald-700">
            <ImageIcon className="h-4 w-4" />
            Image principale
          </div>
          <FileDropZone accept="image/*" maxSizeMb={10} disabled={uploadingMain} onFiles={files => handleMainImageUpload(files[0])} overlayLabel="Déposez l’image principale">
          <div className="mt-4 flex flex-col gap-4 lg:flex-row">
            <div className="w-full overflow-hidden rounded-lg border border-dashed border-gray-200 bg-gray-50 lg:w-56">
              {editing.image ? (
                <img src={editing.image} alt={editing.name || 'Visuel produit'} className="h-36 w-full object-cover" />
              ) : (
                <div className="flex h-36 items-center justify-center text-xs text-gray-400">Glissez une image ici</div>
              )}
            </div>
            <div className="flex-1 space-y-3 text-sm text-gray-700">
              <input
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                placeholder="https://..."
                value={editing.image || ''}
                onChange={e => setEditing({ ...editing, image: e.target.value })}
              />
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm text-emerald-700 transition hover:border-emerald-300 hover:bg-emerald-50">
                  <Upload className="h-4 w-4" />
                  <span>Téléverser</span>
                  <input type="file" className="hidden" accept="image/*"
                    onChange={e => { const file = e.target.files?.[0]; if (file) handleMainImageUpload(file) }}
                    disabled={uploadingMain} />
                </label>
                {uploadingMain && <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />}
              </div>
            </div>
          </div>
          </FileDropZone>
        </div>

        {/* Galerie produit (miniatures affichées sur la page produit) */}
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-emerald-700">
              <ImageIcon className="h-4 w-4" />
              Galerie produit
              <span className="text-xs font-normal normal-case text-gray-400">— miniatures affichées sur la fiche</span>
            </div>
            <span className="text-xs text-gray-400">{(editing.gallery || []).length} image(s)</span>
          </div>

          <div
            className={`mt-4 rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
              dragOverGallery ? 'border-emerald-400 bg-emerald-50' : 'border-gray-200 bg-gray-50'
            }`}
            onDragOver={e => handleDragOver(e, 'gallery')}
            onDragLeave={() => handleDragLeave('gallery')}
            onDrop={e => handleDropUpload(e, 'gallery')}
          >
            <Upload className="mx-auto h-8 w-8 text-gray-300" />
            <p className="mt-2 text-sm text-gray-500">
              Glissez-déposez des images ici ou
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
                <Upload className="h-4 w-4" />
                <span>Parcourir</span>
                <input type="file" className="hidden" multiple accept="image/*,video/*"
                  onChange={e => handleGalleryUpload(e.target.files)} disabled={uploadingGallery} />
              </label>
              <div className="flex items-center gap-2">
                <input
                  className="rounded-lg border border-gray-200 px-3 py-2 text-sm w-60"
                  placeholder="Ou coller une URL..."
                  value={newGalleryInput}
                  onChange={e => setNewGalleryInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && newGalleryInput.trim()) {
                      setEditing(prev => (prev ? { ...prev, gallery: [...(prev.gallery || []), newGalleryInput.trim()] } : prev))
                      setNewGalleryInput('')
                    }
                  }}
                />
                <button type="button"
                  className="rounded-lg bg-gray-200 px-3 py-2 text-sm hover:bg-gray-300"
                  onClick={() => {
                    if (!newGalleryInput.trim()) return
                    setEditing(prev => (prev ? { ...prev, gallery: [...(prev.gallery || []), newGalleryInput.trim()] } : prev))
                    setNewGalleryInput('')
                  }}>
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>
            {uploadingGallery && (
              <p className="mt-3 flex items-center justify-center gap-2 text-xs text-emerald-600">
                <Loader2 className="h-3 w-3 animate-spin" /> Téléversement en cours...
              </p>
            )}
          </div>

          {(editing.gallery?.length ?? 0) > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-xs text-gray-400">Glissez pour réorganiser · Survolez pour les actions</p>
              {renderImageGrid(editing.gallery || [], 'gallery', 'gallery')}
            </div>
          )}
        </div>

        {/* Images de description / présentation (grandes images) */}
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-purple-700">
              <FileImage className="h-4 w-4" />
              Images et vidéos de description
              <span className="text-xs font-normal normal-case text-gray-400">— grand format, section « Détails du produit »</span>
            </div>
            <span className="text-xs text-gray-400">{(editing.descriptionImages || []).length} média(s)</span>
          </div>

          <div
            className={`mt-4 rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
              dragOverDesc ? 'border-purple-400 bg-purple-50' : 'border-gray-200 bg-gray-50'
            }`}
            onDragOver={e => handleDragOver(e, 'desc')}
            onDragLeave={() => handleDragLeave('desc')}
            onDrop={e => handleDropUpload(e, 'desc')}
          >
            <FileImage className="mx-auto h-8 w-8 text-gray-300" />
            <p className="mt-2 text-sm text-gray-500">
              Glissez-déposez des images ou des vidéos (MP4, WebM) ici
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-purple-600 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-700">
                <Upload className="h-4 w-4" />
                <span>Parcourir</span>
                <input type="file" className="hidden" multiple accept="image/*,video/*"
                  onChange={e => handleDescImagesUpload(e.target.files)} disabled={uploadingDescImages} />
              </label>
              <div className="flex items-center gap-2">
                <input
                  className="w-60 rounded-lg border border-gray-200 px-3 py-2 text-sm"
                  placeholder="Ou coller une URL (image, vidéo, YouTube)…"
                  value={newDescInput}
                  onChange={e => setNewDescInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && newDescInput.trim()) {
                      setEditing(prev => (prev ? { ...prev, descriptionImages: [...(prev.descriptionImages || []), newDescInput.trim()] } : prev))
                      setNewDescInput('')
                    }
                  }}
                />
                <button type="button"
                  className="rounded-lg bg-gray-200 px-3 py-2 text-sm hover:bg-gray-300"
                  aria-label="Ajouter l'URL aux médias de description"
                  onClick={() => {
                    if (!newDescInput.trim()) return
                    setEditing(prev => (prev ? { ...prev, descriptionImages: [...(prev.descriptionImages || []), newDescInput.trim()] } : prev))
                    setNewDescInput('')
                  }}>
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>
            {uploadingDescImages && (
              <p className="mt-3 flex items-center justify-center gap-2 text-xs text-purple-600">
                <Loader2 className="h-3 w-3 animate-spin" /> Téléversement en cours...
              </p>
            )}
          </div>

          {(editing.descriptionImages?.length ?? 0) > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-xs text-gray-400">Glissez pour réorganiser · Survolez pour les actions</p>
              {renderImageGrid(editing.descriptionImages || [], 'desc', 'descriptionImages')}
            </div>
          )}
        </div>
      </div>
    )
  }

  const renderPricingTab = () => {
    if (!editing) return null
    const shippingOverrides = ensureOverrides(editing.shippingOverrides)
    const sourcing = editing.sourcing || {}
    const platformRate = sourceRef.rates.CNY || DEFAULT_EXCHANGE_RATE
    const saleCurrency = (sourcing.sourceCurrency || 'CNY').toUpperCase()
    const transportCny = typeof sourcing.inlandTransportCny === 'number' ? sourcing.inlandTransportCny : sourceRef.inlandTransportCny
    const saleCny = sourceToCny(sourcing.sourcePrice, saleCurrency, sourceRef.rates)
    const computedSourceCny = saleCny !== undefined ? round2(saleCny + transportCny) : undefined
    const sourceAdjusted = computedSourceCny !== undefined && !!editing.price1688 && Math.abs(editing.price1688 - computedSourceCny) > 0.01
    const breakdown = priceBreakdown(editing)
    const b2bSuggested = editing.price ? Math.round(editing.price * (1 - sourceRef.b2bDiscountPercent / 100)) : undefined
    const displayedPrice = editing.price || editing.b2bPrice || breakdown?.total
    const priceGap = breakdown && editing.price ? editing.price - breakdown.total : 0
    const inputClass = 'w-full rounded-lg border border-gray-200 px-3 py-2 text-sm'
    const fcfa = (n: number) => formatCurrency(n, 'FCFA')

    // Prix de vente relevé (toute devise) → yuans + transport Chine → prix source → coût FCFA
    const updateSourceSale = (patch: Partial<NonNullable<Product['sourcing']>>) => {
      setEditing(prev => {
        if (!prev) return prev
        const nextSourcing = { ...(prev.sourcing || {}), ...patch }
        const currency = (nextSourcing.sourceCurrency || 'CNY').toUpperCase()
        const transport = typeof nextSourcing.inlandTransportCny === 'number' ? nextSourcing.inlandTransportCny : sourceRef.inlandTransportCny
        const cny = sourceToCny(nextSourcing.sourcePrice, currency, sourceRef.rates)
        if (cny === undefined) return { ...prev, sourcing: nextSourcing }
        const price1688 = round2(cny + transport)
        const rate = prev.exchangeRate || platformRate
        return { ...prev, sourcing: nextSourcing, price1688, price1688Currency: 'CNY', exchangeRate: rate, baseCost: Math.round(price1688 * rate) }
      })
    }
    const updateSourceCny = (price1688?: number) => setEditing(prev => {
      if (!prev) return prev
      const rate = prev.exchangeRate || platformRate
      return { ...prev, price1688, price1688Currency: 'CNY', exchangeRate: rate, baseCost: price1688 ? Math.round(price1688 * rate) : prev.baseCost }
    })
    const updateExchangeRate = (rate?: number) => setEditing(prev => {
      if (!prev) return prev
      return { ...prev, exchangeRate: rate, baseCost: prev.price1688 && rate ? Math.round(prev.price1688 * rate) : prev.baseCost }
    })

    return (
      <div className="space-y-6">
        {/* 1. Prix source : prix de vente relevé → yuans → coût FCFA */}
        <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-blue-700">
              <DollarSign className="h-4 w-4" />
              Prix source (achat Chine)
            </div>
            <span className="rounded-full bg-white px-2 py-0.5 text-[11px] text-gray-500">Confidentiel — non visible par le client</span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 text-sm text-gray-700 sm:grid-cols-3">
            <label className="space-y-1">
              <span>Prix de vente relevé</span>
              <NumInput
                className={inputClass}
                step="0.01"
                min="0"
                placeholder="ex. 12,50"
                value={sourcing.sourcePrice}
                onChange={v => updateSourceSale({ sourcePrice: v })}
              />
              <p className="text-xs text-gray-500">Prix affiché sur 1688 / AliExpress / Alibaba</p>
            </label>
            <label className="space-y-1">
              <span>Devise du prix relevé</span>
              <select
                className={inputClass}
                value={saleCurrency}
                onChange={e => updateSourceSale({ sourceCurrency: e.target.value })}
              >
                {SOURCE_CURRENCIES.map(code => (
                  <option key={code} value={code}>{CURRENCY_LABELS[code] || code}</option>
                ))}
              </select>
              {saleCurrency !== 'CNY' && sourceRef.rates[saleCurrency] > 0 && (
                <p className="text-xs text-gray-500">1 {saleCurrency} = {round2(sourceRef.rates[saleCurrency] / platformRate)} ¥</p>
              )}
            </label>
            <label className="space-y-1">
              <span>Transport Chine (¥)</span>
              <NumInput
                className={inputClass}
                step="0.5"
                min="0"
                placeholder={String(sourceRef.inlandTransportCny)}
                value={sourcing.inlandTransportCny}
                onChange={v => updateSourceSale({ inlandTransportCny: v })}
              />
              <p className="text-xs text-gray-500">Fournisseur → entrepôt, {sourceRef.inlandTransportCny} ¥ par défaut</p>
            </label>
          </div>

          {computedSourceCny !== undefined && (
            <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-blue-100 bg-white px-3 py-2 text-xs text-gray-700">
              <span className="font-medium">{sourcing.sourcePrice} {saleCurrency}</span>
              {saleCurrency !== 'CNY' && <span>→ {saleCny} ¥</span>}
              <span>+ {transportCny} ¥ transport</span>
              <span className="font-semibold text-blue-700">= {computedSourceCny} ¥</span>
              {sourceAdjusted && (
                <button
                  type="button"
                  className="ml-auto rounded border border-blue-200 px-2 py-0.5 font-medium text-blue-700 hover:bg-blue-50"
                  onClick={() => updateSourceCny(computedSourceCny)}
                >
                  Prix source ajusté à la main — recalculer
                </button>
              )}
            </div>
          )}

          <div className="mt-4 grid grid-cols-1 gap-4 text-sm text-gray-700 sm:grid-cols-3">
            <label className="space-y-1">
              <span>Prix source (¥ Yuan)</span>
              <NumInput
                className={`${inputClass} font-semibold`}
                step="0.01"
                min="0"
                value={editing.price1688}
                onChange={updateSourceCny}
              />
              <p className="text-xs text-gray-500">Prix d&apos;achat transport Chine inclus</p>
            </label>
            <label className="space-y-1">
              <span>Taux (1 ¥ = X FCFA)</span>
              <NumInput
                className={inputClass}
                step="0.1"
                min="0"
                placeholder={String(platformRate)}
                value={editing.exchangeRate}
                onChange={updateExchangeRate}
              />
              {editing.exchangeRate !== platformRate ? (
                <button type="button" className="text-xs font-medium text-blue-700 hover:underline" onClick={() => updateExchangeRate(platformRate)}>
                  Utiliser le taux plateforme ({platformRate})
                </button>
              ) : (
                <p className="text-xs text-gray-500">Taux plateforme</p>
              )}
            </label>
            <label className="space-y-1">
              <span>Coût fournisseur (FCFA)</span>
              <NumInput
                className={inputClass}
                min="0"
                value={editing.baseCost}
                onChange={v => setEditing({ ...editing, baseCost: v })}
              />
              <p className="text-xs text-gray-500">
                {editing.price1688 ? `= ${editing.price1688} ¥ × ${editing.exchangeRate || platformRate}` : 'Saisie directe (produit local)'}
              </p>
            </label>
          </div>
        </div>

        {/* 2. Tarification : marge + frais → prix public */}
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-emerald-700">
            <Package className="h-4 w-4" />
            Tarification & marges
          </div>
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
            <div className="grid grid-cols-1 gap-3 text-sm text-gray-700 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="font-medium">Prix de référence marché Sénégal (FCFA, à l&apos;unité)</span>
                <NumInput
                  className={inputClass}
                  min="0"
                  placeholder="ex. 85000"
                  value={editing.marketPriceFcfa}
                  onChange={v => setEditing({ ...editing, marketPriceFcfa: v })}
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium">Source du relevé</span>
                <input
                  className={inputClass}
                  maxLength={200}
                  placeholder="ex. vente IT Vision, boutique Sandaga, jumia.sn"
                  value={editing.marketPriceSource || ''}
                  onChange={e => setEditing({ ...editing, marketPriceSource: e.target.value })}
                />
              </label>
            </div>
            {editing.marketPriceFcfa && editing.marketPriceFcfa > 0 ? (
              <p className="mt-2 text-xs text-amber-800">
                Prix à l&apos;unité calé à l&apos;enregistrement : le client paiera environ <b>{fcfa(Math.round(editing.marketPriceFcfa * (1 - sourceRef.marketUnitDiscountPercent / 100)))}</b> frais et transport compris (−{sourceRef.marketUnitDiscountPercent} % vs marché, réglable dans Tarifs). Marge et prix public sont recalculés. Le prix de vente corporate ne descendra jamais sous ce montant livré.
                {editing.marketPriceUpdatedAt && <> Relevé du {new Date(editing.marketPriceUpdatedAt).toLocaleDateString('fr-FR')}.</>}
              </p>
            ) : (
              <p className="mt-2 text-xs text-gray-500">Sans référence, le prix suit la marge ci-dessous. Renseignez-la pour les produits vendus aussi en corporate : DDM à l&apos;unité ne passera jamais sous le marché.</p>
            )}
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 text-sm text-gray-700 sm:grid-cols-3">
            <label className="space-y-1">
              <span>Marge cible (%)</span>
              <NumInput
                className={inputClass}
                step="0.5"
                min="0"
                value={editing.marginRate}
                onChange={v => setEditing({ ...editing, marginRate: v })}
              />
            </label>
            <label className="space-y-1">
              <span>Frais de service (%)</span>
              <select
                className={inputClass}
                value={editing.serviceFeeRate ?? 10}
                onChange={e => setEditing({ ...editing, serviceFeeRate: Number(e.target.value) })}
              >
                {[...new Set([0, 5, 10, 15, editing.serviceFeeRate ?? 10])].sort((a, b) => a - b).map(rate => (
                  <option key={rate} value={rate}>{rate}%</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span>Assurance (%)</span>
              <NumInput
                className={inputClass}
                step="0.1"
                min="0"
                placeholder="2.5"
                value={editing.insuranceRate}
                onChange={v => setEditing({ ...editing, insuranceRate: v })}
              />
            </label>
          </div>

          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3">
            <div className="flex items-start gap-3">
              <input
                id="autoPrice"
                type="checkbox"
                checked={autoPrice}
                onChange={e => {
                  const checked = e.target.checked
                  setAutoPrice(checked)
                  if (checked && editing) {
                    const computed = suggestedSalePrice(editing)
                    if (typeof computed === 'number') {
                      setEditing(prev => (prev ? { ...prev, price: computed } : prev))
                    }
                  }
                }}
                className="mt-1 h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
              />
              <div className="flex-1">
                <label htmlFor="autoPrice" className="block cursor-pointer text-sm font-medium text-gray-900">
                  Calcul automatique du prix public
                </label>
                <p className="text-xs text-gray-500">
                  Prix public = coût fournisseur + marge + frais de service + assurance (transport ajouté au checkout).
                </p>
                {autoPrice && breakdown === undefined && (
                  <div className="mt-2 text-xs text-amber-600">
                    Renseignez un prix source ou un coût fournisseur pour activer le calcul.
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 text-sm text-gray-700 sm:grid-cols-3">
            <label className="space-y-1">
              <span>Prix public (FCFA)</span>
              <NumInput
                className={`${inputClass} font-semibold ${autoPrice ? 'bg-emerald-50' : ''}`}
                value={editing.price}
                onChange={v => {
                  setAutoPrice(false)
                  setEditing({ ...editing, price: v })
                }}
              />
              <p className="text-xs text-gray-500">{autoPrice ? 'Calculé — modifier le désactive' : 'Saisi manuellement'}</p>
            </label>
            <label className="space-y-1">
              <span>Prix corporate (FCFA)</span>
              <NumInput
                className={inputClass}
                value={editing.b2bPrice}
                onChange={v => setEditing({ ...editing, b2bPrice: v })}
              />
              {b2bSuggested !== undefined && editing.b2bPrice !== b2bSuggested && (
                <button
                  type="button"
                  className="text-xs font-medium text-emerald-700 hover:underline"
                  onClick={() => setEditing({ ...editing, b2bPrice: b2bSuggested })}
                >
                  Appliquer −{sourceRef.b2bDiscountPercent}% : {fcfa(b2bSuggested)}
                </button>
              )}
            </label>
            <label className="space-y-1">
              <span>Devise d&apos;affichage</span>
              <select
                className={inputClass}
                value={editing.currency || 'FCFA'}
                onChange={e => setEditing({ ...editing, currency: e.target.value })}
              >
                {['FCFA', 'EUR', 'USD', 'CNY'].map(code => <option key={code} value={code}>{code}</option>)}
              </select>
            </label>
          </div>

          {breakdown && (
            <div className="mt-4 rounded-lg border border-gray-200 bg-gray-50 p-3 sm:p-4">
              <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-800">
                <Calculator className="h-4 w-4 text-emerald-600" />
                Décomposition du prix public
              </h4>
              <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3 lg:grid-cols-5">
                <div className="rounded-lg bg-white p-2.5">
                  <span className="block text-gray-500">Coût produit</span>
                  <span className="font-bold text-gray-800">{fcfa(breakdown.base)}</span>
                </div>
                <div className="rounded-lg bg-white p-2.5">
                  <span className="block text-gray-500">Marge ({breakdown.marginRate}%)</span>
                  <span className="font-bold text-emerald-700">+{fcfa(breakdown.margin)}</span>
                </div>
                <div className="rounded-lg bg-white p-2.5">
                  <span className="block text-gray-500">Service ({breakdown.serviceFeeRate}%)</span>
                  <span className="font-bold text-orange-600">+{fcfa(breakdown.serviceFee)}</span>
                </div>
                <div className="rounded-lg bg-white p-2.5">
                  <span className="block text-gray-500">Assurance ({breakdown.insuranceRate}%)</span>
                  <span className="font-bold text-purple-600">+{fcfa(breakdown.insurance)}</span>
                </div>
                <div className="col-span-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 sm:col-span-1">
                  <span className="block font-medium text-emerald-700">Prix public calculé</span>
                  <span className="text-sm font-bold text-emerald-800">{fcfa(breakdown.total)}</span>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
                <span>Gain estimé (marge + service) : <strong>{fcfa(breakdown.margin + breakdown.serviceFee)}</strong></span>
                <span>Coefficient : <strong>×{(breakdown.total / breakdown.base).toFixed(2)}</strong></span>
                <span className="italic text-gray-500">+ transport selon le mode choisi au checkout</span>
              </div>
              {!autoPrice && Math.abs(priceGap) >= 1 && (
                <div className="mt-2 text-xs text-amber-700">
                  Prix public saisi {priceGap > 0 ? 'au-dessus' : 'en dessous'} du calcul de {fcfa(Math.abs(priceGap))}.
                </div>
              )}
            </div>
          )}

          {!editing.requiresQuote && !displayedPrice && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <svg className="h-5 w-5 flex-shrink-0 text-amber-500" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
              <div>
                <div className="font-medium">Prix requis</div>
                <div className="text-xs">Renseignez un prix source, un coût fournisseur ou un prix public, ou cochez « Sur devis » ci-dessous.</div>
              </div>
            </div>
          )}

          <div className="mt-4 rounded-lg border border-gray-200 bg-gray-50 p-3">
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={!!editing.requiresQuote}
                onChange={e => setEditing({ ...editing, requiresQuote: e.target.checked })}
                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-orange-600 focus:ring-orange-500"
              />
              <div>
                <span className="font-medium text-gray-900">Sur devis uniquement</span>
                <p className="mt-0.5 text-xs text-gray-500">
                  Réservé aux produits nécessitant une étude personnalisée (installations complexes, projets sur mesure).
                  La plupart des produits doivent avoir un prix affiché.
                </p>
              </div>
            </label>
          </div>
        </div>

        {/* Simulateur de pricing */}
        <PricingSimulator product={editing} />

        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-emerald-700">
            <Settings className="h-4 w-4" />
            Paramètres transport & disponibilité
          </div>
          <p className="mt-2 text-xs text-gray-500">Ajustez les tarifs personnalisés par mode transport pour ce produit.</p>
          <div className="mt-4 space-y-4">
            {Object.values(BASE_SHIPPING_RATES).map(method => {
              const override = shippingOverrides.find(o => o.methodId === method.id)
              return (
                <div key={method.id} className="rounded-lg border border-gray-200 bg-gray-50 p-4 shadow-inner">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="text-sm font-semibold text-gray-800">{method.label}</div>
                      <div className="text-xs text-gray-500">{method.description}</div>
                    </div>
                    <div className="text-[11px] uppercase text-gray-400">
                      Base: {method.billing === 'per_kg' ? `${method.rate.toLocaleString()} FCFA/kg` : `${method.rate.toLocaleString()} FCFA/m³`}
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-1 gap-3 text-sm text-gray-600 sm:grid-cols-3">
                    {method.billing === 'per_kg' && (
                      <label className="space-y-1">
                        <span>Tarif personnalisé (FCFA/kg)</span>
                        <NumInput
                          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                          value={override?.ratePerKg}
                          onChange={v => {
                            const value = v
                            setEditing(prev => {
                              if (!prev) return prev
                              const overrides = ensureOverrides(prev.shippingOverrides)
                              const index = overrides.findIndex(o => o.methodId === method.id)
                              if (index >= 0) overrides[index] = { ...overrides[index], ratePerKg: value }
                              else overrides.push({ methodId: method.id, ratePerKg: value })
                              return { ...prev, shippingOverrides: overrides }
                            })
                          }}
                        />
                      </label>
                    )}
                    {method.billing === 'per_cubic_meter' && (
                      <label className="space-y-1">
                        <span>Tarif personnalisé (FCFA/m³)</span>
                        <NumInput
                          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                          value={override?.ratePerM3}
                          onChange={v => {
                            const value = v
                            setEditing(prev => {
                              if (!prev) return prev
                              const overrides = ensureOverrides(prev.shippingOverrides)
                              const index = overrides.findIndex(o => o.methodId === method.id)
                              if (index >= 0) overrides[index] = { ...overrides[index], ratePerM3: value }
                              else overrides.push({ methodId: method.id, ratePerM3: value })
                              return { ...prev, shippingOverrides: overrides }
                            })
                          }}
                        />
                      </label>
                    )}
                    <label className="space-y-1">
                      <span>Supplément fixe (FCFA)</span>
                      <NumInput
                        className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                        value={override?.flatFee}
                        onChange={v => {
                          const value = v
                          setEditing(prev => {
                            if (!prev) return prev
                            const overrides = ensureOverrides(prev.shippingOverrides)
                            const index = overrides.findIndex(o => o.methodId === method.id)
                            if (index >= 0) overrides[index] = { ...overrides[index], flatFee: value }
                            else overrides.push({ methodId: method.id, flatFee: value })
                            return { ...prev, shippingOverrides: overrides }
                          })
                        }}
                      />
                    </label>
                    <div className="flex items-end justify-end">
                      <button
                        type="button"
                        className="text-xs font-medium text-emerald-600 hover:text-emerald-700"
                        onClick={() => setEditing(prev => {
                          if (!prev) return prev
                          return {
                            ...prev,
                            shippingOverrides: ensureOverrides(prev.shippingOverrides).filter(o => o.methodId !== method.id)
                          }
                        })}
                      >
                        Réinitialiser
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    )
  }

  const startManual1688 = (rawUrl: string) => {
    const url = String(rawUrl || '').trim()
    const offerId = (() => {
      const m = url.match(/offer\/(\d+)/i)
      return m?.[1] || undefined
    })()

    setAutoPrice(true)
    setActiveTab('info')
    setEditing({
      ...empty,
      name: offerId ? `Produit 1688 (offer ${offerId})` : 'Produit 1688 (manuel)',
      category: 'Catalogue import Chine',
      tagline: 'Import 1688 (manuel)',
      requiresQuote: false,
      stockStatus: 'preorder',
      currency: 'FCFA',
      price1688Currency: 'CNY',
      exchangeRate: sourceRef.rates.CNY || 100,
      sourcing: {
        platform: '1688',
        productUrl: url || undefined,
        notes: `Création manuelle suite blocage captcha 1688.${offerId ? ` offerId ${offerId}.` : ''} Ajouter nom + images manuellement.`
      }
    })
  }

  const renderImportTab = () => (
    <ImportTab
      onImported={handleImportedProduct}
      formatCurrency={formatCurrency}
      onStartManual1688={startManual1688}
    />
  )

  // Génère un ID unique pour les variantes
  const generateVariantId = () => `var_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`

  // Ajoute un groupe de variantes
  const addVariantGroup = () => {
    if (!editing) return
    const newGroup: ProductVariantGroup = {
      name: 'Nouveau groupe',
      variants: [{
        id: generateVariantId(),
        name: 'Variante 1',
        stock: 0,
        isDefault: true
      }]
    }
    setEditing({
      ...editing,
      variantGroups: [...(editing.variantGroups || []), newGroup]
    })
  }

  // Supprime un groupe de variantes
  const removeVariantGroup = (groupIndex: number) => {
    if (!editing) return
    const groups = [...(editing.variantGroups || [])]
    groups.splice(groupIndex, 1)
    setEditing({ ...editing, variantGroups: groups })
  }

  // Met à jour le nom d'un groupe
  const updateVariantGroupName = (groupIndex: number, name: string) => {
    if (!editing) return
    const groups = [...(editing.variantGroups || [])]
    groups[groupIndex] = { ...groups[groupIndex], name }
    setEditing({ ...editing, variantGroups: groups })
  }

  // Ajoute une variante à un groupe
  const addVariant = (groupIndex: number) => {
    if (!editing) return
    const groups = (editing.variantGroups || []).map((group, index) => index !== groupIndex ? group : {
      ...group, variants: [...group.variants, { id: generateVariantId(), name: `Variante ${group.variants.length + 1}`, stock: 0 }]
    })
    setEditing({ ...editing, variantGroups: groups })
  }

  // Supprime une variante
  const removeVariant = (groupIndex: number, variantIndex: number) => {
    if (!editing) return
    const groups = (editing.variantGroups || []).map((group, index) => index !== groupIndex ? group : {
      ...group, variants: group.variants.filter((_, optionIndex) => optionIndex !== variantIndex)
    })
    setEditing({ ...editing, variantGroups: groups })
  }

  // Met à jour une variante
  const updateVariant = (groupIndex: number, variantIndex: number, updates: Partial<ProductVariant>) => {
    if (!editing) return
    const groups = (editing.variantGroups || []).map((group, index) => index !== groupIndex ? group : {
      ...group, variants: group.variants.map((option, optionIndex) => optionIndex !== variantIndex ? option : { ...option, ...updates })
    })
    setEditing({ ...editing, variantGroups: groups })
  }

  const uploadVariantImage = async (groupIndex: number, variantIndex: number, file: File) => {
    try {
      const uploaded = await uploadFile(file, { endpoint: '/api/upload', fields: { type: 'variants' } })
      updateVariant(groupIndex, variantIndex, { image: uploaded.url })
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Erreur lors de l’upload')
    }
  }

  const renderVariantsTab = () => {
    if (!editing) return null
    const exchangeRate = editing.exchangeRate || 100
    return (
      <div className="space-y-6">
        <section aria-label="Variantes du produit" className="min-w-0 bg-white py-2">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-emerald-700">
              <Settings className="h-4 w-4" />
              Variantes du produit
            </div>
            <button
              type="button"
              onClick={addVariantGroup}
              className="inline-flex min-h-11 items-center gap-1 px-3 py-1.5 bg-emerald-700 text-white rounded-lg text-sm hover:bg-emerald-800"
            >
              <Plus className="h-4 w-4" /> Ajouter un groupe
            </button>
          </div>
          
          <p className="text-sm text-gray-600 mb-4">Un choix par groupe. Les montants sont des coûts fournisseur ; entre plusieurs options tarifées, le coût le plus élevé s'applique.</p>
          <p className="mb-4 text-sm font-medium text-gray-700">{editing.stockStatus === 'in_stock' ? `Stock global Dakar : ${editing.stockQuantity ?? 0} unité(s). Les stocks des groupes ne s'additionnent pas.` : editing.stockStatus === 'out_of_stock' ? 'Produit indisponible à la commande.' : 'Commande Chine : stock indicatif, approvisionnement à la demande.'}</p>

          {(!editing.variantGroups || editing.variantGroups.length === 0) ? (
            <div className="text-center py-8 bg-gray-50 rounded-lg border-2 border-dashed border-gray-200">
              <Settings className="h-8 w-8 text-gray-400 mx-auto mb-2" />
              <p className="text-gray-500">Aucune variante configurée</p>
              <p className="text-xs text-gray-400 mt-1">Cliquez sur "Ajouter un groupe" pour créer des variantes</p>
            </div>
          ) : (
            <div className="space-y-6">
              {editing.variantGroups.map((group, groupIndex) => (
                <div key={groupIndex} className="border border-gray-200 rounded-lg p-4 bg-gray-50">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <input
                      type="text"
                      aria-label={`Nom du groupe ${groupIndex + 1}`}
                      className="min-h-11 min-w-0 w-full font-semibold text-gray-800 bg-white border border-gray-300 rounded-lg px-2"
                      value={group.name}
                      onChange={e => updateVariantGroupName(groupIndex, e.target.value)}
                      placeholder="Nom du groupe (ex: Couleur)"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => addVariant(groupIndex)}
                        className="inline-flex min-h-11 items-center gap-1 text-xs px-2 py-1 bg-blue-100 text-blue-700 rounded hover:bg-blue-200"
                      >
                        <Plus className="h-4 w-4"/> Variante
                      </button>
                      <button
                        type="button"
                        onClick={() => removeVariantGroup(groupIndex)}
                        className="min-h-11 text-xs px-2 py-1 bg-red-100 text-red-700 rounded hover:bg-red-200"
                      >
                        Supprimer groupe
                      </button>
                    </div>
                  </div>
                  
                  <div className="space-y-3">
                    {group.variants.map((variant, variantIndex) => (
                      <div key={variant.id} className="grid grid-cols-[48px_minmax(0,1fr)] items-start gap-3 bg-white p-3 rounded-lg border border-gray-200">
                        {/* Image variante */}
                        <div className="w-12 h-12">
                          {variant.image ? (
                            <img src={variant.image} alt={variant.name} className="w-full h-full object-cover rounded-lg" />
                          ) : (
                            <div className="w-full h-full bg-gray-100 rounded-lg flex items-center justify-center text-gray-400">
                              <ImageIcon className="h-6 w-6" />
                            </div>
                          )}
                        </div>
                        
                        {/* Infos variante */}
                        <div className="min-w-0 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                          <div>
                            <label className="text-xs text-gray-500">Nom *</label>
                            <input
                              type="text"
                              aria-label={`Nom variante ${groupIndex + 1}-${variantIndex + 1}`}
                              className="w-full border border-gray-200 rounded px-2 py-1 text-sm"
                              value={variant.name}
                              onChange={e => updateVariant(groupIndex, variantIndex, { name: e.target.value })}
                              placeholder="Ex: Blanc US"
                            />
                          </div>
                          <div>
                            <label className="text-xs text-gray-500">SKU</label>
                            <input
                              type="text"
                              className="w-full border border-gray-200 rounded px-2 py-1 text-sm"
                              value={variant.sku || ''}
                              aria-label={`SKU ${variant.name}`}
                              onChange={e => updateVariant(groupIndex, variantIndex, { sku: e.target.value })}
                              placeholder="SKU-001"
                            />
                          </div>
                          <div>
                            <label className="text-xs text-gray-600">Coût fournisseur (CNY)</label>
                            <NumInput
                              className="w-full border border-gray-200 rounded px-2 py-1 text-sm"
                              value={variant.price1688}
                              aria-label={`Coût CNY ${variant.name}`}
                              min="0"
                              onChange={v => {
                                const price1688 = v
                                const priceFCFA = typeof price1688 === 'number' ? Math.round(price1688 * exchangeRate) : undefined
                                updateVariant(groupIndex, variantIndex, { price1688, priceFCFA })
                              }}
                              placeholder="Global"
                            />
                            <span className="text-[10px] text-gray-400">Vide = choix sans impact sur le prix</span>
                          </div>
                          <div>
                            <label className="text-xs text-gray-600">Coût fournisseur (FCFA)</label>
                            <NumInput
                              className="w-full border border-gray-200 rounded px-2 py-1 text-sm bg-gray-50"
                              value={variant.priceFCFA ?? (variant.price1688 ? Math.round(variant.price1688 * exchangeRate) : undefined)}
                              aria-label={`Coût FCFA ${variant.name}`}
                              min="0"
                              onChange={v => {
                                const priceFCFA = v
                                updateVariant(groupIndex, variantIndex, { priceFCFA })
                              }}
                              placeholder="Auto"
                            />
                          </div>
                          <div>
                            <label className="text-xs text-gray-500">Stock</label>
                            <NumInput
                              className="w-full border border-gray-200 rounded px-2 py-1 text-sm"
                              value={variant.stock}
                              aria-label={`Stock ${variant.name}`}
                              min="0"
                              step="1"
                              integer
                              emptyValue={0}
                              onChange={v => updateVariant(groupIndex, variantIndex, { stock: v ?? 0 })}
                              placeholder="0"
                            />
                          </div>
                          <div>
                            <label className="text-xs text-gray-500">Image variante</label>
                            <FileDropZone accept="image/*" maxSizeMb={10} onFiles={files => uploadVariantImage(groupIndex, variantIndex, files[0])} overlayLabel="Déposez l’image">
                            <div className="flex flex-wrap gap-2">
                              <input
                                type="text"
                                className="min-w-0 w-full border border-gray-200 rounded px-2 py-1 text-sm"
                                aria-label={`Image ${variant.name}`}
                                value={variant.image || ''}
                                onChange={e => updateVariant(groupIndex, variantIndex, { image: e.target.value })}
                                placeholder="URL, ou glissez une image"
                              />
                              <label className="flex items-center gap-1 text-xs px-2 py-1 bg-emerald-100 text-emerald-700 rounded hover:bg-emerald-200 cursor-pointer font-medium transition-colors">
                                <Upload className="h-3 w-3" />
                                <span>Uploader</span>
                                <input
                                  type="file"
                                  className="hidden"
                                  accept="image/*"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0]
                                    if (file) uploadVariantImage(groupIndex, variantIndex, file)
                                    e.target.value = ''
                                  }}
                                />
                              </label>
                              {variant.image && (
                                <img src={variant.image} alt="preview" className="w-8 h-8 rounded border border-gray-200 object-cover" />
                              )}
                            </div>
                            </FileDropZone>
                          </div>
                        </div>
                        
                        {/* Actions */}
                        <div className="col-start-2 flex flex-wrap items-center justify-between gap-2">
                          <label className="flex items-center gap-1 text-xs">
                            <input
                              type="radio"
                              name={`default-${groupIndex}`}
                              checked={variant.isDefault}
                              onChange={() => {
                                // Désélectionner toutes les autres variantes du groupe
                                const groups = (editing.variantGroups || []).map((entry, index) => index !== groupIndex ? entry : {
                                  ...entry, variants: entry.variants.map((option, optionIndex) => ({ ...option, isDefault: optionIndex === variantIndex }))
                                })
                                setEditing({ ...editing, variantGroups: groups })
                              }}
                            />
                            Défaut
                          </label>
                          <button
                            type="button"
                            onClick={() => removeVariant(groupIndex, variantIndex)}
                            className="grid h-11 w-11 place-items-center text-red-700 hover:bg-red-50 rounded"
                            aria-label={`Supprimer ${variant.name}`}
                            title="Supprimer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Résumé des variantes */}
        {editing.variantGroups && editing.variantGroups.length > 0 && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
            <div className="text-sm font-semibold text-blue-800 mb-2">Résumé des variantes</div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
              <div>
                <span className="text-blue-600">Groupes :</span>{' '}
                <strong>{editing.variantGroups.length}</strong>
              </div>
              <div>
                <span className="text-blue-600">Total variantes :</span>{' '}
                <strong>{editing.variantGroups.reduce((sum, g) => sum + g.variants.length, 0)}</strong>
              </div>
              <div>
                <span className="text-blue-600">Stock global :</span>{' '}
                <strong>{editing.stockStatus === 'in_stock' ? editing.stockQuantity ?? 0 : 'Sur commande / indisponible'}</strong>
              </div>
              <div>
                <span className="text-blue-600">Prix spécifiques :</span>{' '}
                <strong>
                  {(() => {
                    const withPrice = editing.variantGroups.flatMap(g => g.variants.filter(v => v.price1688 || v.priceFCFA))
                    return withPrice.length > 0 ? `${withPrice.length} variante(s)` : 'Aucun (prix global)'
                  })()}
                </strong>
              </div>
            </div>
          </div>
        )}
      </div>
    )
  }

  // Fonctions pour gérer les paliers de prix
  const addPriceTier = () => {
    if (!editing) return
    const tiers = [...(editing.priceTiers || [])]
    const lastTier = tiers[tiers.length - 1]
    tiers.push({
      minQty: lastTier ? lastTier.minQty + 50 : 10,
      maxQty: undefined,
      price: editing.price || 0,
      discount: 0
    })
    setEditing({ ...editing, priceTiers: tiers })
  }

  const updatePriceTier = (index: number, updates: Partial<{ minQty: number; maxQty?: number; price: number; discount?: number }>) => {
    if (!editing) return
    const tiers = [...(editing.priceTiers || [])]
    tiers[index] = { ...tiers[index], ...updates }
    
    // Calculer automatiquement le % de réduction si prix modifié
    if (updates.price !== undefined && editing.price) {
      tiers[index].discount = Math.round(((editing.price - updates.price) / editing.price) * 100)
    }
    
    setEditing({ ...editing, priceTiers: tiers })
  }

  const removePriceTier = (index: number) => {
    if (!editing) return
    const tiers = [...(editing.priceTiers || [])]
    tiers.splice(index, 1)
    setEditing({ ...editing, priceTiers: tiers })
  }

  const renderGroupBuyTab = () => {
    if (!editing) return null
    
    return (
      <div className="space-y-6">
        {/* Activation achat groupé */}
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-purple-700 mb-4">
            <Users className="h-4 w-4" />
            Configuration Achat Groupé
          </div>
          
          <div className="flex items-center justify-between p-4 bg-gradient-to-r from-purple-50 to-blue-50 rounded-lg border border-purple-200 mb-4">
            <div>
              <p className="font-semibold text-gray-900">Activer l&apos;achat groupé</p>
              <p className="text-sm text-gray-600">Permet aux clients de créer/rejoindre des achats groupés pour ce produit</p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={!!editing.groupBuyEnabled}
                onChange={e => {
                  const enabled = e.target.checked
                  if (enabled && (!editing.priceTiers || editing.priceTiers.length === 0)) {
                    // Générer automatiquement les paliers de prix
                    const basePrice = editing.price || editing.baseCost || 50000
                    const autoTiers = defaultGroupTiers(basePrice, editing)
                    setEditing({ 
                      ...editing, 
                      groupBuyEnabled: true,
                      groupBuyMinQty: editing.groupBuyMinQty || 10,
                      groupBuyTargetQty: editing.groupBuyTargetQty || 50,
                      priceTiers: autoTiers
                    })
                  } else {
                    setEditing({ ...editing, groupBuyEnabled: enabled })
                  }
                }}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-purple-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-purple-600"></div>
            </label>
          </div>
          
          {editing.groupBuyEnabled && (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-gray-500">Quantité minimum pour lancer</label>
                <NumInput
                  min="1"
                  integer
                  placeholder="10"
                  value={editing.groupBuyMinQty}
                  onChange={v => setEditing({ ...editing, groupBuyMinQty: v })}
                  className="mt-1 block w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                />
                <p className="text-xs text-gray-400 mt-1">Min. pour valider la commande groupée</p>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-500">Quantité cible idéale</label>
                <NumInput
                  min="1"
                  integer
                  placeholder="50"
                  value={editing.groupBuyTargetQty}
                  onChange={v => setEditing({ ...editing, groupBuyTargetQty: v })}
                  className="mt-1 block w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                />
                <p className="text-xs text-gray-400 mt-1">Objectif affiché aux participants</p>
              </div>
            </div>
          )}
        </div>

        {/* Lot minimum (MOQ) — s'applique à la commande standard */}
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-amber-700 mb-4">
            <Package className="h-4 w-4" />
            Lot minimum (MOQ)
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-medium text-gray-500">Quantité minimum par commande</label>
              <NumInput
                min="1"
                integer
                placeholder="1"
                value={editing.minOrderQty}
                onChange={v => setEditing({ ...editing, minOrderQty: v === undefined ? undefined : Math.max(1, v) })}
                className="mt-1 block w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-amber-500 focus:border-transparent"
              />
              <p className="text-xs text-gray-400 mt-1">
                1 = pas de lot. Au-delà, le panier et le checkout exigent cette quantité minimum.
              </p>
            </div>
          </div>
        </div>

        {/* Paliers de prix */}
        {editing.groupBuyEnabled && (
          <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-emerald-700">
                <TrendingDown className="h-4 w-4" />
                Paliers de Prix Dégressifs
              </div>
              <button
                type="button"
                onClick={addPriceTier}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-sm hover:bg-emerald-700"
              >
                <Plus className="h-4 w-4" /> Ajouter un palier
              </button>
            </div>
            
            <p className="text-xs text-gray-500 mb-4">
              Définissez des prix dégressifs selon la quantité commandée. Plus la quantité est grande, plus le prix unitaire baisse.
            </p>
            
            {/* Prix de référence */}
            <div className="mb-4 p-3 bg-gray-50 rounded-lg">
              <p className="text-xs text-gray-500">Prix de base (unité)</p>
              <p className="text-xl font-bold text-gray-900">{formatCurrency(editing.price, editing.currency)}</p>
              <p className="mt-1 text-xs text-gray-500">
                Marge {editing.marginRate || 0}% + frais {editing.serviceFeeRate ?? 10}% · remise de lot max. conseillée <b>{maxGroupDiscount(editing)}%</b>
              </p>
            </div>
            {(editing.priceTiers || []).some(t => (t.discount || 0) > maxGroupDiscount(editing)) && (
              <div className="mb-4 flex flex-col gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between">
                <span>
                  Certains paliers cèdent plus de la moitié du bénéfice (marge + frais) : le lot risque d'être vendu à perte.
                </span>
                <button
                  type="button"
                  onClick={() => setEditing({ ...editing, priceTiers: defaultGroupTiers(editing.price || 0, editing) })}
                  className="min-h-9 shrink-0 rounded-md bg-amber-600 px-3 font-semibold text-white hover:bg-amber-700"
                >
                  Recalculer des paliers sûrs
                </button>
              </div>
            )}
            
            {(!editing.priceTiers || editing.priceTiers.length === 0) ? (
              <div className="text-center py-8 bg-gray-50 rounded-lg border-2 border-dashed border-gray-200">
                <TrendingDown className="h-8 w-8 text-gray-400 mx-auto mb-2" />
                <p className="text-gray-500">Aucun palier de prix configuré</p>
                <p className="text-xs text-gray-400 mt-1">Ajoutez des paliers pour offrir des prix dégressifs</p>
              </div>
            ) : (
              <div className="space-y-3">
                {editing.priceTiers.map((tier, index) => (
                  <div key={index} className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg border border-gray-200">
                    <div className="flex-1 grid grid-cols-4 gap-3">
                      <div>
                        <label className="text-xs text-gray-500">À partir de (qté)</label>
                        <NumInput
                          min="1"
                          integer
                          emptyValue={0}
                          placeholder="1"
                          value={tier.minQty}
                          onChange={v => updatePriceTier(index, { minQty: v ?? 0 })}
                          className="mt-1 block w-full border border-gray-300 rounded px-2 py-1 text-sm"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-gray-500">Jusqu&apos;à (qté)</label>
                        <NumInput
                          min={tier.minQty}
                          integer
                          emptyValue={0}
                          value={tier.maxQty}
                          placeholder="∞"
                          onChange={v => updatePriceTier(index, { maxQty: v })}
                          className="mt-1 block w-full border border-gray-300 rounded px-2 py-1 text-sm"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-gray-500">Prix unitaire (FCFA)</label>
                        <NumInput
                          min="0"
                          integer
                          emptyValue={0}
                          value={tier.price}
                          onChange={v => updatePriceTier(index, { price: v ?? 0 })}
                          className="mt-1 block w-full border border-gray-300 rounded px-2 py-1 text-sm"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-gray-500">Réduction</label>
                        <div className="mt-1 px-2 py-1 bg-emerald-100 text-emerald-700 rounded text-sm font-semibold text-center">
                          -{tier.discount || 0}%
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removePriceTier(index)}
                      className="p-2 text-red-500 hover:bg-red-50 rounded"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            
            {/* Aperçu */}
            {editing.priceTiers && editing.priceTiers.length > 0 && (
              <div className="mt-4 p-4 bg-gradient-to-r from-purple-50 to-blue-50 rounded-lg border border-purple-200">
                <p className="text-sm font-semibold text-purple-800 mb-2">Aperçu pour les clients</p>
                <div className="flex flex-wrap gap-2">
                  {editing.priceTiers.map((tier, i) => (
                    <span key={i} className="px-3 py-1 bg-white rounded-full text-sm border border-purple-200">
                      <strong>{tier.minQty}+</strong> = {formatCurrency(tier.price)} 
                      {tier.discount ? <span className="text-emerald-600 ml-1">(-{tier.discount}%)</span> : null}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    )
  }

  const renderTabContent = () => {
    switch (activeTab) {
      case 'info':
        return renderInfoTab()
      case 'details':
        return renderDetailsTab()
      case 'media':
        return renderMediaTab()
      case 'variants':
        return renderVariantsTab()
      case 'pricing':
        return renderPricingTab()
      case 'groupbuy':
        return renderGroupBuyTab()
      case 'import':
        return renderImportTab()
      default:
        return null
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Gestion des Produits</h1>
          <p className="text-sm text-gray-500">Pilotez votre sourcing Chine & vos tarifs transport depuis une seule interface.</p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <input
              type="text"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  createCategory()
                }
              }}
              placeholder="Nouvelle catégorie"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm sm:w-56"
            />
            <button
              onClick={createCategory}
              disabled={creatingCategory || !newCategoryName.trim()}
              className="inline-flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 hover:bg-emerald-100 disabled:opacity-60"
            >
              {creatingCategory ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Ajouter catégorie
            </button>
          </div>
          <button
            onClick={resetCategories}
            disabled={seedingCategories}
            className="inline-flex items-center gap-2 border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-60 text-gray-700 px-4 py-2 rounded-lg shadow-sm"
            title="Aperçu puis application de l'arborescence familles / sous-catégories et reclassement des produits"
          >
            {seedingCategories ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Réorganiser les catégories
          </button>
          <button onClick={() => { setAutoPrice(true); setActiveTab('info'); setEditing({ ...empty, exchangeRate: sourceRef.rates.CNY || empty.exchangeRate }) }} className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg shadow-sm">
            <Plus className="h-4 w-4" /> Nouveau produit
          </button>
        </div>
      </div>

      {/* Alerte brouillon disponible */}
      {hasDraft && !editing && (
        <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-amber-100 rounded-full flex items-center justify-center">
              <Package className="h-5 w-5 text-amber-600" />
            </div>
            <div>
              <h3 className="font-semibold text-amber-800">Brouillon disponible</h3>
              <p className="text-sm text-amber-600">Un produit non sauvegardé a été récupéré. Souhaitez-vous le restaurer ?</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={dismissDraft}
              className="px-4 py-2 text-sm text-amber-700 hover:bg-amber-100 rounded-lg"
            >
              Ignorer
            </button>
            <button
              onClick={restoreDraft}
              className="px-4 py-2 text-sm bg-amber-600 text-white rounded-lg hover:bg-amber-700"
            >
              Restaurer
            </button>
          </div>
        </div>
      )}

      {/* Statistiques rapides */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <div className="bg-white rounded-xl border p-4">
          <div className="text-2xl font-bold text-gray-900">{totalCount || items.length}</div>
          <div className="text-xs text-gray-500">Produits (chargés: {items.length})</div>
        </div>
        <div className="bg-white rounded-xl border p-4">
          <div className="text-2xl font-bold text-emerald-600">
            {items.filter(p => p.price || p.baseCost || p.price1688).length}
          </div>
          <div className="text-xs text-gray-500">Avec prix</div>
        </div>
        <div className="bg-white rounded-xl border p-4">
          <div className="text-2xl font-bold text-orange-600">
            {items.filter(p => p.requiresQuote).length}
          </div>
          <div className="text-xs text-gray-500">Sur devis</div>
        </div>
        <div className="bg-white rounded-xl border p-4">
          <div className="text-2xl font-bold text-red-600">
            {items.filter(p => !p.requiresQuote && !p.price && !p.b2bPrice && !p.baseCost && !p.price1688).length}
          </div>
          <div className="text-xs text-gray-500">Prix manquants</div>
        </div>
      </div>

      <div className="flex items-center gap-2 mb-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Rechercher par nom" className="w-full border rounded-lg pl-9 pr-3 py-2 text-sm" />
        </div>
        <CategorySelect
          value={category}
          options={categoryOptions}
          onChange={(val) => {
            setCategory(val)
            setTimeout(() => refresh(), 0)
          }}
          placeholder="Catégorie"
          showSubCategories={true}
          showCounts={true}
          allowEmpty={true}
          emptyLabel="Toutes les catégories"
          size="sm"
          className="w-48"
        />

        <div className="flex flex-wrap items-center gap-2">
          {([
            { id: '', label: 'Tous' },
            { id: 'new', label: 'Neuf' },
            { id: 'used', label: 'Occasion' },
            { id: 'refurbished', label: 'Refurb' }
          ] as const).map((chip) => {
            const active = conditionFilter === chip.id
            return (
              <button
                key={chip.id || 'all'}
                type="button"
                onClick={() => {
                  setConditionFilter(chip.id)
                  // refresh immediately with the new filter
                  setTimeout(() => refresh(), 0)
                }}
                className={
                  'h-9 rounded-full px-3 text-sm font-medium border transition ' +
                  (active
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50')
                }
                aria-pressed={active}
              >
                {chip.label}
              </button>
            )
          })}
        </div>

        <button onClick={refresh} className="px-4 py-2 border rounded-lg text-sm hover:bg-gray-50 transition">Filtrer</button>

        <select
          value={pageSize}
          onChange={(e) => {
            const next = Number(e.target.value) || 50
            setPageSize(next)
            // refresh with the new page size
            setTimeout(() => refresh(), 0)
          }}
          className="h-9 rounded-lg border px-2 text-sm"
          title="Nombre de produits chargés par page"
        >
          <option value={20}>20</option>
          <option value={50}>50</option>
          <option value={100}>100</option>
        </select>

        <div className="h-9 w-px bg-gray-200" />

        <div className="flex items-center gap-2">
          <div className="text-xs text-gray-600">
            {selectedCount > 0 ? `${selectedCount} sélectionné(s)` : `Affichés ${items.length}${totalCount ? ` / ${totalCount}` : ''}`}
          </div>
          <select
            value={bulkAction}
            onChange={(e) => setBulkAction(e.target.value as typeof bulkAction)}
            className="h-9 rounded-lg border px-2 text-sm"
          >
            <option value="none">Actions…</option>
            <option value="publish">Publier</option>
            <option value="unpublish">Dépublier</option>
            <option value="feature">Mettre en avant</option>
            <option value="unfeature">Retirer mise en avant</option>
            <option value="set-category">Changer catégorie</option>
            <optgroup label="Canaux">
              <option value="set-channel-marketplace">+ Canal Marketplace</option>
              <option value="set-channel-corporate">+ Canal Corporate</option>
              <option value="set-channel-xeuy-bi">+ Canal Xeuy Bi</option>
              <option value="unset-channel-marketplace">- Canal Marketplace</option>
              <option value="unset-channel-corporate">- Canal Corporate</option>
              <option value="unset-channel-xeuy-bi">- Canal Xeuy Bi</option>
            </optgroup>
            <optgroup label="Corporate">
              <option value="set-corporate-visible">Visible corporate</option>
              <option value="set-corporate-hidden">Masquer corporate</option>
            </optgroup>
            <optgroup label="⚠ Danger">
              <option value="delete">Supprimer définitivement</option>
            </optgroup>
          </select>
          {bulkAction === 'set-category' && (
            <CategorySelect
              value={bulkCategory}
              options={categoryOptions}
              onChange={(val) => setBulkCategory(val)}
              placeholder="Nouvelle catégorie"
              showSubCategories={true}
              showCounts={true}
              allowEmpty={false}
              size="sm"
              className="w-52"
            />
          )}
          <button
            onClick={applyBulkAction}
            disabled={bulkLoading || selectedCount === 0 || bulkAction === 'none'}
            className="h-9 rounded-lg bg-gray-900 px-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            {bulkLoading ? '…' : 'Appliquer'}
          </button>
        </div>
      </div>

      {listError && (
        <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <span>{listError === 'more' ? 'Impossible de charger les produits suivants.' : 'Le catalogue est temporairement indisponible.'} {items.length > 0 && 'Les produits affichés peuvent ne plus être à jour.'}</span>
          <button type="button" className="min-h-11 px-3 font-semibold underline" onClick={() => listError === 'more' ? loadMore() : refresh()}>Réessayer le chargement</button>
        </div>
      )}
      <div className="overflow-x-auto bg-white rounded-xl border">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50">
            <tr>
              <th className="text-left p-3 w-10">
                <input
                  type="checkbox"
                  aria-label="Tout sélectionner"
                  checked={items.length > 0 && selectedCount === items.filter((p) => !!p?._id).length}
                  onChange={(e) => selectAllOnPage(e.target.checked)}
                />
              </th>
              <th className="text-left p-3">Produit</th>
              <th className="text-left p-3">Catégorie</th>
              <th className="text-left p-3">Tarif</th>
              <th className="text-left p-3">Disponibilité</th>
              <th className="text-right p-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} className="p-6 text-center text-gray-500"><Loader2 className="h-4 w-4 inline animate-spin" /> Chargement...</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={6} className="p-6 text-center text-gray-500">{listError ? 'Chargement indisponible' : 'Aucun produit'}</td></tr>
            ) : (
              items.map(product => (
                <tr key={product._id} className="border-t">
                  <td className="p-3 align-top">
                    {product._id && (
                      <input
                        type="checkbox"
                        aria-label={`Sélectionner ${product.name}`}
                        checked={selectedIds.has(String(product._id))}
                        onChange={(e) => toggleSelected(String(product._id), e.target.checked)}
                      />
                    )}
                  </td>
                  <td className="p-3">
                    <div className="flex items-start gap-2">
                      {product.image && (
                        <div className="w-10 h-10 rounded bg-gray-100 flex-shrink-0 overflow-hidden">
                          <img src={product.image} alt="" className="w-full h-full object-cover" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold text-gray-900 line-clamp-1">{product.name}</div>
                        {product.tagline && <div className="text-xs text-gray-500 mt-0.5 line-clamp-1">{product.tagline}</div>}
                        <div className="flex items-center gap-1 mt-1">
                          {product.isPublished !== false ? (
                            <span className="text-[10px] text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded">Publié</span>
                          ) : (
                            <span className="text-[10px] text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">Brouillon</span>
                          )}
                          {product.isFeatured && (
                            <span className="text-[10px] text-purple-600 bg-purple-50 px-1.5 py-0.5 rounded">⭐ Mis en avant</span>
                          )}
                          {(product.channels || []).includes('corporate') || product.corporateVisible ? (
                            <span className="text-[10px] text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded">Corporate</span>
                          ) : null}
                          {(product.channels || []).includes('marketplace') ? (
                            <span className="text-[10px] text-pink-600 bg-pink-50 px-1.5 py-0.5 rounded">Market</span>
                          ) : null}
                          {(product.channels || []).includes('xeuy-bi') ? (
                            <span className="text-[10px] text-orange-600 bg-orange-50 px-1.5 py-0.5 rounded">Xeuy Bi</span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="p-3 text-gray-600">
                    <div className="text-sm">{product.category || '-'}</div>
                    <div className="text-xs text-gray-400 mt-1">{product.requiresQuote ? 'Sur devis' : 'Tarif direct'}</div>
                  </td>
                  <td className="p-3 text-gray-900">
                    {product.requiresQuote ? (
                      <div className="inline-flex items-center gap-1 px-2 py-1 rounded bg-orange-100 text-orange-700 text-xs font-medium">
                        Sur devis
                      </div>
                    ) : !product.price && !product.b2bPrice && !product.baseCost && !product.price1688 ? (
                      <div className="inline-flex items-center gap-1 px-2 py-1 rounded bg-red-100 text-red-700 text-xs font-medium">
                        ⚠️ Prix manquant
                      </div>
                    ) : (
                      <div className="text-sm font-semibold text-emerald-600">{computedDisplayPrice(product)}</div>
                    )}
                    {typeof product.baseCost === 'number' && (
                      <div className="text-xs text-gray-500">Coût: {formatCurrency(product.baseCost, product.currency)}</div>
                    )}
                    {typeof product.b2bPrice === 'number' && (
                      <div className="text-xs text-green-700">Corporate: {formatCurrency(product.b2bPrice, product.currency)}</div>
                    )}
                    {typeof product.price1688 === 'number' && (
                      <div className="text-xs text-blue-600">Source: ¥{product.price1688}</div>
                    )}
                    {typeof product.marginRate === 'number' && (
                      <div className="text-xs text-gray-400">Marge: {product.marginRate}%</div>
                    )}
                  </td>
                  <td className="p-3">
                    <div className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${product.stockStatus === 'in_stock' ? 'bg-emerald-100 text-emerald-700' : product.stockStatus === 'out_of_stock' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'}`}>
                      <Package className="h-3.5 w-3.5" /> {product.stockStatus === 'in_stock' ? 'Stock Dakar' : product.stockStatus === 'out_of_stock' ? 'Rupture' : 'Commande Chine'}
                    </div>
                    {typeof product.leadTimeDays === 'number' && (
                      <div className="text-xs text-gray-500 mt-1">{product.leadTimeDays} jours estimés</div>
                    )}
                    {product.weightKg && <div className="text-xs text-gray-400 mt-1">{product.weightKg} kg</div>}
                  </td>
                  <td className="p-3 text-right">
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border"
                        onClick={() => openEditor(product)}
                      >
                        <Pencil className="h-4 w-4" /> Éditer
                      </button>
                      <button
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border text-blue-700 disabled:opacity-50"
                        disabled={!!duplicatingId}
                        onClick={() => onDuplicate(product)}
                        title="Créer une copie non publiée de ce produit"
                      >
                        {duplicatingId === product._id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />} Dupliquer
                      </button>
                      <button className="inline-flex items-center gap-1 px-2 py-1 rounded border text-red-600" onClick={() => onDelete(product._id)}><Trash2 className="h-4 w-4" /> Supprimer</button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {!loading && (totalCount === 0 || items.length < totalCount) && (
        <div className="mt-4 flex items-center justify-center">
          <button
            onClick={loadMore}
            disabled={loadingMore}
            className="inline-flex items-center gap-2 rounded-lg border bg-white px-4 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-50 disabled:opacity-50"
          >
            {loadingMore ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Chargement…
              </>
            ) : (
              `Charger plus`
            )}
          </button>
        </div>
      )}

      {editing && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px]"
          onClick={closeEditor}
        >
          <div
            ref={editorRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-editor-title"
            tabIndex={-1}
            className="adm-drawer-panel ml-auto h-full w-full overflow-y-auto bg-white text-gray-900 shadow-2xl sm:w-[min(58vw,62rem)] sm:rounded-l-2xl"
            onClick={e => e.stopPropagation()}
            onKeyDown={event => {
              if (event.key === 'Escape') { event.stopPropagation(); closeEditor() }
              if (event.key !== 'Tab') return
              const controls = Array.from(editorRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]') || []).filter(element => element.getClientRects().length > 0)
              const first = controls[0]
              const last = controls[controls.length - 1]
              if (event.shiftKey && (document.activeElement === first || document.activeElement === editorRef.current)) { event.preventDefault(); last?.focus() }
              else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
            }}
          >
            <div className="flex items-start justify-between gap-3 border-b border-gray-200 px-4 py-4 sm:px-6">
              <div>
                <h3 id="product-editor-title" className="text-lg font-semibold text-gray-900">
                  {editing._id ? 'Modifier le produit' : 'Créer un produit'}
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm text-gray-600">{editing.isPublished ? 'Publication activée' : 'Brouillon'} · {editing.stockStatus === 'in_stock' ? 'Stock Dakar' : editing.stockStatus === 'out_of_stock' ? 'Indisponible' : 'Commande Chine'}</p>
                  {/* Indicateur de sauvegarde automatique */}
                  {!editing._id && lastSaved && (
                    <span className="text-xs text-green-600 flex items-center gap-1">
                      <svg className="h-3 w-3" fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                      </svg>
                      Brouillon sauvegardé ({lastSaved.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })})
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={closeEditor}
                aria-label="Fermer l’éditeur produit"
                disabled={saving}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex min-w-0 flex-col gap-4 p-4 lg:flex-row lg:gap-6 lg:p-6">
              <nav aria-label="Sections du produit" className="flex gap-2 overflow-x-auto pb-2 lg:w-52 lg:shrink-0 lg:flex-col lg:overflow-visible">
                {tabs.map(tab => {
                  const Icon = tab.icon
                  const isActive = activeTab === tab.id
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      aria-pressed={isActive}
                      className={`inline-flex min-h-11 shrink-0 items-start gap-2 rounded-lg border px-3 py-2 text-left transition lg:w-full ${
                        isActive
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-700 shadow-sm'
                          : 'border-gray-200 hover:border-emerald-200 hover:bg-emerald-50/60'
                      }`}
                    >
                      <Icon className={`mt-0.5 h-4 w-4 ${isActive ? 'text-emerald-600' : 'text-gray-400'}`} />
                      <div>
                        <div className="whitespace-nowrap text-sm font-semibold lg:whitespace-normal">{tab.label}</div>
                        <div className="hidden text-xs text-gray-600 lg:block">{tab.description}</div>
                      </div>
                    </button>
                  )
                })}
              </nav>
              <div className="min-w-0 flex-1 space-y-6">
                {renderTabContent()}
                {/* Message d'erreur de sauvegarde */}
                {saveError && (
                  <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-start gap-2">
                    <svg className="h-5 w-5 flex-shrink-0 text-red-500" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                    </svg>
                    <div>
                      <div className="font-medium">Erreur de sauvegarde</div>
                      <div>{saveError}</div>
                    </div>
                  </div>
                )}
                
                <div className="flex flex-col gap-3 border-t border-gray-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
                      onClick={() => {
                        const idx = tabs.findIndex((t) => t.id === activeTab)
                        if (idx > 0) setActiveTab(tabs[idx - 1].id)
                      }}
                      disabled={saving || tabs.findIndex((t) => t.id === activeTab) === 0}
                    >
                      ← Précédent
                    </button>
                    <button
                      type="button"
                      className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
                      onClick={() => {
                        const idx = tabs.findIndex((t) => t.id === activeTab)
                        if (idx < tabs.length - 1) setActiveTab(tabs[idx + 1].id)
                      }}
                      disabled={saving || tabs.findIndex((t) => t.id === activeTab) === tabs.length - 1}
                    >
                      Suivant →
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
                      onClick={closeEditor}
                      disabled={saving}
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                      onClick={onSave}
                      disabled={saving}
                    >
                      {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                      {saving ? 'Enregistrement...' : 'Enregistrer'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

type ImportPreview = {
  productId?: string
  name: string
  productUrl: string
  image?: string
  gallery: string[]
  baseCost?: number
  price?: number
  currency: string
  weightKg?: number
  features: string[]
  category: string
  tagline: string
  availabilityNote: string
  shopName?: string
  orders?: number
  totalRated?: number
}

type Import1688Preview = {
  offerId?: string
  name: string
  productUrl: string
  image?: string
  gallery: string[]
  price1688?: number
  price1688Currency?: string
  exchangeRate?: number
  currency: string
  category: string
  tagline: string
  availabilityNote: string
  features: string[]
  weightKg?: number
  lengthCm?: number
  widthCm?: number
  heightCm?: number
}

type ImportTabProps = {
  onImported: (product: Product) => Promise<void> | void
  formatCurrency: (amount?: number, currency?: string) => string
  onStartManual1688: (url: string) => void
}

function ImportTab({ onImported, formatCurrency, onStartManual1688 }: ImportTabProps) {
  const [keyword, setKeyword] = useState('')
  const [limit, setLimit] = useState(6)
  const [results, setResults] = useState<ImportPreview[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [importingId, setImportingId] = useState<string | null>(null)

  const [url1688, setUrl1688] = useState('')
  const [preview1688, setPreview1688] = useState<Import1688Preview | null>(null)
  const [loading1688, setLoading1688] = useState(false)
  const [importing1688, setImporting1688] = useState(false)
  const [captcha1688, setCaptcha1688] = useState(false)

  const handleSearch = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!keyword.trim()) {
      setError('Saisissez un mot-clé pour lancer la recherche.')
      return
    }
    setLoading(true)
    setError(null)
    setFeedback(null)
    try {
      const params = new URLSearchParams({ keyword: keyword.trim(), limit: String(limit || 1) })
      const res = await fetch(`/api/products/import?${params.toString()}`)
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data?.error || 'Recherche impossible')
      }
      const data = await res.json()
      setResults(Array.isArray(data.items) ? data.items : [])
    } catch (err: any) {
      setError(err?.message || 'Erreur lors de la recherche AliExpress.')
      setResults([])
    } finally {
      setLoading(false)
    }
  }

  const handleImport = async (item: ImportPreview) => {
    setImportingId(item.productId || item.productUrl)
    setError(null)
    setFeedback(null)
    try {
      const res = await fetch('/api/products/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item })
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data?.error || 'Import impossible')
      }
      const data = await res.json()
      const product = data?.product
      if (product) {
        setFeedback(data?.action === 'updated' ? 'Produit mis à jour depuis AliExpress.' : 'Produit importé avec succès.')
        await onImported(product)
      } else {
        setFeedback('Import terminé. Vérifiez la liste des produits.')
      }
    } catch (err: any) {
      setError(err?.message || 'Impossible d’importer ce produit pour le moment.')
    } finally {
      setImportingId(null)
    }
  }

  const hasResults = results.length > 0

  const handlePreview1688 = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!url1688.trim()) {
      setError('Collez un lien 1688 pour prévisualiser le produit.')
      return
    }
    setLoading1688(true)
    setError(null)
    setFeedback(null)
    setPreview1688(null)
    setCaptcha1688(false)
    try {
      const params = new URLSearchParams({ url: url1688.trim() })
      const res = await fetch(`/api/products/import?${params.toString()}`)
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.success) {
        if (String(data?.code || '').toUpperCase() === 'CAPTCHA') {
          setCaptcha1688(true)
        }
        throw new Error(data?.error || 'Prévisualisation impossible')
      }
      setPreview1688(data.item as Import1688Preview)
    } catch (err: any) {
      setError(err?.message || 'Impossible de charger la page 1688.')
    } finally {
      setLoading1688(false)
    }
  }

  const handleImport1688 = async () => {
    if (!preview1688) return
    setImporting1688(true)
    setError(null)
    setFeedback(null)
    try {
      const normalizedPreview: Import1688Preview = {
        ...preview1688,
        price1688:
          typeof preview1688.price1688 === 'number'
            ? preview1688.price1688
            : preview1688.price1688
            ? Number(preview1688.price1688)
            : undefined,
        exchangeRate:
          typeof preview1688.exchangeRate === 'number'
            ? preview1688.exchangeRate
            : preview1688.exchangeRate
            ? Number(preview1688.exchangeRate)
            : undefined,
        weightKg:
          typeof preview1688.weightKg === 'number'
            ? preview1688.weightKg
            : preview1688.weightKg
            ? Number(preview1688.weightKg)
            : undefined,
        lengthCm:
          typeof preview1688.lengthCm === 'number'
            ? preview1688.lengthCm
            : preview1688.lengthCm
            ? Number(preview1688.lengthCm)
            : undefined,
        widthCm:
          typeof preview1688.widthCm === 'number'
            ? preview1688.widthCm
            : preview1688.widthCm
            ? Number(preview1688.widthCm)
            : undefined,
        heightCm:
          typeof preview1688.heightCm === 'number'
            ? preview1688.heightCm
            : preview1688.heightCm
            ? Number(preview1688.heightCm)
            : undefined
      }

      const res = await fetch('/api/products/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item: normalizedPreview })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Import impossible')
      }
      const product = data?.product
      if (product) {
        setFeedback(data?.action === 'updated' ? 'Produit mis à jour depuis 1688.' : 'Produit importé depuis 1688.')
        await onImported(product)
      } else {
        setFeedback('Import terminé. Vérifiez la liste des produits.')
      }
    } catch (err: any) {
      setError(err?.message || 'Impossible d’importer ce produit 1688 pour le moment.')
    } finally {
      setImporting1688(false)
    }
  }

  return (
    <div className="space-y-5 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <div>
        <h4 className="text-lg font-semibold text-gray-900">Import express (AliExpress / 1688)</h4>
        <p className="text-sm text-gray-500">Alimentez le catalogue automatiquement depuis une source externe.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <div className="text-sm font-semibold text-gray-900">AliExpress (mot-clé)</div>
          <p className="mt-1 text-xs text-gray-500">Recherchez un mot-clé (ex: « hikvision », « caméra PTZ »).</p>

          <form onSubmit={handleSearch} className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
            <input
              className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm"
              placeholder="Mot-clé AliExpress"
              value={keyword}
              onChange={e => setKeyword(e.target.value)}
            />
            <NumInput
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm sm:w-28"
              min={1}
              max={12}
              integer
              emptyValue={0}
              placeholder="1"
              value={limit}
              onChange={v => setLimit(v === undefined ? 0 : Math.min(12, Math.max(1, v)))}
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
              disabled={loading}
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              Chercher
            </button>
          </form>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <div className="text-sm font-semibold text-gray-900">1688 (lien direct)</div>
          <p className="mt-1 text-xs text-gray-500">Collez un lien produit 1688 pour générer une fiche.</p>

          <form onSubmit={handlePreview1688} className="mt-3 flex gap-2">
            <input
              className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm"
              placeholder="https://detail.1688.com/offer/..."
              value={url1688}
              onChange={(e) => setUrl1688(e.target.value)}
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white hover:bg-black"
              disabled={loading1688}
            >
              {loading1688 ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              Prévisualiser
            </button>
          </form>

          {preview1688 && (
            <div className="mt-3 rounded-xl border border-gray-200 bg-gray-50 p-3">
              <div className="flex gap-3">
                <div className="h-16 w-16 overflow-hidden rounded-lg border border-gray-100 bg-white">
                  {preview1688.image ? (
                    <img src={preview1688.image} alt={preview1688.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-[11px] text-gray-400">Image</div>
                  )}
                </div>
                <div className="flex-1">
                  <div className="text-sm font-semibold text-gray-900 line-clamp-2">{preview1688.name}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-gray-600">
                    {typeof preview1688.price1688 === 'number' && <span>Prix 1688: ¥{preview1688.price1688}</span>}
                    {preview1688.offerId && <span>offerId: {preview1688.offerId}</span>}
                  </div>
                  <div className="mt-1 text-[11px] text-gray-500">
                    Note: poids/dimensions par défaut → à vérifier.
                  </div>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 text-xs text-gray-700 md:grid-cols-2">
                <label className="space-y-1">
                  <span className="text-[11px] text-gray-500">Catégorie</span>
                  <input
                    className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs"
                    value={preview1688.category || ''}
                    list="admin-product-categories"
                    onChange={(e) => setPreview1688(prev => (prev ? { ...prev, category: e.target.value } : prev))}
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-gray-500">Taux de change (1 ¥ → FCFA)</span>
                  <NumInput
                    className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs"
                    min={1}
                    step="1"
                    placeholder="100"
                    value={preview1688.exchangeRate}
                    onChange={(v) =>
                      setPreview1688(prev => (prev
                        ? { ...prev, exchangeRate: v }
                        : prev))
                    }
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-gray-500">Poids brut (kg)</span>
                  <NumInput
                    className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs"
                    min={0}
                    step="0.01"
                    placeholder="1"
                    value={preview1688.weightKg}
                    onChange={(v) =>
                      setPreview1688(prev => (prev
                        ? { ...prev, weightKg: v }
                        : prev))
                    }
                  />
                </label>

                <div className="grid grid-cols-3 gap-2">
                  <label className="space-y-1">
                    <span className="text-[11px] text-gray-500">L (cm)</span>
                    <NumInput
                      className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs"
                      min={0}
                      step="0.1"
                      placeholder="10"
                      value={preview1688.lengthCm}
                      onChange={(v) =>
                        setPreview1688(prev => (prev
                          ? { ...prev, lengthCm: v }
                          : prev))
                      }
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-gray-500">l (cm)</span>
                    <NumInput
                      className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs"
                      min={0}
                      step="0.1"
                      placeholder="10"
                      value={preview1688.widthCm}
                      onChange={(v) =>
                        setPreview1688(prev => (prev
                          ? { ...prev, widthCm: v }
                          : prev))
                      }
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-gray-500">H (cm)</span>
                    <NumInput
                      className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs"
                      min={0}
                      step="0.1"
                      placeholder="10"
                      value={preview1688.heightCm}
                      onChange={(v) =>
                        setPreview1688(prev => (prev
                          ? { ...prev, heightCm: v }
                          : prev))
                      }
                    />
                  </label>
                </div>

                <label className="space-y-1 md:col-span-2">
                  <span className="text-[11px] text-gray-500">Accroche</span>
                  <input
                    className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs"
                    value={preview1688.tagline || ''}
                    onChange={(e) => setPreview1688(prev => (prev ? { ...prev, tagline: e.target.value } : prev))}
                  />
                </label>

                <label className="space-y-1 md:col-span-2">
                  <span className="text-[11px] text-gray-500">Note disponibilité</span>
                  <textarea
                    className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs"
                    rows={2}
                    value={preview1688.availabilityNote || ''}
                    onChange={(e) => setPreview1688(prev => (prev ? { ...prev, availabilityNote: e.target.value } : prev))}
                  />
                </label>
              </div>

              {(typeof preview1688.price1688 === 'number') && (
                <div className="mt-3 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-700">
                  Estimation coût source: ¥{preview1688.price1688} × {preview1688.exchangeRate ?? 100} ≈{' '}
                  <span className="font-semibold">{Math.round(preview1688.price1688 * (preview1688.exchangeRate ?? 100)).toLocaleString('fr-FR')} FCFA</span>
                </div>
              )}

              <button
                type="button"
                onClick={handleImport1688}
                disabled={importing1688}
                className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:bg-emerald-300"
              >
                {importing1688 ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                {importing1688 ? 'Import…' : 'Importer depuis 1688'}
              </button>
            </div>
          )}
        </div>

        {captcha1688 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
            <div className="text-sm font-semibold text-amber-900">1688 a demandé un captcha</div>
            <p className="mt-1 text-xs text-amber-800">
              Ça arrive souvent selon l’IP du serveur. Tu peux réessayer plus tard, changer de réseau (4G/VPN), ou continuer en création manuelle.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onStartManual1688(url1688.trim())}
                className="rounded-lg bg-amber-700 px-3 py-2 text-sm font-semibold text-white hover:bg-amber-800"
              >
                Créer manuellement (pré-rempli)
              </button>
              <button
                type="button"
                onClick={() => window.open(url1688.trim(), '_blank', 'noopener,noreferrer')}
                className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm font-semibold text-amber-900 hover:bg-amber-50"
              >
                Ouvrir le lien 1688
              </button>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
      )}
      {feedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{feedback}</div>
      )}

      {loading && !hasResults ? (
        <div className="flex items-center gap-2 text-sm text-gray-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Recherche des meilleures offres AliExpress…
        </div>
      ) : null}

      {hasResults ? (
        <div className="grid gap-4 md:grid-cols-2">
          {results.map(item => {
            const cardId = item.productId || item.productUrl
            const isImporting = importingId === cardId
            return (
              <div key={cardId} className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                <div className="flex gap-3">
                  <div className="h-20 w-20 overflow-hidden rounded-lg border border-gray-100 bg-gray-50">
                    {item.image ? (
                      <img src={item.image} alt={item.name} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[11px] text-gray-400">Visuel indisponible</div>
                    )}
                  </div>
                  <div className="flex-1">
                    <div className="text-sm font-semibold text-gray-900 line-clamp-2">{item.name}</div>
                    <div className="text-xs text-gray-500">{item.shopName || 'Fournisseur AliExpress'}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-gray-500">
                      {typeof item.baseCost === 'number' && (
                        <span>Coût: {formatCurrency(item.baseCost, item.currency)}</span>
                      )}
                      {typeof item.price === 'number' && (
                        <span className="font-semibold text-emerald-600">
                          Prix conseillé: {formatCurrency(item.price, item.currency)}
                        </span>
                      )}
                      {item.weightKg && <span>{item.weightKg} kg</span>}
                      {item.orders && <span>{item.orders.toLocaleString()} commandes</span>}
                    </div>
                  </div>
                </div>
                {item.features.length > 0 && (
                  <ul className="grid list-disc gap-1 pl-5 text-xs text-gray-500">
                    {item.features.slice(0, 4).map((feature, idx) => (
                      <li key={`${cardId}-feature-${idx}`}>{feature}</li>
                    ))}
                  </ul>
                )}
                <button
                  type="button"
                  onClick={() => handleImport(item)}
                  disabled={isImporting}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-emerald-300"
                >
                  {isImporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                  {isImporting ? 'Import en cours…' : 'Importer ce produit'}
                </button>
                <a
                  href={item.productUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-medium text-emerald-600 hover:text-emerald-700"
                >
                  Voir la fiche AliExpress ↗
                </a>
              </div>
            )
          })}
        </div>
      ) : !loading ? (
        <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50 px-4 py-6 text-center text-sm text-gray-500">
          Lancez une recherche pour pré-remplir automatiquement la fiche produit.
        </div>
      ) : null}
    </div>
  )
}

