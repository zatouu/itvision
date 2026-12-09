/**
 * Simulation Monte Carlo — rentabilité DDM à 12,5 % de prise (frais service 10 % + assurance 2,5 %),
 * prix bas / fort volume. 90 jours, N tirages par scénario de croissance.
 *
 * Hypothèses explicites (modifie-les pour tester ta propre lecture) :
 *  - le client paie le transport au prix coûtant : ni marge ni coût pour DDM sur le fret ;
 *  - l'assurance est auto-assurée : une partie des sinistres (casse, perte) est remboursée — taux de sinistralité ;
 *  - les frais de paiement mobile money sont à la charge de DDM (~1,5 % du total encaissé) ;
 *  - pas de loyer ni salarié : la structure est lean, les coûts fixes sont l'infra et les outils.
 * Usage : node scripts/simulate-benefices.js
 */

// ─── Paramètres métier (FCFA) ────────────────────────────────────────────────
const P = {
  jours: 90,
  tirages: 2000,

  // Prise DDM sur la valeur marchandise
  tauxFraisService: 0.10,     // palier standard < 500 000 F
  tauxAssurance: 0.025,       // encaissée mais auto-assurée (sinistres à déduire)

  // Coûts variables
  tauxFraisPaiement: 0.015,   // Wave/OM moyen, sur la valeur marchandise encaissée
  tauxSinistralite: 0.02,     // part de la valeur marchandise remboursée/réexpédiée (casse, perte, litiges)
  coutFixeParCommande: 150,   // emballage, paperasse, petites mains ponctuelles

  // Frais petit lot : encaissé sur une partie des commandes (nouveau mécanisme)
  partCommandesPetitLot: 0.25,
  fraisPetitLot: 1000,

  // Coûts fixes mensuels
  fixeMensuel: {
    infra: 20_000,       // serveur, domaines, outils
    llm: 8_000,          // agents IA, validation réconciliation
    marketing: 30_000,   // même si le bouche-à-oreille domine, un minimum de visibilité
    divers: 10_000,      // déplacements fournisseurs, communications
  },
  // Coût du temps du propriétaire — affiché à part, pas déduit du bénéfice principal :
  // c'est toi qui décides ce que vaut ton heure.
  heuresParCommande: 0.35, // commande → suivi → remise : ~20 min en moyenne lissée

  // Marge produit additionnelle : une partie du volume supporte +10-20 %
  // tout en restant nettement sous le prix du marché sénégalais
  partVolumeMarginee: 0.6,   // 60 % de la valeur vendue porte une marge produit
  margeProduitMoyenne: 0.15, // moyenne de la fourchette 10-20 % sur cette fraction

  // Panier : valeur marchandise (hors transport) — tirage lognormal
  panierMoyen: 22_000,   // lots d'accessoires 15-30k, quelques paniers plus gros
  panierSigma: 0.7,      // dispersion lognormale
}

// Scénarios de croissance du volume (commandes/jour) — le bouche-à-oreille
// démarre lentement puis s'emballe si le prix tient la promesse.
const SCENARIOS = {
  prudent:  { debut: 2,  pic: 8,  inflexion: 45 },
  central:  { debut: 3,  pic: 18, inflexion: 40 },
  viral:    { debut: 4,  pic: 40, inflexion: 35 },
}

// ─── Tirages ─────────────────────────────────────────────────────────────────
function lognormale(moyenne, sigma) {
  // loi lognormale centrée sur la médiane, ajustée pour viser la moyenne demandée
  const mu = Math.log(moyenne) - sigma * sigma / 2 - sigma * sigma / 2
  const u1 = Math.random() || 1e-9
  const u2 = Math.random()
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)
  return Math.exp(mu + sigma * z)
}

function volumeJour(j, sc) {
  // rampe logistique : démarrage lent, inflexion, plateau viral
  const t = j / P.jours
  const rampe = 1 / (1 + Math.exp(-((j - sc.inflexion) / 12)))
  const attendu = sc.debut + (sc.pic - sc.debut) * rampe * (0.4 + 0.6 * t)
  // bruit quotidien ±40 % + dimanches creux
  const bruit = 0.6 + Math.random() * 0.8
  return Math.max(0, Math.round(attendu * bruit))
}

