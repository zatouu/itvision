/**
 * Tests unitaires du lot de réconciliation 1688 — fonctions pures uniquement
 * (pas de navigateur, pas de réseau). Lancer : npm run test:reconcile-auto
 */
import assert from 'node:assert/strict'
import { extractVerdicts, pickValidated, buildValidationPrompt } from '../src/lib/reconcile/verdicts'

/* --------------------------- extraction verdicts --------------------------- */

const clean = '[{"offerId":"1","verdict":"meme_modele","confidence":95,"reason":"memes specs","priceNote":"prix de variante"}]'
const parsed = extractVerdicts(clean)
assert.equal(parsed.length, 1)
assert.equal(parsed[0].offerId, '1')
assert.equal(parsed[0].verdict, 'meme_modele')
assert.equal(parsed[0].confidence, 95)

// Enrobé de markdown ou de texte parasite : l'extraction reste tolérante
const wrapped = 'Voici mon analyse :\n```json\n' + clean + '\n```\nMerci.'
assert.equal(extractVerdicts(wrapped)[0].offerId, '1')

// Verdict hors enum → different (jamais de confiance aveugle), confidence bornée à [0, 100]
const weird = '[{"offerId":"2","verdict":"peut_etre","confidence":140,"reason":"x","priceNote":"y"},{"offerId":"3","verdict":"meme_type","confidence":-5}]'
const weirdParsed = extractVerdicts(weird)
assert.equal(weirdParsed[0].verdict, 'different')
assert.equal(weirdParsed[0].confidence, 100)
assert.equal(weirdParsed[1].confidence, 0)

// Raison et note prix tronquées (injection de texte long)
const longReason = 'x'.repeat(500)
const longParsed = extractVerdicts(`[{"offerId":"4","verdict":"different","confidence":10,"reason":"${longReason}","priceNote":"${longReason}"}]`)
assert.equal(longParsed[0].reason.length, 200)
assert.equal(longParsed[0].priceNote.length, 140)

// Pas de tableau JSON → erreur explicite (la route relance une fois puis 502)
assert.throws(() => extractVerdicts('aucun tableau ici'), /pas de tableau JSON/)
assert.throws(() => extractVerdicts('[]'), /vide/)

/* ------------------------------ pickValidated ------------------------------ */

type CandidateFixture = { offerId: string; validation?: { verdict: 'meme_modele' | 'meme_type' | 'different'; confidence: number; offerId: string; reason: string; priceNote: string } }
const candidates: CandidateFixture[] = [
  { offerId: 'a', validation: { verdict: 'meme_type', confidence: 95, offerId: 'a', reason: '', priceNote: '' } },
  { offerId: 'b', validation: { verdict: 'meme_modele', confidence: 80, offerId: 'b', reason: '', priceNote: '' } },
  { offerId: 'c', validation: { verdict: 'different', confidence: 99, offerId: 'c', reason: '', priceNote: '' } },
]
// meme_modele 80 % prime sur meme_type 95 % — la discrimination d'espèce d'abord
assert.equal(pickValidated(candidates)?.offerId, 'b')
// Sans meme_modele, le meilleur meme_type est proposé (revue manuelle renforcée côté admin)
assert.equal(pickValidated([candidates[0], candidates[2]])?.offerId, 'a')
// Que du different ou pas de verdicts → rien à proposer
assert.equal(pickValidated([candidates[2]]), null)
assert.equal(pickValidated([{ offerId: 'd' } as CandidateFixture]), null)

/* --------------------------- buildValidationPrompt -------------------------- */

const prompt = buildValidationPrompt(
  { name: 'Clé USB 64 Go', platform: 'alibaba', sourceUrl: 'https://alibaba.com/x', price1688: 14.5, priceFcfa: 4500 },
  [
    { offerId: '111', rank: 1, title: 'usb flash', priceCny: 12, moq: 10, salesCount: 300, shopName: 'shop', visualScore: 0.9, excerpt: 'extrait' },
    { offerId: '222', rank: 2, title: 'autre', priceCny: 9 },
  ],
)
assert.ok(prompt.includes('Clé USB 64 Go'), 'le nom produit figure dans le prompt')
assert.ok(prompt.includes('offre 111') && prompt.includes('offre 222'), 'tous les offerId figurent')
assert.ok(prompt.includes('meme_modele'), 'les règles de verdict figurent')
assert.ok(!prompt.includes('tool=null'), "pas d'enveloppe ReAct dans la version route dédiée")

