# Chantier market_survey — relevé automatisé des prix du marché sénégalais

Spec de référence, dans l'esprit de `scripts/1688/reconcile/CHANTIER.md`.
Statut : **spécifié, non implémenté** — ne démarrer qu'après validation du propriétaire.

## Pourquoi ce chantier

La réconciliation 1688 compare des prix **chinois** entre eux (Alibaba ↔ 1688) — elle fixe
le prix *source*. Mais `Product.marketPriceFcfa`, l'ancre de toute la tarification, est
censé être le prix **sénégalais** et n'est aujourd'hui alimenté qu'à la main, produit par
produit, dans les fichiers `*-market.ts` des grilles fournisseurs. Sans relevés locaux
frais, la moitié de la machine tarifaire tourne à vide :

- le prix à l'unité ne peut pas se caler à −10 % du marché (`market-anchor.ts`) ;
- les paliers de lot, qui cascadent depuis l'ancre unitaire, restent calculés sur des
  marges planchers théoriques plutôt que sur la réalité de Dakar ;
- la stratégie de discrimination (prix d'appel sur les vitrines, marge là où l'écart
  est grand) n'a pas de carte des écarts pour décider où marger.

**Priorité métier (décision propriétaire)** : le relevé sert *surtout aux achats à
l'unité* — c'est là que l'ancre fixe directement le prix payé — mais il profite aussi
aux ventes en lot, dont les paliers en découlent.

## Ce qui existe déjà (à réutiliser, ne pas reconstruire)

| Existant | Rôle dans le chantier |
|---|---|
| `Product.marketPriceFcfa / marketPriceSource / marketPriceUpdatedAt` | champs cibles — rien à créer côté modèle produit |
| `src/lib/market/market-anchor.ts` | application : dès que `marketPriceFcfa` est posé et le produit enregistré, prix unitaire/paliers recalculés — le chantier n'a qu'à *alimenter*, jamais à recalculer |
| `src/lib/reconcile/verdicts.ts` | taxonomie `meme_modele / meme_type / different` + prompt validé — le même problème sémantique (« verre trempé i13 » vendeur Jiji ↔ « Protection d'écran verre trempé 21D pour iPhone » DDM) |
| ReconcileRun + `/admin/reconciliation` | patron HITL éprouvé : run versé, revue humaine, application explicite — reproduire en `MarketSurveyRun` + `/admin/prix-marche` |
| `scripts/1688/lib/cdp.js` | helpers anti-captcha, pilotage Chrome debug |
| route dédiée `/api/admin/reconcile-1688/validate` | patron de transport LLM économe (qwenChat direct) → `/api/admin/market-survey/validate` |
| `*-market.ts` des grilles fournisseurs | format de relevé validé `{ variant, fcfa, shop, url, kg? }` **et registre de sources déjà exploitées** |
| `data/mots-cles.txt` | taxonomie de mots-clés du catalogue — base de génération des requêtes de recherche |

## Registre de sources

Les relevés manuels existants ont déjà validé ~40 sites marchands sénégalais. Trois
classes de sources, par qualité décroissante du signal :

1. **Sites marchands locaux** (prix réels de transaction, neuf, stock visible) :
   jumia.sn (déjà 10 relevés manuels), businessit.sn, lomultimedia.com, chelectro.com,
   digitalstores.sn, masterofficedeco.sn, dsi.sn, tourecomputer.com, ibt.sn, wazeb.com,
   yuupee.com, kanmaty.com, dooglefi.com, manojia.com, kanje.sn, imtechnology.sn,
   diaytar.com, aot-sn.com, nova.sn, midi.sn, rekfi.com, 2sh.sn…
   La plupart sont des WooCommerce/Shopify — **un extracteur générique couvre l'essentiel**
   (titre `h1`, prix `.price`/`ins`, état du stock), plus un extracteur dédié pour jumia.sn.
2. ~~**Petites annonces** (jiji.sn, coinafrique.com, expat-dakar.com)~~ — **exclues par
   décision propriétaire (08/12/2026)** : prix demandés gonflés pour la négociation,
   mélange neuf/occasion, signal trop bruité pour l'ingénierie qu'il coûte.
3. **Marché physique** (Sandaga, HLM, boutiques de quartier) : le vrai plancher, non
   scrapable. Reste saisi à la main dans les `*-market.ts` — le chantier ne le remplace
   pas, il le complète. Un relevé physique validé prime toujours sur un relevé en ligne.
   **Double rôle** : ces relevés physiques servent aussi de vérité terrain pour calibrer
   le coefficient correcteur (voir ci-dessous).

**Lucidité structurante** : les prix en ligne sénégalais sont un **plafond**, pas le
prix marché. Jumia inclut la commission plateforme ; les boutiques en ligne sont au-dessus
du prix de comptoir. **Décision propriétaire (08/12/2026)** : appliquer un **coefficient
correcteur** pour ramener le plafond en ligne vers une estimation du prix marché réel —
l'ancre se cale sur `prix en ligne × coefficient`, pas sur le prix affiché brut.
Le coefficient n'est pas un chiffre inventé : il est **calibré** sur les paires de relevés
où l'on connaît les deux prix (en ligne ET physique — les `*-market.ts` en contiennent
déjà, ex. « vente IT Vision B2B Dakar »), puis révisé au fil de l'eau. `marketPriceSource`
trace honnêtement la méthode : « jumia.sn × 0,85 », jamais « marché Dakar ».

