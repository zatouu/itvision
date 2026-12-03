# Chantier réconciliation 1688 + moteur tarifaire — spec de référence

## Décisions métier (validées par le propriétaire)

1. **Les prix DDM s'indexent sur 1688** (prix domestiques chinois), jamais Alibaba.
   Justification : les commerçants sénégalais achètent en Chine au prix domestique
   et beaucoup de clients ont Taobao — un prix basé sur Alibaba rend DDM non compétitif.
2. **Alibaba reste la source de CONTENU** : images, descriptions et détails déjà en
   français. La réconciliation change la source de PRIX, pas le contenu de la fiche.
3. **Transport intérieur Chine** : ~5 ¥ PAR COMMANDE (pas par article — 15 articles
   restent ~5 ¥). Déjà couvert par le taux fixe 100 FCFA/¥ (au-dessus du taux réel).
   Conséquence : ne PAS appliquer la majoration de 15 ¥/article aux prix 1688
   réconciliés — revoir CHINA_INLAND_TRANSPORT_CNY pour ce flux.
4. **Achat réel** : compte acheteur 1688 opérationnel, session Chrome debug (9222)
   connectée — c'est elle qui fait les recherches image.
5. **Validation humaine** : aucune mise à jour de prix sans validation admin (HITL).

## Réconciliation — pipeline à construire

Pour chaque produit `sourcing.platform: 'alibaba'` (334 en prod) ou 'aliexpress' (40) :

1. Recherche par image sur 1688 via CDP — photo produit → moteur visuel 1688.
   INCONNU TECHNIQUE À LEVER EN PREMIER : mécanique d'upload (DOM.setFileInputFiles
   sur la page image-search de 1688, ou endpoint interne). Prototype sur 5 produits
   avant tout traitement en masse.
2. Extraction des offres candidates (titre, prix ¥, MOQ, vendeur) — réutiliser
   lib/extract-offer.js / transform.js si possible.
3. Validation d'équivalence par DeepSeek (gateway src/lib/ai/gateway.ts) :
   même modèle/specs/variante — pas de matching aveugle (photo similaire ≠ même produit).
4. Rapport admin (page /admin) : prix Alibaba actuel / prix 1688 / écart % / liens —
   validation en une case, application en lot.
5. À la validation : sourcing.platform='1688', externalId, URL, price1688 mis à jour,
   pricing recalculé par les règles existantes — contenu français conservé.

## Moteur tarifaire B2C+B2B (chantier suivant — ne pas oublier)

Vision propriétaire : le prix à l'unité est un prix **B2C** (≈ niveau Jumia/marché
Dakar, même non compétitif — un client qui veut une pièce au prix fort n'est pas
bloqué par le MOQ) ; le prix devient **B2B dès 5-10 pièces**.
Exemple : coût 2 500 en Chine → 7 500 à l'unité, 3 800 dès 10 pcs, 3 750 dès 20 pcs.
Un moteur de tarif automatique et intelligent génère les paliers. Vision long terme :
moteurs modulaires/microservices — moteur tarif, moteur réconciliation, moteur simulation.

Existant à respecter : priceTiers, marketPriceFcfa (ancre marché), importUnitMarginFloor
(dégressif 100/75/50 %), importMinOrderQty, maxTierDropVsUnit (85 % pour produits ≥ 30 000 F),
le calcul reproduit cart-calculator et est vérifié contre /api/pricing/quote.

## État d'avancement

- [ ] Prototype upload image-search 1688 (1 produit, preuve mécanique)
- [ ] Échantillon 5 produits : extraction + matching + rapport qualité
- [ ] Validation DeepSeek de l'équivalence
- [ ] Page admin de réconciliation HITL
- [ ] Traitement en lot (chunks prudents — VM 1,8 Go, concurrence limitée)
