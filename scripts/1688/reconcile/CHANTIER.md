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

- [x] Prototype upload image-search 1688 (1 produit, preuve mécanique) —
  `npm run reconcile:1688:image -- <image> [--expect-offer <id>]`. Mécanique validée :
  `<input type=file id="img-search-upload">` puis clic explicite sur « 搜索图片 » ;
  extraction DOM de 60 cartes (`data-aplus-report` → `object_id`, prix, MOQ, vendeur,
  score). Preuve du 03/12/2026 : `produit-1.jpg` → imageId `1750508902060110221`,
  offre exacte `1099427068870` trouvée au rang 1.
- [x] Échantillon 5 produits : extraction + matching visuel + rapport qualité —
  `npm run reconcile:1688:sample -- --limit 5 --out data/scrape-1688/reconcile-sample/validation-5`.
  Résultat du 03/12/2026 : 5/5 recherches réussies, 60 candidats extraits par produit,
  rapport dans `data/scrape-1688/reconcile-sample/validation-5/sample-report.md`.
  Enseignements : le tri par score visuel est indispensable (le meilleur candidat peut être
  au rang 24/31 et non dans les 20 premiers) mais insuffisant — Raspberry Pi remonte un
  accessoire à ¥15 et Modbus un PLC à ¥3006. Le prix carte est un prix minimum de variante :
  la fiche doit être ouverte avant application. Extraction fiche complétée côté
  `extension/content.js` pour le nouveau DOM 1688 (titre `.module-od-title`, prix `¥ 47 . 20`) ;
  reste à fiabiliser la galerie complète et les paliers.
