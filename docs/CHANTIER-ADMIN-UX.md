# Chantier — Refonte UX admin (drawers latéraux + landing restructurée)

**Statut : noté, à attaquer APRÈS le pipe en cours** (réconciliation 1688, poste-ton-lien, trouvez-moi).
Demande du propriétaire le 04/12/2026 : « je commence à me perdre vraiment dans l'admin avec les
différentes sections corpo, marketplace etc… on l'attaque après ce qui est dans le pipe ».

## Vision (verbatim propriétaire, à respecter)

- « On doit plus avoir des barres latérales qui ouvrent les options. »
- « Quand on est sur la page des produits, au lieu que le clic ouvre toute une nouvelle page,
  cela peut être un truc qui sort de la droite jusqu'au milieu, où l'on peut presque tout faire
  (les dernières UI dev par Claude le font). »
- « Je le veux pour tout l'admin, sauf quand c'est non applicable. »
- « La page d'atterrissage peut être améliorée et sectionnée — pas de carte large et longue inutile. »

## Interprétation à valider au démarrage du chantier

1. **Drawer latéral droit** (panneau coulissant ~50 % de la largeur) pour les fiches de détail :
   produit, commande, client, achat Chine… — on reste sur la liste, le drawer couvre les
   actions courantes (« presque tout faire ») : édition, statuts, prix, notes. Navigation
   clavier/échap, fermeture sans perte du contexte de la liste (scroll, filtres).
2. **Pages complètes conservées** quand non applicable : wizards longs, édition multi-onglets,
   impressions/exports, vues très denses — le drawer n'est pas un dogme.
3. **Landing `/admin` restructurée** : sections compactes par domaine (corporate / market / xeuy /
   transversal), cartes petites et denses, pas de grandes cartes larges peu informatives.
   Le problème remonté est la **navigation/orientation** (où suis-je, quelle section appartient
   à quel domaine) — la landing doit servir de table des matières claire.
4. Point d'attention santé mentale utilisateur : les sections corporate/marketplace/xeuy se
   mélangent aujourd'hui dans la sidebar — le regroupement par domaine doit être explicite.

## Avant d'implémenter — cerner l'existant (exigé par le propriétaire)

- Inventaire des pages `/admin/*` : lesquelles sont liste+détail (drawer OK), lesquelles sont
  des flux complets (page complète) ; prioriser par fréquence d'usage (produits, commandes,
  achats-chine, reconciliation…).
