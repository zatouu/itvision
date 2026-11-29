import { cache } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { connectDB } from '@/lib/db'
import ProductValidated from '@/lib/models/Product'
import CorporateProductDetailClient from '@/components/corporate/CorporateProductDetailClient'
import type { ProductDetailData } from '@/components/corporate/CorporateProductDetailClient'
import { corporateCatalogFilter, corporateTagline, corporateDescription, corporateFeatures, corporateCategory } from '@/lib/market/corporate-catalog'
import { corporateSalePrice, readMarketUnitDiscount, readPricingConfigSafe } from '@/lib/market/market-anchor'

export const dynamic = 'force-dynamic'
export const revalidate = 0

function stripHtml(s: string): string {
  return s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
}

// Même règle que la vitrine : uniquement les produits IT Vision (jamais un vendeur tiers DDM+)
const getProduct = cache(async (id: string) => {
  try {
    await connectDB()
    const doc = await ProductValidated.findOne({ _id: id, ...corporateCatalogFilter() })
      .select('name category description tagline image price b2bPrice marketPriceFcfa price1688 weightKg currency features stockStatus stockQuantity brand weight dimensions model warranty leadTimeDays')
      .lean() as any
    return doc ?? null
  } catch {
    return null
  }
})

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const doc = await getProduct(id)
  if (!doc) return { title: 'Produit introuvable — IT Vision Plus', robots: { index: false } }
  const description = stripHtml(corporateDescription(doc.description) || corporateTagline(doc.tagline) || '').slice(0, 160)
    || `${doc.name} : fourniture, installation et maintenance par IT Vision Plus à Dakar.`
  const canonical = `/produits/${String(doc._id)}`
  return {
    title: `${doc.name} — IT Vision Plus`,
    description,
    alternates: { canonical },
    openGraph: {
      title: doc.name,
      description,
      url: canonical,
      type: 'website',
      ...(doc.image ? { images: [{ url: doc.image, alt: doc.name }] } : {}),
    },
  }
}

export default async function CorporateProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const doc = await getProduct(id)
  if (!doc) notFound()

  const stockStatus: string = doc.stockStatus || 'preorder'
  const stockQuantity: number = typeof doc.stockQuantity === 'number' ? doc.stockQuantity : 0
  const unitDiscount = await readMarketUnitDiscount()
  const priceAmount = corporateSalePrice(doc, unitDiscount, await readPricingConfigSafe())

  const inStock = stockStatus === 'in_stock'
  const outOfStock = stockStatus === 'out_of_stock'

  const stockLabel = inStock
    ? stockQuantity > 0 ? `${stockQuantity} en stock à Dakar` : 'Disponible à Dakar'
    : outOfStock ? 'Rupture temporaire' : 'Sur commande'

  const product: ProductDetailData = {
    id: String(doc._id),
    name: doc.name || 'Produit',
    category: corporateCategory(doc.category) || '',
    description: stripHtml(corporateDescription(doc.description) || corporateTagline(doc.tagline) || ''),
    tagline: corporateTagline(doc.tagline),
    image: doc.image || undefined,
    features: corporateFeatures(doc.features),
    stockStatus,
    stockQuantity,
    stockLabel,
    priceAmount,
    currency: doc.currency || 'FCFA',
    brand: doc.brand || undefined,
    weight: doc.weight ? String(doc.weight) : undefined,
    dimensions: doc.dimensions || undefined,
    model: doc.model || undefined,
    warranty: doc.warranty || undefined,
    availabilityLabel: stockLabel,
    inStock,
    outOfStock,
  }

  return <CorporateProductDetailClient product={product} />
}