- [x] Validation LLM de l'équivalence (prototype validé le 04/12/2026) —
  `npm run reconcile:1688:validate -- [--top 5] [--ids a,b]`. Transport : `POST /api/admin/agent`
  sur ddm.sn avec le cookie admin du Chrome debug — **aucune clé locale requise**, la gateway
  serveur (deepseek → qwencloud) exécute ; le modèle réellement utilisé était `qwen-flash`
  (vérifier si DeepSeek est bien configuré en prod, sinon la priorité ne s'applique pas).
  Résultat 5 produits : **4/5 avec candidat validé, 0 erreur**, et surtout la discrimination
  est spec-aware, au-delà du score visuel :
  - powerbank : `meme_modele` 95 % à ¥47 ; la variante **20000mAh rejetée** (visuel 0.98 !) ;
  - Raspberry Pi : **aucun valide** — les 5 chargeurs PD visuellement proches tous rejetés ;
  - Modbus : PLC et modules IO rejetés 88-95 %, seul un module Profinet en `meme_type` 75 %
    — exactement le genre de cas qui doit remonter à l'HITL, jamais appliqué automatiquement ;
  - poignée et extension PoE : `meme_modele` 95 %, les variantes 4 ports/3 pièces écartées.
  Rapport : `data/scrape-1688/reconcile-sample/validation-5/validation-report.md`.
  **Règle pipeline qui en découle** : seul `meme_modele` à confiance ≥ 80 est proposé à
  validation admin ; `meme_type` = revue manuelle renforcée ; `different` = exclu.
  Limite du prototype : l'agent ReAct ajoute une enveloppe JSON et peut consommer des
  itérations outils — pour le traitement en lot, créer une route dédiée
  `/api/admin/reconcile-1688/validate` (prompt validé ici, à réutiliser tel quel) qui
  appelle `qwenChat` directement, avec la page HITL.
  Avant tout passage à l'échelle, confirmer aussi le filtre exact : l'API catalogue interrogeait
  952 produits dans l'environnement de test, pas seulement les 334 Alibaba + 40 AliExpress attendus.
- [x] Page admin de réconciliation HITL (04/12/2026) — `/admin/reconciliation` :
  modèle `ReconcileRun` (entrées + candidats verdictés embarqués), API
  `/api/admin/reconcile-1688` (GET liste/détail, POST upload/apply, PATCH décision),
  entrée « Réconciliation 1688 » dans le menu Sourcing & Import. L'application
  forwarde vers `PATCH /api/products` (recalcul pricing existant réutilisé) avec
  `sourcing.platform='1688'`, `inlandTransportCny: 0` — prix domestique, pas de
  majoration 15 ¥/article. `validate.js` verse automatiquement le run après validation
  (`--no-upload` pour désactiver) — **nécessite le déploiement de la route en prod**.
  Limites connues : le prix carte reste le minimum variante (le lien fiche 1688 est
  dans la page pour vérification) ; pas encore d'application en lot.
- [x] Batch 20 produits (accessoires tech + industriel, 04/12/2026) — extraction
  20/20, validation 18/20 avec candidat valide, 0 erreur. Raspberry Pi 5 rejeté une
  seconde fois (accessoires), passerelle Modbus en `meme_type` 65 % (à revoir),
  onduleur en `meme_type` 85 % — les cas douteux restent bien en dessous de
  `meme_modele`. Rapport : `data/scrape-1688/reconcile-sample/batch-20/validation-report.md`.
- [x] Ouverture des fiches 1688 pour prix de variante exact (04/12/2026) —
  `enrich.js` : 18/18 fiches enrichies, 0 erreur. Preuve d'utilité immédiate :
  plusieurs prix carte étaient des variantes-leurre (câble ¥1 → vrai ¥6-8.1,
  batterie mini ¥11.5 → ¥14.5-16.5, écouteurs ¥6.5 → ¥8-10). L'application prend
  le minimum conservateur des variantes (`variantMin`) ; la page admin affiche
  la plage + alerte « prix carte leurre ». Limite : `meme_type` exact de la variante
  vendue reste un jugement humain (ex. capacité de la clé USB ¥14.8-193.9).
  Galerie images de l'extracteur toujours à fiabiliser.
- [x] Versement batch-20 en prod (04/12/2026) — run visible dans `/admin/reconciliation`,
  100 verdicts + 18 détails variantes. `validate.js --upload-only` verse un rapport
  existant sans rejouer le LLM. Action `delete` sur l'API pour retirer un run.
- [x] Prix par variante + repricing volume à l'application (08/12/2026) —
  `src/lib/reconcile/reprice.ts`, câblé dans la route d'apply :
  (a) paliers quantité et b2bPrice, stockés en absolu, sont RESCALÉS du ratio
  coût nouveau/ancien (sauf produit ancré marché, dont le prix unitaire est
  invariant) — la dégression volume reste cohérente après baisse du prix source ;
  (b) `offerDetail.variantPrices` est désormais persisté dans le run (schéma +
  validate.js) et mappé par LLM sur les variantes DDM à l'application — matches
  1:1 à confiance ≥ 80 seulement, priceFCFA effacé pour que price1688 × taux ×
  marge pilote (computeEffectivePricing met déjà paliers/wholesale à l'échelle
  du prix variante). Ambigu → prix produit conservé, tracé dans sourcing.notes.
  Limite : les runs versés avant ce correctif ne portent pas variantPrices —
  mapping silencieusement sauté pour eux (re-versement possible via re-enrich).
- [x] Traitement en lot automatisé (08/12/2026) — `npm run reconcile:1688:auto`
  (`scripts/1688/reconcile/auto.js`). Enchaîne sample → validate → enrich par chunks
  de 10 et verse chaque chunk dans /admin/reconciliation — la décision reste HITL,
  aucun prix n'est touché par le script. Mesure réelle en prod : **562 éligibles**
  (523 alibaba + 39 aliexpress avec image) — la note « 952 vs 334+40 » était simple
  lecture du total catalogue, le filtre est correct.
  - Reprise : `state.json` mémorise les produits versés ; ceux déjà présents dans un
    run admin sont exclus aussi (GET ?include=productIds, repli détail run par run sur
    ancien serveur) — relancer la commande continue où ça s'est arrêté, `--force` retraite.
  - Sécurités : arrêt net après 3 recherches en échec OU 4 recherches vides d'affilée,
    vérification de la session 1688 au démarrage (cookie2), tentatives des séries
    infrastructurales remboursées. Budget 2 tentatives/produit hors `uploaded`.
  - Transport LLM : route dédiée `POST /api/admin/reconcile-1688/validate` (qwenChat
    direct, prompt validé porté dans src/lib/reconcile/verdicts.ts, 1 relance JSON) ;
    tant qu'elle n'est pas déployée, repli automatique sur /api/admin/agent cadencé
    à 32 s (aiRateLimiter 30/15 min — le prototype à 20 passait, le lot non). Sonde
    GET : 404 = non déployée, le POST vers une route absente rend 403 (middleware).
  - Test e2e du 08/12 : 5 protections d'écran, pipeline nominal (60 candidats/produit,
    verdicts discriminant — ¥1 variante-leurre bien classée meme_type).
  - ENSEIGNEMENT SESSION : une session 1688 morte rend des recherches vides
    SILENCIEUSES (0 candidats, pas d'erreur) — d'où compteur dédié. Le contrôle
    anti-bot peut invalider la session en plein volume : en cas d'escalade, scan QR
    (app 1688/Taobao) pour reconnecter — le widget mot de passe boucle.
- Correctif captcha (08/12) : la redirection /punish est DIFFÉRÉE après domcontentloaded
  — l'ancien waitOutCaptcha (titre seul, instantané) la ratait. Helpers centralisés dans
  lib/cdp.js : isCaptchaPage (titre+URL), waitOutCaptcha (stabilité 2,5 s),
  waitForSelectorDespiteCaptcha (le temps captcha ne consomme pas le budget d'attente).
- [ ] Lancer le lot complet (~528 produits hors runs existants) UN JOUR CREUX —
  éviter de multiplier les recherches image juste après une escalade anti-bot.
