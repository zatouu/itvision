import { connectDB } from '@/lib/db'
import ProductValidated from '@/lib/models/Product'
import CorporateCatalogClient from '@/components/corporate/CorporateCatalogClient'
import { corporateCatalogFilter, corporateTagline, corporateDescription, corporateFeatures } from '@/lib/market/corporate-catalog'
import { corporateSalePrice, readMarketUnitDiscount, readPricingConfigSafe } from '@/lib/market/market-anchor'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export const metadata = {
  title: 'Équipements de sécurité électronique à Dakar — IT Vision Plus',
  description:
    "Équipements professionnels de sécurité électronique : vidéosurveillance, contrôle d'accès, alarme, réseau. Devis personnalisé, installation et maintenance au Sénégal.",
  alternates: { canonical: '/produits' },
}

function normalizeStr(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

function stripHtml(s: string): string {
  return s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
}

type StockStatus = 'in_stock' | 'preorder' | 'out_of_stock'

interface CorporateProduct {
  id: string
  name: string
  category: string
  description: string
  image?: string
  priceAmount?: number
  currency: string
  features: string[]
  stockStatus: StockStatus
  stockQuantity: number
  availabilityLabel: string
}

const FALLBACK_PRODUCTS: CorporateProduct[] = [
  {
    id: 'camera-ip',
    name: 'Caméras IP professionnelles',
    category: 'Sécurité',
    description: 'Solutions de surveillance HD pour bureaux, commerces, entrepôts et résidences. Vision nocturne, accès mobile et enregistrement sécurisé.',
    currency: 'FCFA',
    features: ['Vision nocturne', 'Accès mobile', 'Enregistrement local ou cloud', 'Installation incluse'],
    stockStatus: 'preorder',
    stockQuantity: 0,
    availabilityLabel: 'Sur commande',
  },
  {
    id: 'controle-acces',
    name: "Contrôle d'accès biométrique",
    category: 'Sécurité',
    description: 'Gestion sécurisée des entrées par empreinte digitale, badge RFID ou code PIN. Journal des passages et gestion multi-sites.',
    currency: 'FCFA',
    features: ['Empreinte / Badge / Code', 'Gestion utilisateurs', 'Journal des passages', 'Multi-sites'],
    stockStatus: 'preorder',
    stockQuantity: 0,
    availabilityLabel: 'Sur commande',
  },
  {
    id: 'alarme-intrusion',
    name: "Système d'alarme intrusion",
    category: 'Sécurité',
    description: 'Protection périmétrique et volumétrique avec détecteurs, sirènes et alertes en temps réel sur mobile.',
    currency: 'FCFA',
    features: ['Détecteurs mouvement', 'Capteurs ouverture', 'Sirène', 'Alertes mobile'],
    stockStatus: 'in_stock',
    stockQuantity: 3,
    availabilityLabel: '3 en stock à Dakar',
  },
  {
    id: 'reseau-poe',
    name: 'Réseau & switches PoE',
    category: 'Informatique',
    description: 'Infrastructure réseau fiable pour caméras IP, postes de travail et équipements Wi-Fi. Câblage structuré et baie réseau.',
    currency: 'FCFA',
    features: ['Switches PoE', 'Câblage structuré', 'Baie réseau', 'Tests débit'],
    stockStatus: 'preorder',
    stockQuantity: 0,
    availabilityLabel: 'Sur commande',
  },
  {
    id: 'domotique',
    name: 'Domotique résidentielle',
    category: 'Domotique',
    description: 'Automatisation des éclairages, accès, climatisation et appareils connectés avec pilotage sur smartphone.',
    currency: 'FCFA',
    features: ['Scénarios intelligents', 'Pilotage mobile', 'Capteurs connectés', 'Automatisation éclairage'],
    stockStatus: 'preorder',
    stockQuantity: 0,
    availabilityLabel: 'Sur commande',
  },
  {
    id: 'detection-incendie',
    name: 'Détection incendie',
    category: 'Sécurité',
    description: "Détecteurs de fumée, signalisation d'alarme et dispositifs d'évacuation pour sites professionnels et ERP.",
    currency: 'FCFA',
    features: ['Détecteurs fumée', 'Signalisation sonore', 'Centrale selon besoin', 'Maintenance périodique'],
    stockStatus: 'preorder',
    stockQuantity: 0,
    availabilityLabel: 'Sur commande',
  },
]

function resolveCategory(doc: any): string | null {
  const CATS = [
    { label: 'Sécurité', terms: ['camera', 'caméra', 'videosurveillance', 'vidéosurveillance', 'cctv', 'hikvision', 'dahua', 'nvr', 'dvr', "contrôle d'accès", "controle d'acces", 'biométrique', 'biometrique', 'badge', 'rfid', 'serrure', 'empreinte', 'alarme', 'alarm', 'détecteur', 'detecteur', 'sirène', 'sirene', 'intrusion', 'capteur', 'incendie', 'fumée', 'fumee', 'extincteur', 'détection incendie'] },
    { label: 'Informatique', terms: ['informatique', 'ordinateur', 'pc', 'réseau', 'reseau', 'wifi', 'wi-fi', 'switch', 'poe', 'routeur', 'câble', 'cable', 'serveur', 'baie', 'racks'] },
    { label: 'Domotique', terms: ['domotique', 'smart home', 'maison intelligente', 'automatisation', 'tuya', 'zigbee', 'sonoff'] },
    { label: 'Électronique', terms: ['electronique', 'électronique', 'gadget', 'accessoire', 'objet connecté', 'support', 'adaptateur', 'smartphone', 'téléphone'] },
    { label: 'Mobilier', terms: ['mobilier', 'bureau', 'chaise', 'table', 'étagère', 'etagere'] },
    { label: 'Packs cadeaux', terms: ['pack', 'cadeau', 'kit', 'coffret'] },
  ]
  const hay = normalizeStr(
    [doc.category, doc.name, doc.tagline, ...(Array.isArray(doc.tags) ? doc.tags : [])]
      .filter(Boolean)
      .join(' ')
  )
  for (const cat of CATS) {
    if (cat.terms.some((t) => hay.includes(t))) return cat.label
  }
  return null
}

function stockLabel(status: StockStatus, qty: number, leadTimeDays?: number): string {
  if (status === 'in_stock') return qty > 0 ? `${qty} en stock à Dakar` : 'Disponible à Dakar'
  if (status === 'out_of_stock') return 'Rupture temporaire'
  return leadTimeDays ? `Sur commande · ${leadTimeDays} j` : 'Sur commande'
}

async function fetchProducts(): Promise<CorporateProduct[]> {
  try {
    await connectDB()
    const unitDiscount = await readMarketUnitDiscount()
    const pricingConfig = await readPricingConfigSafe()
    // ⚠️ Produits IT Vision uniquement (jamais un vendeur tiers) — règle partagée
    // avec /api/corporate/products : src/lib/market/corporate-catalog.ts
    const docs = await ProductValidated.find(corporateCatalogFilter())
      .select('name category description tagline image price b2bPrice marketPriceFcfa price1688 weightKg currency features stockStatus stockQuantity leadTimeDays isFeatured corporateVisible channels')
      .sort({ isFeatured: -1, corporateVisible: -1, category: 1, name: 1 })
      .limit(80)
      .lean()

    const mapped = docs
      .map((doc: any) => {
        const category = resolveCategory(doc)
        if (!category) return null
        const stockStatus: StockStatus =
          doc.stockStatus === 'in_stock' || doc.stockStatus === 'out_of_stock' ? doc.stockStatus : 'preorder'
        const stockQuantity: number = typeof doc.stockQuantity === 'number' ? doc.stockQuantity : 0
        const priceAmount = corporateSalePrice(doc, unitDiscount, pricingConfig)
        const features: string[] = corporateFeatures(doc.features).slice(0, 4)
        return {
          id: String(doc._id),
          name: doc.name || 'Produit',
          category,
          description: stripHtml(corporateDescription(doc.description) || corporateTagline(doc.tagline) || ''),
          image: doc.image || undefined,
          priceAmount,
          currency: doc.currency || 'FCFA',
          features,
          stockStatus,
          stockQuantity,
          availabilityLabel: stockLabel(stockStatus, stockQuantity, doc.leadTimeDays),
        } as CorporateProduct
      })
      .filter((p): p is CorporateProduct => p !== null)

    return mapped.length > 0 ? mapped : FALLBACK_PRODUCTS
  } catch {
    return FALLBACK_PRODUCTS
  }
}

export default async function CorporateProduitsPage() {
  const products = await fetchProducts()
  return <CorporateCatalogClient products={products} />
}
