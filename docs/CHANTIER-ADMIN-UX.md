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
