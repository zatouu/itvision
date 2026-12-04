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
