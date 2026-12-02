import { NextResponse } from 'next/server'
import mongoose from 'mongoose'
import { connectMongoose } from '@/lib/mongoose'
import Product, { IProduct } from '@/lib/models/Product'
import Review from '@/lib/models/Review'
import { formatProductDetail, formatSimilarProducts } from '@/lib/catalog-format'
import { readSharedPricing, configuredShippingRates } from '@/lib/pricing/shared-settings'
import { findSimilarProducts, PUBLIC_CATALOG_FILTER } from '@/lib/market/similar-products'

const toObjectId = (value: string) => {
  if (!mongoose.Types.ObjectId.isValid(value)) return null
  return new mongoose.Types.ObjectId(value)
}

/**
 * Notes agrégées des avis publiés pour une poignée de produits (similaires) —
 * injectées en `__rating`/`__reviewCount` sur les docs lean, même convention
 * que la liste catalogue (lookup reviews, status approved).
 */
async function injectReviewStats(products: any[]): Promise<void> {
  const ids = products.map((p) => String(p._id)).filter(Boolean)
  if (ids.length === 0) return
  try {
    const stats = await Review.aggregate([
      { $match: { productId: { $in: ids }, status: 'approved' } },
      { $group: { _id: '$productId', avg: { $avg: '$rating' }, count: { $sum: 1 } } },
    ])
    const byId = new Map<string, { avg: number; count: number }>(
      stats.map((s: any) => [String(s._id), { avg: s.avg, count: s.count }])
    )
    for (const p of products) {
      const st = byId.get(String(p._id))
      p.__rating = st ? Math.round(st.avg * 10) / 10 : null
      p.__reviewCount = st ? st.count : 0
    }
  } catch (error) {
    // Les notes sont un plus : ne jamais faire échouer la fiche pour ça
    console.warn('catalog product detail: review stats unavailable', error instanceof Error ? error.message : error)
  }
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await connectMongoose()

    const { id } = await context.params
    const objectId = toObjectId(id)
    if (!objectId) {
      return NextResponse.json({ success: false, error: 'Invalid product identifier' }, { status: 400 })
    }

    // Filtre catalogue public — un brouillon (isPublished: false) ne doit
    // jamais être servi par la fiche publique (fuite corrigée).
    const productDoc = await Product.findOne({ _id: objectId, ...PUBLIC_CATALOG_FILTER }).lean()
    if (!productDoc || Array.isArray(productDoc)) {
      return NextResponse.json({ success: false, error: 'Product not found' }, { status: 404 })
    }
    const product = productDoc as unknown as IProduct

    // Similarité réelle : embeddings visuels + affinité catégorie/tags,
    // repli sur l'ancien comportement (catégorie + featured) si rien ne dépasse le seuil.
    const similar = await findSimilarProducts(product)
    const similarProducts = similar.products as any[]
    await injectReviewStats(similarProducts)

    const pricingSettings = await readSharedPricing()
    const shippingRates = configuredShippingRates(pricingSettings.config)

    return NextResponse.json({
      success: true,
      product: formatProductDetail(product, shippingRates, pricingSettings.config.defaults),
      similar: formatSimilarProducts(similarProducts, shippingRates, pricingSettings.config.defaults)
    })
  } catch (error) {
    console.error('catalog product detail error', error)
    return NextResponse.json({ success: false, error: 'Unable to load product detail' }, { status: 500 })
  }
}