- Comprendre `AdminSidebar.tsx` (regroupement actuel, badges, rôles) et `admin/page.tsx` (landing).
- Regarder les patterns drawers déjà présents dans le code (Xeuy/mobile ? modales larges ?)
  pour réutiliser plutôt qu'inventer ; choix technique : composant Drawer partagé
  (framer-motion est déjà utilisé dans l'admin).
- Lister ce qui doit rester faisable « presque tout » dans un drawer produit : prix, publication,
  stock, images ?, sourcing — mesurer contre les actions réelles de `/admin/produits`.

## Contraintes transverses

- Responsive obligatoire (règle dépôt) : drawer plein écran sur mobile.
- `domains.ts` : aucune nouvelle route attendue (mêmes pages, autre UX), mais vérifier.
- Ne pas casser les liens profonds existants (un état drawer peut être piloté par query param
  ex. `?produit=<id>` pour conserver des URLs partageables).

---

## Phase 1 — shell + hub (branche `feat/admin-hub`, déc. 2026)

**Référence produit** : portail Kairotus (portail.enerticai.com) — hub immersif + espaces,
montré par le propriétaire le 08/12/2026. Décisions actées ce jour :

1. **Hero dégradé pin sobre** — pas de photo plein écran ; panneau vert pin compact.
2. **Plus de sidebar permanente** — tiroir de navigation overlay (hamburger), style Kairotus.
   La navigation musculaire passe par le tiroir filtrable + la palette Ctrl K.
3. **L'ancien dashboard (1067 lignes) est éclaté, pas déplacé tel quel** : les blocs
   corporate (KPIs devis/projets/techniciens/clients, maintenance, renouvellements) partent
   dans `/admin/corporate` (landing de l'espace Corporate) ; le hero, la grille d'actions
   rapides et les stats de pied meurent — le hub les remplace.

Architecture posée :

- `src/lib/admin/nav.ts` — **source unique de navigation** : 6 espaces (Pilotage, Corporate,
  Marketplace, Xeuy Bi, Comptes, Système) avec promesse, teinte, landing. Le tiroir, le hub
  et le fil d'Ariane en dérivent ; le filtrage par rôle reste délégué à `domains.ts`.
- `src/app/api/admin/action-queue` — file d'actions agrégée (copilote, tickets, devis
  brouillons, PV répondus, contrats expirant, commandes payées, garantie prix, réconciliation
  1688, avis, boutiques, versements, KYC), filtrée par rôle staff. Route transversale admin.
- `src/components/admin/shell/` — `AdminShell`, `AdminTopbar` (hamburger, fil d'Ariane,
  horloge Dakar, Ctrl K sur toute la nav), `NavDrawer` (pin sombre, framer-motion).
- `src/components/admin/hub/` — `HubHero` (compact), `ForYouFeed` (lignes denses),
  `EspaceGrid` (cartes compactes — l'exigence « pas de cartes larges inutiles » prime sur
  la grande carte Kairotus).
- Tokens `--adm-*` en fin de `globals.css` (pin, accent, surfaces, easing spring).
- `AdminSidebar.tsx` / `AdminHeader.tsx` supprimés (remplacés, pas de code mort).

**Non traité en phase 1** (à ne pas oublier) :

- `/admin` reste `ADMIN/SUPER_ADMIN` dans `domains.ts` : PRODUCT_MANAGER et ACCOUNTANT ne
  peuvent pas ouvrir le hub alors que leurs sections y sont rattachées. À trancher en phase 2
  (probablement : déclarer `/admin` exact en accès staff élargi sans toucher au préfixe fourre-tout).
- Les drawers de détail (produits, commandes…) — cœur de la vision verbatim — sont la phase 2.
- « Résultats de la semaine » (pill Kairotus) : pas de source de données hebdo existante, à créer.

---

## Analyse de consolidation — ce qui fait le même travail dans des sections lointaines (08/12)

Inventaire des 63 pages `/admin/*` après phase 1. Deux découvertes structurantes :

1. **Un système d'onglets existe déjà** (`src/components/admin/AdminTabs.tsx`) mais il est
   embryonnaire : 4 contextes plats, seulement 5 pages l'utilisent, et il n'est pas aligné
   avec les groupes du tiroir. C'est le bon pattern — il faut le généraliser, pas en inventer un autre.
2. **La plupart des pages sont des coquilles minces** (8 à 45 lignes) autour d'un composant
   autonome (`TreasuryDashboard`, `ExpenseManager`, `InvoiceGenerator`…) — les fusionner en
   onglets d'une même page est peu coûteux : les composants n'ont pas besoin d'être réécrits.

### Doublons déjà supprimés (08/12, commit refonte vue d'ensemble)

- « Grilles fournisseurs » (`/admin/fournisseurs`) était en double dans Marketplace › Produits
  et Marketplace › Sourcing & Import — conservé dans **Sourcing & Import** (chaîne d'import).
- « Paiements » (`/admin/paiements` = **configuration** des moyens de paiement) était rangé dans
  Corporate › Finance — déplacé uniquement dans **Système** (c'est un réglage, pas un flux financier).

### Fusions proposées — à valider avant restructuration

**A. Finance corporate : 7 pages → 1 page « Finance » à onglets.**
Coquilles minces autour de composants autonomes, même réalité (la caisse et la facturation) :
Trésorerie 360° (39 l.), Rapprochement, Dépenses (39 l.), Comptabilité (43 l.) = onglet « Trésorerie » ;
Devis (22 l.) + Factures (8 l.) = onglet « Facturation ». `AdminTabs` reliait déjà Devis/Projets.
Conservation des URLs (`/admin/devis` etc. rendent l'onglet correspondant) pour les liens profonds.

**B. Xeuy Bi : 7 pages plateforme → console à 3-4 onglets.**
`wallets` (150 l.) + `transactions` (198 l.) + `remboursements` (209 l.) sont la même réalité
(points des utilisateurs) ; `kyc` (310 l.) est la file de validation prestataires ; `config` (696 l.)
et `visibility` (455 l.) sont les réglages ; `analytics` (278 l.) la mesure.
→ onglets **Points / Prestataires / Réglages / Analytics** au lieu de 7 entrées de menu.

**C. Marketplace après-vente : 4 pages → 1 page à onglets.**
`retours` (259 l.), `remboursements` (209 l.), `garanties` (747 l.), `avis` (146 l.) =
le cycle après-vente commande. Aujourd'hui éparpillé entre « Boutiques & Vendeurs » et la racine.
De même `shops` + `comptes-pro` + `ambassadeurs` = le cycle vendeur → onglets « Boutiques ».

**D. Dashboards analytiques éclatés — à converger, plus spéculatif.**
`/admin/analytics` (34 l., shell), `/admin/marketplace` (dashboard DDM), `/admin/marketplace/tunnel`
(185 l.), `/admin/platform/analytics` — plusieurs pages mesurent des entités proches.
Proposition : un modèle « Analytics » par espace, alimenté par une source commune,
plutôt que 4 pages aux périmètres flous. À étudier avec les données réelles avant de toucher.

**E. Chaîne sourcing — déjà groupée, mérite des sous-onglets.**
Trouvez-moi / sourcing auto → achats Chine + grilles → réconciliation 1688 → garantie prix :
c'est UNE chaîne de valeur (trouver, acheter, vérifier, payer le juste prix). Le groupe
« Sourcing & Import » est cohérent ; `/admin/sourcing` (pilotage) est sa tour de contrôle —
le relier visuellement (onglet ou carte) plutôt que le laisser isolé dans Pilotage.

### Refonte de la vue d'ensemble corporate (08/12 — fait)

`/admin/corporate` réécrite (862 → ~420 lignes) : strip « À traiter » alimenté par
`/api/admin/action-queue` filtré corporate, 6 stats compactes cliquables, listes opérationnelles
denses (projets avec progression, contrats triés par échéance avec badges J-x, clients récents,
accès rapides). Supprimé : les 3 cartes graphiques larges (revenus/conversion/utilisation —
peu informatives, données dérivées), les exports PDF/DOCX par contrat et le détail des
équipements (le détail vit dans `/admin/maintenance`). Couleurs de base IT Vision
(émeraude + stone), pas de nouvelle palette.

## Phase 2 — drawers de détail (déc. 2026, en cours)

**Premier drawer posé : l'éditeur produit** (`AdminProductManager`). L'édition se faisait
déjà dans une modale overlay complète (formulaire multi-onglets) — transformation du
conteneur seul, formulaire interne inchangé : panneau coulissant depuis la droite
(58 vw max 62 rem desktop, plein écran mobile), entrée spring, clic dehors/Échap ferment,
deep-link `?produit=<id>` synchronisé dans l'URL (ouverture, fermeture, sauvegarde) —
l'ouverture au chargement couvre les produits de la première page chargée (50) ;
un endpoint de lecture unitaire sera nécessaire pour les liens profonds paginés.
État des lieux après inspection des autres pages (08/12) :

- **commandes** : disposait DÉJÀ d'un tiroir droit (motion x:100 %, max-w ajustable) — rien à faire.
- **garanties** : modale centrée → tiroir droit (son thème sombre GlassCard est conservé,
  pleine hauteur — le tiroir respecte le langage visuel de la page).
- **marketplace/retours** : modale de traitement → tiroir droit (`.adm-drawer-panel`).
- **achats-groupes** : modale détail groupe → tiroir droit 58 vw.
- **NON transformés** (« sauf quand non applicable ») : campaigns, prospects, services/disputes —
  petits formulaires ou dialogues d'action (max-w-lg), pas des fiches de détail.
- Composant partagé `src/components/admin/Drawer.tsx` créé pour les futurs cas (thème clair,
  Échap/clic overlay/scroll-lock, spring, largeur paramétrable).
- **achats-chine** n'a pas de vue détail du tout (actions inline) — drawer à concevoir,
  transformation non mécanique, à faire quand le besoin métier le demande.
- Vérifié en réel : drawer produit ouvert sans crash (le fix Tiptap était indispensable),
  pleine hauteur et plein écran en largeur mobile, autosauvegarde du brouillon intacte.
- Astuce environnement : `WATCHPACK_POLLING=true` relance le hot-reload à travers le montage
  9p Windows/WSL (les éditions Windows ne déclenchent pas inotify sinon).

### Fusion finance posée (08/12 — pilote du pattern)

Première consolidation effective : les 5 pages finance (trésorerie, devis, factures,
dépenses, comptabilité) portent désormais la barre d'onglets `AdminTabs context="finance"`
— elles se comportent comme les onglets d'une même page Finance sans changer d'URL.
Rapprochement bancaire reste sous-page de trésorerie. Nettoyé au passage : les `pt-16`
de compensation de l'ancien header fixe et les Breadcrumb redondants avec le shell.
**Si le pattern est validé par le propriétaire**, généraliser : console Xeuy (7 pages
plateforme), après-vente marketplace (retours/remboursements/garanties/avis),
cycle vendeur (shops/comptes-pro/ambassadeurs).

### Généralisation des fusions (08/12 — validé par le propriétaire)

Pattern finance validé (« oui poursuis ») → appliqué à :
- **console Xeuy Bi** : 7 pages plateforme en onglets (analytics → réglages) ;
- **après-vente marketplace** : retours, remboursements, garanties, avis —
  garanties garde son thème sombre (barre non insérée tant que non harmonisé,
  l'onglet y mène quand même) ;
- **cycle vendeur** : boutiques & retraits, comptes pro, ambassadeurs.
Barre d'onglets responsive (défilement horizontal mobile). URLs inchangées.
Reste : landings marketplace/xeuy façon corporate, harmonisation du thème
sombre de garanties, convergence des dashboards analytiques (point D, spéculatif).

### Landings xeuy et marketplace (08/12)

- `/admin/platform` : vue d'ensemble dense Xeuy Bi (stats wallets/KYC/
  remboursements/retraits + accès rapides), premier onglet de la console,
  landing de l'espace. `AdminTabs` passe au « plus long préfixe gagne » —
  un onglet racine ne masque plus ses frères.
- `EspaceActionStrip` : le « À traiter » de la file transversale filtré par
  espace, extrait de corporate et réutilisé sur les deux landings.
- `/admin/marketplace` : strip injecté, breadcrumb hérité retiré. Dette
  connue : `AdminMarketplaceManager` (843 l.) mélange maintenance, stock,
  retours et chat commandes — ce n'est pas le pilotage du marketplace DDM
  produits/commandes ; son re-mappage est une décision produit à prendre.
- Scrollbar globale : dégradé émeraude→violet remplacé par le vert simple.

### Démantèlement marketplace (08/12 — option 2 validée)

`AdminMarketplaceManager` n'était pas le pilotage DDM : c'était le centre
opérationnel des **missions de maintenance corporate** (enchères techniciens,
`/api/maintenance/activities`) mal nommé et mal placé. Démantelé :
- renommé `AdminMissionCenter` et relocalisé dans `/admin/maintenance/missions`
  (entrée « Missions & enchères » dans Corporate › Maintenance) — aucune
  fonctionnalité perdue, le contenu retrouve son domaine ;
- `/admin/marketplace` reconstruite en vraie vue d'ensemble DDM dense :
  commandes du jour, commandes à traiter, boutiques en attente, retours
  demandés + strip « À traiter » + accès rapides par cycle (après-vente,
  vendeurs, catalogue, tunnel).

### Garanties harmonisées (09/12)

Le thème sombre de `/admin/garanties` (hérité d'une maquette glassmorphism)
est converti au thème clair IT Vision — transformation mécanique des tokens
(slate→stone, verre translucide→cartes blanches, badges statut -400→-700),
fond décoratif `AdminBackground` supprimé. La page porte désormais la barre
d'onglets après-vente : le groupe retours/remboursements/garanties/avis est
visuellement unifié de bout en bout.
