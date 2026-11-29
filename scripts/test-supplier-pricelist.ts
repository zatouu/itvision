import assert from 'node:assert/strict'
import { ddmMinOrderQty, roundUpToLot } from '../src/lib/market/supplier-pricelists/min-order'
import { marketPricing, paidPerUnit, unitForPaid } from '../src/lib/market/supplier-pricelists/pricing-rules'
import { feeSettings, marketAnchoredPrice } from '../src/lib/market/market-anchor'
import { corporatePrices } from '../src/lib/market/corporate-catalog'
import { BASE_SHIPPING_RATES } from '../src/lib/logistics'
import { DEFAULT_PRICING_SETTINGS } from '../src/lib/pricing/settings'
import type { SharedPricingConfig } from '../src/lib/pricing/shared-settings'

assert.equal(roundUpToLot(1), 1)
assert.equal(roundUpToLot(7), 8)
assert.equal(roundUpToLot(21), 25)

// Petit câble bon marché : la valeur de ligne domine (20 × 500 F = 10 000 F)
assert.deepEqual(ddmMinOrderQty({ unitPriceFcfa: 500, factoryMoq: 200, weightKg: 0.12 }).qty, 20)
// MOQ usine élevé : 10 acheteurs au plus pour remplir 400 pièces
const protector = ddmMinOrderQty({ unitPriceFcfa: 2_500, factoryMoq: 400, weightKg: 0.2 })
assert.equal(protector.qty, 40)
assert.equal(protector.driver, 'lot usine')
// Bobine 305 m (11 kg) : jamais à l'unité, maritime seulement
const reel = ddmMinOrderQty({ unitPriceFcfa: 19_000, factoryMoq: 30, weightKg: 11, volumeM3: 0.026 })
assert.equal(reel.qty, 3)
assert.equal(reel.seaOnly, true)
assert.ok(ddmMinOrderQty({ unitPriceFcfa: 19_000, factoryMoq: 10, weightKg: 11, volumeM3: 0.026 }).qty >= 2)
// Article cher à faible MOQ : à l'unité
assert.equal(ddmMinOrderQty({ unitPriceFcfa: 31_500, factoryMoq: 10, weightKg: 0.5 }).qty, 1)
// Plafond de ligne : le seuil « lot usine » ne dépasse pas 150 000 F
assert.equal(ddmMinOrderQty({ unitPriceFcfa: 12_000, factoryMoq: 400, weightKg: 0.6 }).qty, 12)
// Jamais au-delà du MOQ usine
assert.equal(ddmMinOrderQty({ unitPriceFcfa: 100, factoryMoq: 50, weightKg: 0.01 }).qty, 50)

