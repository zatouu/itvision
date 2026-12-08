# Règles du dépôt — à lire avant toute modification

Ce dépôt héberge **3 produits** partageant un backend Next.js + MongoDB :
- **corporate** — IT Vision B2B (portail-entreprise, interventions, contrats, admin)
- **market** — DDM+ marketplace import Chine (`ddm.sn`, accueil à la racine)
- **xeuy** — app mobile de mise en relation de services (consumer+provider, fusion prévue en dernier sur branche dédiée)

## Frontière contractuelle

`src/lib/domains.ts` est la **source unique de vérité** : chaque page, API et modèle y est classé par domaine. Le middleware (`src/lib/middleware/routes.ts`) en dérive — ne plus éditer de listes de routes à la main.

## Règles obligatoires

1. **Un agent = un domaine.** Ne jamais importer un modèle d'un autre domaine dans une route (sauf modèles `shared`, et routes `admin`/`shared` transversales). Vérifier : `npm run test:boundaries`.
2. **Toute nouvelle route ou modèle** doit être déclaré dans `src/lib/domains.ts`, sinon `npm run test:domains` échoue.
3. **Pas de code mort** : ne pas garder de page/composant orphelin « au cas où ». Marquer `deprecated` dans le registre, supprimer.
4. **Responsivité globale** : tout composant nouveau ou modifié doit être responsive (mobile → desktop), sans exception. Pas de vue desktop-only ni de doublon mobile.
   **Saisies** : champ numérique = `NumInput` (`@/components/ui/NumInput`), jamais `<input type="number">` + `Number(e.target.value) || défaut` (le 0 ne s'efface plus). Les défauts s'appliquent à l'enregistrement, pas à la frappe. Ne jamais définir un composant qui rend un `<input>` à l'intérieur d'un autre composant (remonté à chaque frappe → perte de focus) ni transformer le texte pendant la frappe (trim, majuscules : à la validation).
5. **Interactions inter-domaines** via événements (`<domaine>:<entité>:<action>`) ou `/api/internal/*` — jamais par import direct.
6. **Socket.io** : tout nouvel événement doit être namespacé (`corp:`, `mkt:`, `xeuy:`) — voir `src/lib/socket-events.ts`. Ne pas renommer les events legacy tant que les apps déployées les utilisent.
7. **Auth** : `verifyAuthServer()` seul helper côté API ; le scoping par profil (`companyClientId`, `providerProfileId`...) prime sur le rôle global.
8. **Portail entreprise — capacités, pas de rôle en dur.** L'accès aux actions B2B est dérivé de `companyCapabilities()` (`src/lib/domain-access.ts`) = `User.companyRole` ∩ `Client.permissions`. Côté API : `requireCompanyCapability(access, '<cap>')` après `requireDomainAccess(request, 'corporate')`. Côté page : `sessionCan(session, '<cap>')` (`getEnterpriseSession`). Ne jamais tester `companyRole` à la main.
9. **Avant de merger** : `npm run test:domains` + `npm run test:boundaries` + `npm run test:capabilities` + `npm run test:e2e` sur les domaines touchés.

## Commandes utiles

```bash
npm run test:domains        # cohérence du registre de domaines
npm run test:boundaries     # rapport violations cross-domaine (-- : --strict pour CI)
npm run test:capabilities   # règles companyRole ∩ Client.permissions (portail entreprise)
npm run test:e2e            # filet de non-régression Playwright
npm run type-check          # tsc --noEmit (0 erreur attendu avant merge)
```

### Tests E2E — piège d'environnement

`tests/helpers/db.ts` charge `.env` (pas `.env.local`) : sans `MONGODB_URI`, les
helpers se connectent à `localhost:27017` (auth requise) alors que l'app locale
tourne sur le conteneur dev `27018`. Lancer les specs avec l'URI explicite :

```bash
# Mongo dev (docker) sur 27018 — même base que le serveur Next lancé par Playwright
MONGODB_URI=mongodb://localhost:27018/itvision npx playwright test tests/marketplace --project=chromium
```

Le filet marketplace vit dans `tests/marketplace/` :
`guest-session` (anti-account-takeover), `moq` (lot minimum), `group-join-atomicity`,
`vendor-payout-atomicity`, `guest-checkout-flow` (commande invité → suivi par token),
`accounting-entry` (numérotation des écritures comptables).

Le filet corporate vit dans `tests/corporate/` :
`capabilities` (viewer ≠ owner : devis/interventions/tickets/fiche société, interrupteurs
`Client.permissions`, partage des tickets entre membres) et `sourcing` (chaîne
portail → `/api/internal/market/sourcing-request` → `AgentJob sourcing_request`).
Le serveur de test reçoit `CRON_SECRET=e2e-cron-secret` via `playwright.config.ts`
(indispensable pour les appels `/api/internal/*`).
`project-team` couvre l'équipe terrain des projets (affectation, portail tech, droits
membre/responsable/admin, journal de chantier, publication client).
`acceptance-reports` couvre les PV de réception (scoping société portail, notes internes
jamais exposées, capacités de l'accusé, idempotence acknowledge, contestation).

## PV de réception (corporate)

Modèle `AcceptanceReport`, numérotation `PVR-YYYY-NNNN` (`nextAcceptanceNumero` dans
`src/lib/finance/billing.ts`). Admin `/admin/receptions` + onglets Réception/Interventions/
Rapports de la fiche projet ; portail entreprise `/portail-entreprise/receptions`.
Règles métier : transitions serveur strictes (draft→responded→lifting→definitive, archivable
à tout moment) ; les réserves **hors périmètre** ne bloquent pas la réception définitive
(`reserveStats` expose `blocking*` séparément) ; publication exige une liaison client valide ;
l'accusé client est une première réponse atomique et opposable (une seule décision, acteur +
IP + user-agent tracés) ; `notes` internes jamais exposées au client ; pièces jointes visibles
au portail seulement si `clientVisible` coché (les URLs `/api/uploads/documents` restent
publiques par conception existante — ne pas y stocker de pièce sensible non diffusable).

