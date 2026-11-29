/**
 * Prix unitaire calé sur le marché sénégalais — règle commune DDM, corporate et grilles usine.
 *
 * Un produit qui porte un prix de référence (`marketPriceFcfa`, saisi dans l'admin) est vendu à
 * l'unité « un peu moins cher que la normale » : le client paie, frais et transport compris,
 * marché × (1 − `marketUnitDiscountPercent`). Les remises supplémentaires ne viennent qu'en volume
 * (paliers de groupe, devis entreprise) : DDM à l'unité ne casse donc jamais le prix corporate.
 * La marge produit ne descend jamais sous 15 % — sinon le produit est signalé non compétitif.
 */
import { computeProductPricing } from '@/lib/logistics'
import { configuredShippingRates, readSharedPricing, type SharedPricingConfig } from '@/lib/pricing/shared-settings'
import type { IProduct } from '@/lib/models/Product'
import { DDM_PRICING_RULES, unitForPaid, type FeeSettings } from './supplier-pricelists/pricing-rules'

const IMPORT_PLATFORMS = ['1688', 'alibaba', 'taobao', 'aliexpress', 'factory']
const DEFAULT_WEIGHT_KG = 0.5

/** Remise unitaire vs marché (fraction) issue des réglages Admin → Tarifs. */
export function marketUnitDiscount(config: SharedPricingConfig): number {
  const percent = config.defaults.marketUnitDiscountPercent
  return (typeof percent === 'number' && Number.isFinite(percent) ? percent : DDM_PRICING_RULES.unitDiscount * 100) / 100
}

/** Remise unitaire lue en base ; repli sur la valeur par défaut pour ne jamais casser une vitrine. */
export async function readMarketUnitDiscount(): Promise<number> {
  try { return marketUnitDiscount((await readSharedPricing()).config) } catch { return DDM_PRICING_RULES.unitDiscount }
}

export function feeSettings(config: SharedPricingConfig): FeeSettings {
  return {
    insuranceRate: config.defaults.defaultInsuranceRate,
    serviceFeeTiers: config.defaults.serviceFeeTiers,
    singleImportServiceFeeRate: config.defaults.singleImportServiceFeeRate,
  }
}

/** Transport Chine → Dakar par unité : aérien (minimum de facturation réparti), maritime si imposé. */
export function shippingPerUnit(config: SharedPricingConfig, weightKg: number, volumeM3: number | undefined, qty: number, seaOnly: boolean) {
  if (seaOnly && volumeM3) return { mode: 'maritime' as const, perUnitFcfa: Math.round(volumeM3 * config.shippingRates.sea_freight.rate) }
  const air = config.shippingRates.air_15
  return { mode: 'aérien' as const, perUnitFcfa: Math.round(Math.max(air.minimumCharge ?? 0, weightKg * qty * air.rate) / qty) }
}

type AnchorProduct = Pick<Partial<IProduct>, 'marketPriceFcfa' | 'price1688' | 'baseCost' | 'exchangeRate' | 'weightKg' | 'stockStatus' | 'shopId' | 'sourcing' | 'serviceFeeRate' | 'insuranceRate' | 'currency'>

export interface MarketAnchorResult {
  /** Prix payé visé pour une pièce (frais et transport compris) */
  targetPaidFcfa: number
  /** Prix public à enregistrer (hors transport, comme tout prix catalogue) */
  price: number
  /** Marge produit à enregistrer, quand le produit a un coût connu */
  marginRate?: number
  shippingFcfa: number
  competitiveness: 'ok' | 'marge plancher'
}

/** Prix calé marché d'un produit, ou null s'il n'a pas de prix de référence. */
export function marketAnchoredPrice(product: AnchorProduct, config: SharedPricingConfig): MarketAnchorResult | null {
  const market = product.marketPriceFcfa
  if (typeof market !== 'number' || !(market > 0)) return null
  const target = market * (1 - marketUnitDiscount(config))
  const rate = product.exchangeRate || config.sourceCurrencyRates.CNY
  const cost = typeof product.baseCost === 'number' && product.baseCost > 0
    ? product.baseCost
    : typeof product.price1688 === 'number' && product.price1688 > 0 ? product.price1688 * rate : undefined
  const imported = !product.shopId && (!!product.price1688 || IMPORT_PLATFORMS.includes(product.sourcing?.platform || ''))
  const { minMarginRate, maxMarginRate } = DDM_PRICING_RULES
  const floorDown = (n: number) => Math.floor(n / 100) * 100

  if (!imported) {
    // Stock local : pas de frais d'import ni de transport, le prix public est le prix payé.
    if (!cost) return { targetPaidFcfa: Math.round(target), price: floorDown(target), shippingFcfa: 0, competitiveness: 'ok' }
    const raw = (target / cost - 1) * 100
    const marginRate = Math.round(Math.min(maxMarginRate, Math.max(minMarginRate, raw)) * 10) / 10
    return { targetPaidFcfa: Math.round(target), price: floorDown(cost * (1 + marginRate / 100)), marginRate, shippingFcfa: 0, competitiveness: raw >= minMarginRate ? 'ok' : 'marge plancher' }
  }

  if (!cost) return null
  const shipping = product.stockStatus === 'in_stock' ? 0 : shippingPerUnit(config, product.weightKg || DEFAULT_WEIGHT_KG, undefined, 1, false).perUnitFcfa
  const unit = unitForPaid(target, 1, feeSettings(config), shipping)
  const raw = (unit / cost - 1) * 100
  const marginRate = Math.round(Math.min(maxMarginRate, Math.max(minMarginRate, raw)) * 10) / 10
  const pricing = computeProductPricing({ ...product, marginRate }, configuredShippingRates(config), 1, config.defaults.singleImportServiceFeeRate, config.defaults)
  const total = pricing.totalWithFees ?? pricing.salePrice ?? 0
  return { targetPaidFcfa: Math.round(target), price: floorDown(total), marginRate, shippingFcfa: shipping, competitiveness: raw >= minMarginRate ? 'ok' : 'marge plancher' }
}