// Prix calé sur Dakar : -10 % a l’unité, -20 % au lot minimum, -35 % au gros volume, marge plancher 15 %
const fees = { insuranceRate: 2.5 }
const near = (a: number, b: number, tol = 0.02) => assert.ok(Math.abs(a - b) / b <= tol, `${a} ≉ ${b}`)
near(paidPerUnit(unitForPaid(8_000, 10, fees, 500), 10, fees, 500), 8_000, 0.005)
const ref = { costFcfa: 4_000, marketFcfa: 10_000, shippingPerUnit: () => 500 }
// Ancre unitaire integrale : meme un cout tres bas est calibre a -10 % du marche tant que le
// plafond 800 % ne bride pas (le prix paye ne depasse jamais 90 % du marche, cap ou pas)
const cheap = marketPricing({ refs: [{ costFcfa: 1_000, marketFcfa: 10_000, shippingPerUnit: () => 500 }], minOrderQty: 10, maxFactoryMoq: 100, fees, fallbackMarginRate: 50 })
assert.ok(cheap.marginRate < 800)
near(paidPerUnit(1_000 * (1 + cheap.marginRate / 100), 1, fees, 500), 9_000)
// Cas extreme (cout derisoire) : le plafond 800 % bride, le client paie encore moins cher
const extreme = marketPricing({ refs: [{ costFcfa: 200, marketFcfa: 10_000, shippingPerUnit: () => 500 }], minOrderQty: 10, maxFactoryMoq: 100, fees, fallbackMarginRate: 50 })
assert.equal(extreme.marginRate, 800)
assert.ok(paidPerUnit(200 * (1 + extreme.marginRate / 100), 1, fees, 500) < 9_000)
const p = marketPricing({ refs: [ref], minOrderQty: 10, maxFactoryMoq: 100, fees, fallbackMarginRate: 50 })
assert.equal(p.competitiveness, 'ok')
// Prix catalogue = ancre unitaire : 1 piece payee market x (1 - 10 %)
near(paidPerUnit(4_000 * (1 + p.marginRate / 100), 1, fees, 500), 9_000)
// Premier palier au lot minimum (-20 %), puis a 3 lots ; a 100 unites la remise globale suffit : pas de palier en plus
assert.deepEqual(p.tiers.map(t => t.minQty), [10, 30])
assert.ok(p.tiers[0].marginRate < p.marginRate)
assert.ok(p.tiers[1].marginRate < p.tiers[0].marginRate)
near(paidPerUnit(4_000 * (1 + p.tiers[0].marginRate / 100), 10, fees, 500), 8_000)
near(paidPerUnit(4_000 * (1 + p.tiers[1].marginRate / 100), 30, fees, 500), 7_200)
near(paidPerUnit(4_000 * (1 + p.tiers[1].marginRate / 100), 100, fees, 500), 6_400)
// Plusieurs releves : le plus exigeant gagne
const two = marketPricing({ refs: [ref, { ...ref, marketFcfa: 6_000 }], minOrderQty: 10, maxFactoryMoq: 100, fees, fallbackMarginRate: 50 })
assert.ok(two.marginRate < p.marginRate)
// Cout trop eleve pour le marche : marge plancher, signale
const dear = marketPricing({ refs: [{ costFcfa: 9_000, marketFcfa: 10_000, shippingPerUnit: () => 500 }], minOrderQty: 10, maxFactoryMoq: 100, fees, fallbackMarginRate: 50 })
assert.equal(dear.marginRate, 15)
assert.equal(dear.competitiveness, 'plus cher que Dakar')
assert.equal(dear.tiers.length, 0)
// Sans releve : marge de repli, paliers proportionnels
const est = marketPricing({ refs: [], minOrderQty: 10, maxFactoryMoq: 100, fees, fallbackMarginRate: 60 })
assert.equal(est.source, 'estimé')
assert.equal(est.marginRate, 60)
assert.ok(est.tiers.every(t => t.marginRate >= 15 && t.marginRate < 60))
// Produit de forte valeur (marche >= 30 000 F) : paliers compresses — le plus profond ne
// descend pas sous 85 % du prix unitaire, pour ne pas cannibaliser les devis B2B
const hv = marketPricing({ refs: [{ costFcfa: 8_400, marketFcfa: 75_000, shippingPerUnit: () => 2_000 }], minOrderQty: 1, maxFactoryMoq: 50, fees, fallbackMarginRate: 50 })
const hvUnit = paidPerUnit(8_400 * (1 + hv.marginRate / 100), 1, fees, 2_000)
near(hvUnit, 67_500)
for (const tier of hv.tiers) {
  const paid = paidPerUnit(8_400 * (1 + tier.marginRate / 100), tier.minQty, fees, 2_000)
  assert.ok(paid >= hvUnit * 0.84, 'palier ' + tier.minQty + 'pcs trop profond : ' + paid + ' vs plancher ' + hvUnit * 0.85)
  assert.ok(paid < hvUnit, 'palier ' + tier.minQty + 'pcs doit rester attractif (< unite)')
}
// Produit bon marche inchange : profondeur virale integrale conservee
const low = marketPricing({ refs: [{ costFcfa: 4_250, marketFcfa: 15_000, shippingPerUnit: () => 1_700 }], minOrderQty: 5, maxFactoryMoq: 50, fees, fallbackMarginRate: 50 })
assert.ok(low.tiers.length >= 2, 'produit bon marche : echelle de paliers conservee')
const lowDeep = low.tiers.at(-1)!
assert.ok(paidPerUnit(4_250 * (1 + lowDeep.marginRate / 100), lowDeep.minQty, fees, 1_700) < 15_000 * 0.7, 'produit bon marche : profondeur -30 % ou plus conservee')
// Prix de reference marche (fiche admin) : a l'unite, le client paie marche x (1 - remise), frais et transport compris
const anchorConfig = (discount: number) => ({
  defaults: { ...DEFAULT_PRICING_SETTINGS, marketUnitDiscountPercent: discount },
  sourceCurrencyRates: { CNY: 85 },
  shippingRates: BASE_SHIPPING_RATES,
}) as unknown as SharedPricingConfig
const lock = { marketPriceFcfa: 85_000, price1688: 99, exchangeRate: 85, weightKg: 2.5, stockStatus: 'preorder' as const, sourcing: { platform: '1688' } }
for (const discount of [10, 5]) {
  const config = anchorConfig(discount)
  const a = marketAnchoredPrice(lock, config)!
  assert.equal(a.competitiveness, 'ok')
  assert.equal(a.targetPaidFcfa, Math.round(85_000 * (1 - discount / 100)))
  near(paidPerUnit(99 * 85 * (1 + a.marginRate! / 100), 1, feeSettings(config), a.shippingFcfa), a.targetPaidFcfa)
  assert.ok(a.price + a.shippingFcfa <= a.targetPaidFcfa, 'prix public + transport sous la cible')
}
assert.equal(marketAnchoredPrice({ ...lock, marketPriceFcfa: 0 }, anchorConfig(10)), null)
// Stock local sans cout : le prix public est la cible, arrondi a la centaine inferieure
assert.equal(marketAnchoredPrice({ marketPriceFcfa: 12_345, stockStatus: 'in_stock' }, anchorConfig(10))!.price, 11_100)
// Marche trop bas pour le cout : marge plancher 15 %, signale
const tight = marketAnchoredPrice({ ...lock, marketPriceFcfa: 9_000 }, anchorConfig(10))!
assert.equal(tight.marginRate, 15)
assert.equal(tight.competitiveness, 'marge plancher')
// Corporate = memes prix que DDM : unitaire hors transport (attractif), estimation livree aerien 15 j
// quand il y a une reference marche ; tarif entreprise seulement s'il est sous le prix livre
assert.deepEqual(corporatePrices({ price: 48_400, marketPriceFcfa: 85_000, b2bPrice: 70_000 }, 0.1), { unitPrice: 48_400, deliveredPrice: 76_500, volumePrice: 70_000 })
assert.deepEqual(corporatePrices({ price: 48_400, marketPriceFcfa: 85_000, b2bPrice: 80_000 }, 0.1), { unitPrice: 48_400, deliveredPrice: 76_500, volumePrice: undefined })
assert.deepEqual(corporatePrices({ price: 20_000 }, 0.1), { unitPrice: 20_000, deliveredPrice: undefined, volumePrice: undefined })
console.log('Lot minimum et prix fournisseurs : assertions OK')