### Poste Windows avec `node_modules` Linux (D:\itvision)

Les `node_modules` sont installés pour Linux (esbuild `linux-x64`) : `npm run test:*` /
`tsx` échouent sous Windows. Lancer les scripts via WSL (distribution par défaut, Node 20) :
`wsl -e sh -c "cd /mnt/d/itvision && node node_modules/tsx/dist/cli.mjs scripts/validate-domains.ts"`.
`tsc` marche sous Windows : `node node_modules/typescript/bin/tsc --noEmit`.
E2E : démarrer `next dev` dans WSL (`MONGODB_URI=mongodb://127.0.0.1:27018/itvision`, ~75 s
de démarrage, compilation à froid lente sur `/mnt/d`) puis lancer Playwright avec `--timeout=180000`.
`tests/maintenance/flow.spec.ts` échoue déjà sur HEAD (texte « Portail Technicien » absent du
portail tech → redémarrage du worker → perte de `interventionId` en cascade).

## Projets corporate — équipe terrain

Règle unique : `src/lib/projects/team.ts` (`resolveProjectActor`, `assertProjectRead`,
`canManageProject`, `canAdvanceTask`). Admin = tous les droits, avec ou sans équipe (il peut
consigner au journal pour le compte d'un technicien). Responsable (`leadTechnicianId`) = organise
toutes les tâches. Membre (`technicianIds`) = fait avancer ses tâches et les tâches libres (qu'il prend).
Toute écriture tâches/jalons/journal passe par `mutateProject()` (`src/lib/projects/tasks.ts`,
verrou optimiste `tasksVersion`, progression + jalons recalculés). `Project.assignedTo` est
déprécié (`npm run migrate:project-team:dry`).

## Migrations de données

Toujours additives et idempotentes, avec un mode `--dry-run` :

```bash
npm run migrate:ticket-company:dry   # Ticket.clientCompanyId (tickets portail legacy)
npm run migrate:user-profiles:dry    # profils par domaine
npm run migrate:project-team:dry     # Project.assignedTo → technicianIds / tasks.assigneeId
```

## IA — gateway unique et agents corporate

Toute la couche LLM passe par `src/lib/ai/gateway.ts` (ordre : **DeepSeek** →
QwenCloud → Ollama). Ne pas rappeler un fournisseur en direct depuis un module
métier : utiliser `qwenChat`/`qwenVision` (déjà branchés sur le gateway) ou
`agentModelConfig()` pour LangChain.

```bash
# Texte (jugement, rédaction) — DeepSeek en priorité
DEEPSEEK_API_KEY=...            # active DeepSeek (OpenAI-compatible)
DEEPSEEK_BASE_URL=https://api.deepseek.com/v1
DEEPSEEK_MODEL=...              # id exact du modèle à confirmer avec l'offre en vigueur
LLM_TEXT_PROVIDER=deepseek      # force un fournisseur (deepseek|qwencloud|ollama)
LLM_VISION_PROVIDER=qwencloud   # vision : Qwen-VL puis Ollama (llava)
```

Agents corporate (mêmes règles HITL que les agents market) :

| Job | Déclencheur | Niveau |
|---|---|---|
| `quote_draft` | rapport validé (`/api/admin/reports/validate`) | HITL → AdminQuote `draft` |
| `contract_renewal` | cron `corporate-agents` (lundi 7h) | HITL → devis de renouvellement |
| `client_digest` | cron `corporate-agents` | autonome (notif owner/admin) |

Déclenchement manuel : `POST /api/cron/maintenance { job: 'corporate-agents' }`
(header `x-cron-secret`). Les décisions s'instruisent dans `/admin/copilot`.


## Pipeline 1688 → DDM (scraping CDP automatisé)

`npm run scrape:1688 -- <shopUrl|urls.txt> [--limit N] [--no-import] [--include-review] [--out dir]`
(`scripts/1688/pipeline.js`). Prérequis : Chrome lancé avec `--remote-debugging-port=9222`
(profil dédié), connecté à 1688.com **et** à ddm.sn/admin (le cookie `auth-token` du même
Chrome sert à l'import — aucun secret à copier).

- **Extraction** : injection de `extension/content.js` dans la page réelle puis
  `window.itVisionScrape()` — un seul extracteur pour l'extension et le pipeline.
- **Listing boutique** : parcours récursif des shadow roots (les listes 1688 sont en web
  components) + snowball des recommandations des offres vedettes.
- **Mapping** : `scripts/1688/lib/transform.js` porte `transformProductForSmartApi` de
  l'extension — toute évolution du contrat smart-import doit être reportée dans les deux.
- **Filtres** (`lib/filter.js`) : normes électriques — 澳规/英规/美规 rejetées sauf si des
  variantes 欧规/万用 coexistent (statut « à revoir ») ; marques connues = contrefaçon, rejetées.
- **Import** : lots de 10 vers `/api/admin/products/smart-import` (brouillons, dédoublonnage
  et tarification côté serveur). Reprise possible : les offres déjà scrapées dans le dossier
  `--out` ne sont pas re-téléchargées ; sortie dans `data/scrape-1688/` (ignoré par git).
- **Anti-blocage** : délais aléatoires 2-4 s entre pages, scraping séquentiel ; n'ouvrir le port
  9222 que pendant le scraping (tout programme local peut piloter la session).

## Catalogue B2B — règle métier

`src/lib/market/corporate-catalog.ts` est la source unique : le catalogue
corporate (vitrine + API + futur portail) **n'expose que les produits IT Vision**.
Un produit de vendeur tiers (`shopId`) est exclu, même taggé `corporateVisible`
— ne pas contourner ce filtre, c'est une règle commerciale, pas technique.

## Médias produit (photos et vidéos)

`gallery` et `descriptionImages` contiennent des photos **et** des vidéos (MP4/WebM
téléversées, vidéos fournisseur 1688/AliExpress/Alibaba, liens YouTube). Toujours
passer par `@/lib/media` (`isVideoUrl`, `firstImage`, `isDisplayableMediaUrl`) :
une vidéo ne s'affiche jamais en `<img>`, la vignette produit reste une photo, et
les médias rapatriés en chemin relatif (`/api/uploads/…`) sont valides. La CSP
autorise `media-src https:` et les iframes `youtube-nocookie.com`.

## Prix des produits importés

`price1688` est **toujours en yuans, transport Chine inclus** : le prix de vente
relevé (CNY sur 1688, USD/EUR/FCFA… sur AliExpress/Alibaba) est converti en ¥ via
`sourceCurrencyRates` puis majoré de `CHINA_INLAND_TRANSPORT_CNY` (15 ¥ par défaut,
`src/lib/pricing/constants.ts`). Utiliser `importSourcePrice()` / `toCny()`
(`src/lib/market/catalog-import.ts`) ; le prix d'origine est tracé dans
`sourcing.sourcePrice` / `sourcing.sourceCurrency` / `sourcing.inlandTransportCny`.

- **Prix de référence marché Sénégal** (`Product.marketPriceFcfa` + source, fiche admin → Tarification) :
  dès qu'il est renseigné, le prix à l'unité est calé dessus à l'enregistrement — le client paie, frais et
  transport compris, marché × (1 − `marketUnitDiscountPercent`, Admin → Tarifs, 10 % par défaut) ; prix
  public et marge sont recalculés (`src/lib/market/market-anchor.ts`, appelé par `/api/products`).
  Il prime aussi sur les relevés d'une grille usine à la réimport. Transport de référence du calcul :
  aérien 15 j ; la marge produit ne dépend pas du transport choisi (refacturé à part). La fiche DDM
  affiche en plus le total « ≈ livré à Dakar (aérien) — maritime moins cher ».
- **Corporate = produit + prix de vente corporate, jamais de sourcing** : la vitrine et l'API
  (`corporateSalePrice`, `market-anchor.ts`) affichent un prix unique qui ne descend jamais sous le
  prix DDM livré à Dakar (les `b2bPrice` calculés hors transport à l'import ne cassent rien) ; la
  négociation propre reste l'affaire des devis. Taglines, descriptions, caractéristiques et catégories
  sont expurgées de toute mention du sourcing (`corporateTagline/Description/Features/Category`,
  `corporate-catalog.ts` : plateformes 1688/Taobao/AliExpress/Alibaba, « sourcé », « Import Chine »…).
- **Lot minimum des petits imports** (`importMinOrderQty`, `catalog-import.ts`) : prix < 1 000 F →
  50 pièces (accessoire très faible coût, clientèle revendeur), < 3 000 F → 10, < 10 000 F → 5 —
  la vente d'une seule pièce ne vaut pas l'effort logistique ; le MOQ fournisseur prime.
  Appliqué à la création (smart-import, agents). **Lot minimum souple** : sous le lot, la commande
  n'est plus bloquée — des frais petit lot (`smallLotFeeFcfa`, une fois par commande) s'appliquent,
  offerts dès `smallLotExemptionFcfa` d'articles (Admin → Tarifs) ; calcul unique dans
  `quoteCart` (devis = facturation), tracé dans `fees.smallLotFee` de la commande.
- **Marge à l'unité** (`importUnitMarginFloor` dans `src/lib/pricing/constants.ts`) : tout import
  sans relevé de marché garde une marge plancher dégressive — 100 % sous 5 000 F de coût, 75 % sous
  30 000 F, 50 % au-delà — pour que la vente d'une seule pièce finance la logistique. Un
  `marginRate` explicite prime ; `SOURCING_MARGIN_RATE` ne peut que relever le plancher.

## Grilles de fournisseurs directs (usines)

Grille reçue (PDF/Excel) → `src/lib/market/supplier-pricelists/<fournisseur>.ts` (familles + variantes
`[libellé, ¥, MOQ, image]`) + `<fournisseur>-market.ts` (prix de détail relevés à Dakar, questions à l'usine),
déclarée dans `index.ts` ; images dans `public/images/suppliers/<fournisseur>/`. Import : page
**/admin/fournisseurs** (aperçu, cases à cocher, bouton « Appliquer en base », ADMIN seulement) ou
`npm run import:zhilian:dry` / `npm run import:zhilian`. Tests : `npm run test:supplier-pricelist`.

- **Prix calé sur Dakar** (`pricing-rules.ts`) : le prix catalogue est ancré sur l'achat à l'unité
  = −10 % vs Dakar (la marge unitaire finance la logistique, plafond 800 % — garde-fou, le prix paye reste cale a -10 % du marche) ; paliers dégressifs :
  lot minimum −20 %, jusqu'à −35 % au gros volume ; marge produit ≥ 15 %.
  Produits de forte valeur (marché ≥ 30 000 F) : remises de palier compressées — le palier le
  plus profond ne descend pas sous 85 % du prix unitaire (`maxTierDropVsUnit`), pour rester
  attractif en valeur absolue sans cannibaliser les devis B2B corporate. Sans relevé : famille
  comparable (`marketLike`) sinon 1er quartile des marges relevées.
  Le calcul reproduit `cart-calculator` (vérifié contre `/api/pricing/quote`).
- **Lot minimum** (`min-order.ts`) : ligne ≥ 10 000 F, MOQ usine / 10 acheteurs, articles ≥ 5 kg en maritime.
- Clé `sourcing.platform='factory'` + `sourcing.externalId='<grille>:<famille>'` (idempotent) ; EXW →
  `inlandTransportCny: 0` ; `sellerName` = DDM (jamais le nom de l'usine) ; brouillon sauf « Publier ».
  Une ré-importation ne touche que prix, paliers, lot minimum, MOQ et variantes. Exclure les marques (contrefaçon).

## SEO — deux sites, deux identités

`itvisionplus.sn` (B2B sécurité électronique) et `ddm.sn` (import Chine grand
public) sont servis par la même app mais ne doivent jamais se mélanger : ni
marque, ni JSON-LD, ni mots-clés de l'un chez l'autre.

- `robots.txt`, `sitemap.xml` et `/opengraph-image` dépendent de l'hôte
  (`isMarketHost`) ; le sitemap est généré à la requête (Mongo absent au build).
- Métadonnées d'une page publique : `corporatePage()` / `pageMetadata()`
  (`src/lib/seo.ts`) — titre, description, canonical et Open Graph complets.
  **Jamais de `canonical` dans un layout** (il serait hérité par toutes les pages).
- Un seul `<h1>` par page ; les liens vers les fiches produit sont de vrais `href`.
- Pages vitrines DDM (accueil, catalogue) : pré-rendues côté serveur via
  `src/lib/market/storefront-ssr.ts` (données mappées une seule fois côté serveur).
- `www.` → domaine nu (301, middleware) ; http → https est géré par nginx.

## Mobile Xeuy (`mobile/app`) — build & OTA

- Branches : `feat/mobile-fusion` (Expo SDK 51, runtime `1.0.0`, APK ≤ 56) et
  `chore/upgrade-sdk-57` (SDK 57 / RN 0.86 / API 36, runtime `2.0.0`). On développe
  sur `feat/mobile-fusion` puis on merge dans `chore/upgrade-sdk-57`.
- Les `node_modules` diffèrent entre branches : `npm ci` dans `mobile/app` après
  chaque bascule, sinon `tsc`/`eas` échouent.
- Vérifs : `npx tsc --noEmit`, `npx jest --silent` (68 tests), `npx expo-doctor` (SDK 57).
- OTA SDK 51 : `npm run ota -- "message"` depuis `mobile/app` (script `scripts/ota.js`).
  Source de vérité des clés : les **variables EAS** (environnement `production`, une seule fois) :
  `npx eas env:set --name EXPO_PUBLIC_GOOGLE_MAPS_API_KEY --value ... --environment production --visibility sensitive`
  (idem `EXPO_PUBLIC_API_BASE_URL`, `EXPO_PUBLIC_SENTRY_DSN`). Le script lit `eas env:list` et publie
  avec `--environment production` ; les builds (`eas.json` → `"environment": "production"`)
  utilisent les mêmes valeurs. À défaut, il retombe sur `.env` (modèle `.env.example`) + le profil
  du canal, et refuse de publier si `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` manque ou si ec2 vise localhost
  (`eas update` n'applique pas le bloc `env` d'eas.json). `OTA_DRY_RUN=1` pour tester.
- Itinéraires (`/api/services/route`) : Google Directions si `GOOGLE_MAPS_API_KEY` est défini côté
  serveur (secret GitHub → `.env.ec2`), sinon repli automatique OSRM (`OSRM_URL` surchargeable).
- Icône, splash natif et couleurs Android (`app.json`) : changement natif → nouveau build APK
  (un OTA ne les modifie pas).
- OTA SDK 57 : `--environment preview` est obligatoire, **et il faut charger `.env`**
  (`set -a && . ./.env && set +a`), sinon le bundle part sans
  `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` (carte grise). Vérifier avec `grep -c -a AIzaSy`
  sur le `.hbc` de `dist/`.
- Build APK de test : `npx eas build --platform android --profile ec2 --non-interactive --no-wait`.
  Le profil garde `SENTRY_DISABLE_AUTO_UPLOAD=true` tant que l'organisation Sentry
  n'est pas configurée (sinon le build échoue à l'upload des sourcemaps).
- Les logs de build EAS sont compressés en Brotli (`zlib.brotliDecompressSync`).

## Documents de référence

- `PLAN_ARCHITECTURE_3_DOMAINES.md` — cartographie et feuille de route
- `AUDIT_GLOBAL_SORTIE_MONOLITHE.md` — stratégie de sortie du monolithe
