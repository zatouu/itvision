/** Test des fonctions pures de repricing réconciliation (scripts/test-reconcile-reprice.ts). */
// @ts-expect-error TS5097 — extension .ts requise par node --experimental-strip-types (Windows), tsx la tolère
import { rescaleVolumePricing, extractVariantMapping, resolveVariantPriceUpdates } from '../src/lib/reconcile/reprice.ts'

let failures = 0
function check(label: string, cond: boolean, extra?: unknown) {
  if (cond) console.log(`  ok — ${label}`)
  else { failures++; console.error(`  ÉCHEC — ${label}`, extra ?? '') }
}

console.log('rescaleVolumePricing')
// Baisse de coût 60% : paliers et wholesale suivent
const r1 = rescaleVolumePricing({
  oldPriceCny: 10, newPriceCny: 4, anchored: false,
  priceTiers: [{ minQty: 10, price: 2500 }, { minQty: 50, price: 2000 }],
  b2bPrice: 2200,
})
check('ratio 0.4', r1?.ratio === 0.4, r1)
check('palier 10 rescale 1000', r1?.priceTiers?.[0]?.price === 1000, r1?.priceTiers)
check('palier 50 rescale 800', r1?.priceTiers?.[1]?.price === 800)
check('wholesale rescale 880', r1?.b2bPrice === 880, r1?.b2bPrice)
// Produit ancré : rien ne bouge
check('ancré → null', rescaleVolumePricing({ oldPriceCny: 10, newPriceCny: 4, anchored: true, priceTiers: [{ minQty: 5, price: 100 }] }) === null)
// Ratio ~1 : rien
check('ratio ~1 → null', rescaleVolumePricing({ oldPriceCny: 10, newPriceCny: 10.1, anchored: false, priceTiers: [{ minQty: 5, price: 100 }] }) === null)
// Ratio aberrant : rien
check('ratio aberrant → null', rescaleVolumePricing({ oldPriceCny: 1, newPriceCny: 500, anchored: false, priceTiers: [{ minQty: 5, price: 100 }] }) === null)
// Sans ancien prix : rien
check('pas d ancien prix → null', rescaleVolumePricing({ oldPriceCny: null, newPriceCny: 5, anchored: false, priceTiers: [{ minQty: 5, price: 100 }] }) === null)
// Hausse de coût : symétrique
const r6 = rescaleVolumePricing({ oldPriceCny: 4, newPriceCny: 8, anchored: false, b2bPrice: 1000 })
check('hausse ×2 → 2000', r6?.b2bPrice === 2000, r6)
// Petit prix : arrondi 10 F
const r7 = rescaleVolumePricing({ oldPriceCny: 10, newPriceCny: 5, anchored: false, priceTiers: [{ minQty: 5, price: 450 }] })
check('petit palier arrondi 10 F', r7?.priceTiers?.[0]?.price === 230, r7?.priceTiers)

console.log('extractVariantMapping')
const m1 = extractVariantMapping('Blabla\n{"mappings": [{"ddm": "16 Go noir", "fournisseur": "16G 黑色", "confiance": 92, "raison": "capacité+couleur"}]}\nfin')
check('un mapping extrait', m1.length === 1 && m1[0].ddm === '16 Go noir' && m1[0].confiance === 92, m1)
check('json absent → []', extractVariantMapping('pas de json').length === 0)
check('json cassé → []', extractVariantMapping('{"mappings": [broken').length === 0)

console.log('resolveVariantPriceUpdates')
const groups = [
  { name: 'Capacité', variants: [{ name: '16 Go' }, { name: '32 Go' }] },
  { name: 'Couleur', variants: [{ name: 'Noir' }] },
]
const supplier = [
  { group: '规格', name: '16G', price: 14.8 },
  { group: '规格', name: '32G', price: 19.5 },
  { group: '颜色', name: '黑色', price: 14.8 },
]
const mappings = [
  { ddm: '16 Go', fournisseur: '16G', confiance: 95 },
  { ddm: '32 Go', fournisseur: '32G', confiance: 60 },  // sous le seuil
  { ddm: 'Noir', fournisseur: '黑色', confiance: 90 },
]
const { updates, skipped } = resolveVariantPriceUpdates(groups, supplier, mappings)
check('2 updates haute confiance', updates.length === 2, updates)
check('16 Go → ¥14.8 au bon index', updates[0]?.groupIndex === 0 && updates[0]?.variantIndex === 0 && updates[0]?.priceCny === 14.8, updates[0])
check('32 Go skipped (confiance 60)', skipped.some((s) => s.includes('32 Go') && s.includes('60')), skipped)
// Ambiguïté : deux variantes DDM sur le même fournisseur → rejetées
const amb = resolveVariantPriceUpdates(groups, supplier, [
  { ddm: '16 Go', fournisseur: '16G', confiance: 95 },
  { ddm: '32 Go', fournisseur: '16G', confiance: 90 },
])
check('ambigu → 0 update', amb.updates.length === 0, amb)
check('ambigu → skipped', amb.skipped.length >= 2, amb.skipped)

if (failures) { console.error(`\n${failures} échec(s)`); process.exit(1) }
console.log('\nTous les tests passent.')