## Pipeline proposé

Par produit du catalogue (priorité décrite plus bas) :

1. **Génération de requêtes** — depuis le titre DDM + la taxonomie `mots-cles.txt` :
   1-3 requêtes courtes en français de consommateur (« écouteurs bluetooth », pas le
   titre catalogue complet). Le LLM peut aider à la génération, une fois, mise en cache.
2. **Extraction** — recherche sur chaque site du registre (HTTP simple d'abord — la
   plupart sont SSR ; CDP en repli pour les sites protégés) : titre, prix FCFA, URL,
   état stock, vendeur. Cible : 5-10 candidats par site, 2-4 sites interrogés par produit.
   Cadence respectueuse : délais aléatoires, séquentiel — ce sont des petits sites,
   pas de quoi absorber une rafale.
3. **Verdict d'équivalence** — LLM (route dédiée, `verdicts.ts`) produit DDM ↔ annonce :
   même modèle / même type / différent, avec attention spéciale aux capacités/variantes
   (une clé USB 16 Go n'est pas la 128 Go) et à l'occasion déguisée.
4. **Agrégation** — prix proposé = médiane des candidats `meme_modele`, avec :
   - écart-type affiché (une médiane sur des prix qui vont du simple au double est un
     avertissement, pas un chiffre) ;
   - la fourchette basse visible dans la revue — c'est elle qui renseigne la compétitivité ;
   - minimum 2 sources concordantes pour proposer, sinon « insuffisant » sans proposition ;
   - puis application de la chaîne : `médiane + forfait livraison (si < 30 000 F)
     × coefficient correcteur` — les trois étapes affichées séparément dans la revue HITL
     (prix brut, prix livré, prix corrigé proposé).
5. **Versement HITL** — run dans `/admin/prix-marche` : produit, prix actuel, ancre
   actuelle, propositions par source avec liens cliquables, verdicts. Décision humaine :
   valider (éventuellement ajuster le chiffre), rejeter, ou marquer « relevé physique
   nécessaire ». **Jamais d'application automatique.**
6. **Application** — la validation écrit `marketPriceFcfa` + `marketPriceSource` (site)
   + `marketPriceUpdatedAt` via `PATCH /api/products` — `market-anchor.ts` fait le reste,
   comme pour un relevé manuel.

## Règles de qualité (les pièges connus)

- **Occasion** : exclue systématiquement — sur les sites marchands le problème ne se pose
  pas, sur les annonces c'est le filtre n°1.
- **Contrefaçon** : une « boîte airpods à 3 000 F » n'est pas le prix marché des
  écouteurs — le verdict LLM doit traiter la marque comme il traite la capacité.
- **Variantes** : le prix d'une annonce correspond à *une* capacité/taille — la comparaison
  se fait à variante comparable, pas au prix minimal affiché (même leurre que les cartes
  1688, en miroir).
- **Hors stock** : un prix affiché sur un produit indisponible n'est pas un prix marché —
  exclu de la médiane, conservé pour information.
- **Frais de livraison** : `marketPriceFcfa` est un prix *livré* par convention existante ;
  les sites marchands affichent hors livraison. **Décision propriétaire (08/12/2026)** :
  majorer — forfait **+1 500 F pour les articles sous 30 000 F**, négligé au-delà
  (3 % d'un article à 50 000 F = du bruit ; 50-75 % d'un câble à 2 000 F = le prix réel).
  La majoration s'applique *avant* le coefficient correcteur (le coefficient porte sur
  le prix de vente, pas sur la logistique).
