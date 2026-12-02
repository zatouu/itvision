/**
 * Job cron `price-watchdog` — sentinelle tarifaire du catalogue DDM+.
 *
 * L'utilisateur veut pouvoir publier en masse les produits scrapés sans craindre
 * les erreurs de prix. Règles de signal (arithmétiques, pas de LLM — inutile ici,
 * la comparaison est déterministe) :
 *
 *  - `margin_critical` : un prix de référence marché (Dakar) est saisi mais même
 *    à −10 % il ne couvre pas coût + 15 % — le produit est vendu à perte ou presque.
 *  - `high_margin` : sans référence marché, le prix affiché dépasse 2× le coût
 *    source sur un article de plus de 10 000 F — au-delà des paliers de marge
 *    prévus par les règles de pricing (plancher 100 % réservé aux petits prix),
 *    donc vraisemblablement une erreur de saisie ou un import mal tarifé.
 *
 * Sortie : notification admin unique par passage listant les NOUVEAUX signalements
 * (dédoublonné 30 jours via PriceWatchFlag) — l'humain tranche dans /admin/produits.
 */
import { connectMongoose } from '@/lib/mongoose'
import Product from '@/lib/models/Product'
import { PriceWatchFlag } from '@/lib/models/PriceWatchFlag'
import { notifyAdmins } from '@/lib/notify'
import { readPricingConfigSafe } from '@/lib/market/market-anchor'

export const JOB_NAME = 'price-watchdog'
const REFLAG_DAYS = 30
const MARKET_DISCOUNT = 0.1      // ancre : marché × (1 − 10 %) — même règle que la vitrine
const HIGH_MARGIN_RATIO = 2      // prix affiché > 2× coût source = signal utilisateur
const HIGH_MARGIN_MIN_COST = 10000

type Flag = { productId: string; name: string; rule: 'margin_critical' | 'high_margin'; detail: string }

export async function runPriceWatchdogJob() {
  await connectMongoose()
  const config = await readPricingConfigSafe()
  const rate = config.sourceCurrencyRates?.CNY || config.defaults.defaultExchangeRate || 100

  const products = await Product.find({ isPublished: { $ne: false } })
    .select('name baseCost price1688 marginRate marketPriceFcfa sourcing.inlandTransportCny')
    .lean()

  const flags: Flag[] = []
  for (const p of products as any[]) {
    const cost = typeof p.baseCost === 'number' && p.baseCost > 0
      ? p.baseCost
      : typeof p.price1688 === 'number' && p.price1688 > 0
        ? (p.price1688 + (p.sourcing?.inlandTransportCny ?? 15)) * rate
        : 0
    if (!cost) continue

    // Règle 1 — prix marché sous le seuil de rentabilité
    if (typeof p.marketPriceFcfa === 'number' && p.marketPriceFcfa > 0) {
      const anchor = p.marketPriceFcfa * (1 - MARKET_DISCOUNT)
      if (anchor < cost * 1.15) {
        flags.push({
          productId: String(p._id), name: p.name, rule: 'margin_critical',
          detail: `marché ${Math.round(p.marketPriceFcfa).toLocaleString('fr-FR')} F → vente ≈ ${Math.round(anchor).toLocaleString('fr-FR')} F pour un coût ≈ ${Math.round(cost).toLocaleString('fr-FR')} F (marge < 15 %)`,
        })
      }
      continue // référence marché présente : la surmarge est intentionnelle, pas de règle 2
    }

    // Règle 2 — marge au-delà des paliers prévus, sans référence marché
    if (cost >= HIGH_MARGIN_MIN_COST && typeof p.marginRate === 'number' && p.marginRate > 0) {
      const unit = cost * (1 + p.marginRate)
      if (unit > cost * HIGH_MARGIN_RATIO) {
        flags.push({
          productId: String(p._id), name: p.name, rule: 'high_margin',
          detail: `prix ≈ ${Math.round(unit).toLocaleString('fr-FR')} F pour un coût ≈ ${Math.round(cost).toLocaleString('fr-FR')} F (marge ${Math.round(p.marginRate * 100)} %, sans relevé marché)`,
        })
      }
    }
  }

  // Dédoublonnage 30 jours — pas de spam admin pour un signal déjà vu
  const since = new Date(Date.now() - REFLAG_DAYS * 24 * 3600 * 1000)
  const fresh: Flag[] = []
  for (const flag of flags) {
    const existing = await PriceWatchFlag.countDocuments({ productId: flag.productId, rule: flag.rule, createdAt: { $gte: since } })
    if (existing > 0) continue
    await PriceWatchFlag.create({ productId: flag.productId, rule: flag.rule, detail: flag.detail })
    fresh.push(flag)
  }

  if (fresh.length > 0) {
    const lines = fresh.slice(0, 12).map(f => `• ${f.name.slice(0, 60)} — ${f.detail}`)
    await notifyAdmins({
      type: 'warning',
      title: `⚠ Watchdog prix : ${fresh.length} produit${fresh.length > 1 ? 's' : ''} à vérifier`,
      message: `${lines.join('\n')}${fresh.length > 12 ? `\n… et ${fresh.length - 12} autres` : ''}\n\nVérifier dans Admin → Produits.`,
      actionUrl: '/admin/produits',
      metadata: { source: JOB_NAME, count: fresh.length },
    })
  }

  return { scanned: products.length, flagged: flags.length, fresh: fresh.length }
}