/* ------------------- cohérence repli agent / route dédiée ------------------- */
// Le repli agent ReAct (validate.js) et la route dédiée doivent extraire les
// verdicts à l'identique tant que les deux transports coexistent.

const legacy = require('../scripts/1688/reconcile/validate.js')
const mixed = '[{"offerId":"9","verdict":"meme_type","confidence":73,"reason":"capacite incertaine","priceNote":"variante minimale"}]'
assert.deepEqual(legacy.extractVerdicts(mixed), extractVerdicts(mixed))
assert.throws(() => legacy.extractVerdicts('rien'), /pas de tableau JSON/)

/* ------------------------------ auto.js pur -------------------------------- */

const auto = require('../scripts/1688/reconcile/auto.js')

const fixtures = [
  { _id: 'a1', name: 'A', sourcing: { platform: 'alibaba' }, image: 'https://img/x.jpg' },
  { _id: 'a2', name: 'B', sourcing: { platform: 'aliexpress' }, image: 'https://img/y.jpg' },
  { _id: 'f1', name: 'C', sourcing: { platform: 'factory' }, image: 'https://img/z.jpg' },
  { _id: 'n1', name: 'D', sourcing: { platform: 'alibaba' }, image: 'https://img/v.mp4' }, // vidéo seule → inéligible
  { _id: 'r1', name: 'E', sourcing: { platform: '1688' }, image: 'https://img/w.jpg' },  // déjà réconcilié
  { _id: 's1', name: 'F', image: 'https://img/t.jpg' },                                  // sans plateforme
]
const eligible = auto.selectEligible(fixtures, {})
assert.deepEqual(eligible.map((p: { _id: string }) => p._id), ['a1', 'a2'])
assert.deepEqual(auto.selectEligible(fixtures, { platform: 'alibaba' }).map((p: { _id: string }) => p._id), ['a1'])
// --ids force la sélection, y compris un produit normalement exclu
assert.deepEqual(auto.selectEligible(fixtures, { ids: 'f1,a1' }).map((p: { _id: string }) => p._id), ['f1', 'a1'])

// État de reprise : versé = skip définitif, erreurs réessayées jusqu'à 2 tentatives
assert.equal(auto.stateSkips({ products: { x: { status: 'uploaded', attempts: 1 } } }, 'x'), true)
assert.equal(auto.stateSkips({ products: { x: { status: 'error', attempts: 1 } } }, 'x'), false)
assert.equal(auto.stateSkips({ products: { x: { status: 'error', attempts: 2 } } }, 'x'), true)
assert.equal(auto.stateSkips({ products: {} }, 'x'), false)

// chunkBy : découpe stable, dernier chunk partiel
assert.deepEqual(auto.chunkBy([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]])
assert.deepEqual(auto.chunkBy([], 3), [])

// compactForRoute : excerpt borné, espaces normalisés (payload LLM maîtrisé)
const compact = auto.compactForRoute({ offerId: '7', rank: 3, rawText: 'a'.repeat(600) + '  \n  b' })
assert.equal(compact.offerId, '7')
assert.ok(compact.excerpt.length <= 260)

/* ------------------------- fiabilité prix (enrich) -------------------------- */

const { reliability } = require('../scripts/1688/reconcile/enrich.js')
// Prix carte bien sous le minimum des vraies variantes → leurre détecté
assert.equal(reliability({ priceCny: 1 }, { variantMin: 6, variantMax: 8, pagePrice: 6 }), 'carte_sous_variante')
// Prix carte cohérent, variantes uniformes → fiable
assert.equal(reliability({ priceCny: 8 }, { variantMin: 8, variantMax: 8, variantUniform: true }), 'fiable')
// Fiche illisible → inconnu, jamais fiable par défaut
assert.equal(reliability({ priceCny: 8 }, { error: 'captcha' }), 'inconnu')

console.log('test-reconcile-auto: OK')