function tirer(sc) {
  let marchandise = 0
  let commandes = 0
  let encaissePetitLot = 0
  for (let j = 0; j < P.jours; j++) {
    const n = volumeJour(j, sc)
    for (let c = 0; c < n; c++) {
      const panier = lognormale(P.panierMoyen, P.panierSigma)
      marchandise += panier
      commandes++
      if (Math.random() < P.partCommandesPetitLot) encaissePetitLot += P.fraisPetitLot
    }
  }

  const brutMargeProduit = marchandise * P.partVolumeMarginee * P.margeProduitMoyenne
  const brutService = marchandise * P.tauxFraisService
  const brutAssurance = marchandise * P.tauxAssurance
  const sinistres = marchandise * P.tauxSinistralite * (0.5 + Math.random()) // variance sinistres
  const paiement = marchandise * P.tauxFraisPaiement
  const variable = commandes * P.coutFixeParCommande
  const fixes = Object.values(P.fixeMensuel).reduce((a, b) => a + b, 0) * (P.jours / 30)

  const recettes = brutService + brutAssurance + encaissePetitLot + brutMargeProduit
  const couts = sinistres + paiement + variable + fixes
  const profit = recettes - couts

  return { marchandise, commandes, recettes, couts, profit, sinistres }
}

function percentile(arr, q) {
  const s = [...arr].sort((a, b) => a - b)
  return s[Math.floor(q * (s.length - 1))]
}

function fmt(n) {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(2)} M`
  return `${Math.round(n / 1000)} k`
}

console.log('Simulation 3 mois — prix source + 12,5 %, structure lean')
console.log('='.repeat(64))
console.log(`Coûts fixes mensuels : ${fmt(Object.values(P.fixeMensuel).reduce((a, b) => a + b, 0))} F  |  panier moyen ~${fmt(P.panierMoyen)} F`)

for (const [nom, sc] of Object.entries(SCENARIOS)) {
  const runs = Array.from({ length: P.tirages }, () => tirer(sc))
  const profits = runs.map(r => r.profit)
  const p10 = percentile(profits, 0.1)
  const p50 = percentile(profits, 0.5)
  const p90 = percentile(profits, 0.9)
  const probaPerte = runs.filter(r => r.profit < 0).length / runs.length
  const moyCommandes = runs.reduce((a, r) => a + r.commandes, 0) / runs.length
  const moyMarchandise = runs.reduce((a, r) => a + r.marchandise, 0) / runs.length
  const profitMoyen = profits.reduce((a, b) => a + b, 0) / profits.length
  const heuresTotal = moyCommandes * P.heuresParCommande

  console.log(`\n── Scénario ${nom} (pic ${sc.pic} cmd/j) ──`)
  console.log(`  commandes/3 mois : ~${Math.round(moyCommandes)}  |  marchandise écoulée : ~${fmt(moyMarchandise)} F`)
  console.log(`  profit p10/p50/p90 : ${fmt(p10)} / ${fmt(p50)} / ${fmt(p90)} F   (moyenne ${fmt(profitMoyen)} F)`)
  console.log(`  probabilité de perte : ${(probaPerte * 100).toFixed(1)} %`)
  console.log(`  temps investi : ~${Math.round(heuresTotal)} h sur 3 mois → profit médian/heure : ${fmt(p50 / Math.max(1, heuresTotal))} F/h`)
}

// Seuil de rentabilité : volume nécessaire pour couvrir les seuls coûts
console.log('\n── Lecture du seuil ──')
const margeNetteParFcf = P.tauxFraisService + P.tauxAssurance - P.tauxSinistralite - P.tauxFraisPaiement + P.partVolumeMarginee * P.margeProduitMoyenne
console.log(`marge nette par franc de marchandise : ${(margeNetteParFcf * 100).toFixed(1)} % (avant coûts fixes)`)
const fixeMensuel = Object.values(P.fixeMensuel).reduce((a, b) => a + b, 0)
const marchandiseBreakEven = fixeMensuel / margeNetteParFcf
const panierNet = P.panierMoyen * margeNetteParFcf + P.partCommandesPetitLot * P.fraisPetitLot - P.coutFixeParCommande
const cmdJourBreakEven = marchandiseBreakEven / P.panierMoyen / 30
console.log(`point mort mensuel : ${fmt(marchandiseBreakEven)} F de marchandise/mois ≈ ${cmdJourBreakEven.toFixed(1)} commandes/jour au panier moyen`)
console.log(`profit net moyen par commande au panier moyen : ${fmt(panierNet)} F`)