- **Fraîcheur** : `marketPriceUpdatedAt` pilote un indicateur d'obsolescence en admin ;
  un relevé de plus de 90 jours se re-propose au scan. Le batch n'est pas one-shot :
  c'est une surveillance périodique.

## Priorisation du scan

1. Produits **vendables à l'unité** (petit MOQ) **sans ancre** — le manque y coûte le
   plus cher (c'est là que se joue l'essentiel de la valeur, décision propriétaire) ;
2. produits à fort potentiel de marge non capturée — écart suspecté entre coût source
   réconcilié et prix affiché (la réconciliation 1688 fournit le coût, le scan fournit
   le plafond : la carte des écarts est le produit stratégique du chantier) ;
3. le reste du catalogue, puis rafraîchissement périodique.

## Phasage

- **Phase 0 — prototype + calibration** : 5 produits à l'unité connus (protections,
  câbles — dont on connaît déjà les prix Dakar manuels pour validation croisée), 2-3
  sites WooCommerce + jumia.sn. Double critère de sortie : (a) les médianes retombent
  à ±20 % des relevés manuels existants — test de vérité du pipeline ; (b) **calibration
  du coefficient correcteur** sur les paires en ligne/physique disponibles dans les
  `*-market.ts` — c'est ici que le coefficient naît, chiffré et documenté, pas avant.
- **Phase 1 — HITL** : modèle `MarketSurveyRun`, page `/admin/prix-marche`, route
  validate dédiée, batch scripté `npm run survey:market` avec reprise (`state.json`,
  même patron que reconcile/auto.js) sur les produits prioritaires.
- **Phase 2 — surveillance** : cron **mensuel** de rafraîchissement (décision
  propriétaire) sur le cœur catalogue, tableau de bord des écarts source/marché
  (input direct de la stratégie de marge), détection des produits dont l'ancre devient
  non compétitive. `marketPriceUpdatedAt` > 90 jours = re-proposition au scan.

## Décisions validées par le propriétaire (08/12/2026)

1. **Livraison** : majorée — forfait +1 500 F sous 30 000 F, négligée au-delà,
   appliquée avant le coefficient correcteur.
2. **Petites annonces** : exclues — prix demandés trop bruités, couverture des sites
   marchands suffisante sur les catégories visées.
3. **Coefficient correcteur** : appliqué — `prix en ligne × coefficient` pour estimer
   le prix marché réel. **Garde-fou impératif** : le coefficient est calibré en phase 0
   sur les paires en ligne/physique réellement observées, jamais fixé à l'intuition ;
   il est révisé à chaque relevé physique ultérieur. En l'absence de calibration
   suffisante (< 5 paires sur la catégorie), le coefficient vaut 1 — plafond conservateur
   — plutôt qu'un chiffre inventé.
4. **Cadence** : mensuelle sur le cœur catalogue, obsolescence à 90 jours.

## Hors périmètre

- Pas de scraping des réseaux sociaux (Instagram/WhatsApp business) — inaccessible
  proprement, signal inexploitable.
- Pas de prix des autres pays — la référence est Dakar, les boutiques en ligne de
  l'intérieur du pays restent un bonus si le registre les connaît.
- Aucune modification automatique de prix, y compris pour rafraîchissement — un prix
  de marché peut bouger pour des raisons temporaires (rupture, promo) ; la décision
  de ré-ancrer reste humaine.
