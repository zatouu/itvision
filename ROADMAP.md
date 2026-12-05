# ROADMAP — IT Vision / DDM+ / Ligey

> **Document vivant unique.** Toute décision de direction, tout chantier ouvert, toute dette
> reconnue s'inscrit ici — et nulle part ailleurs. Mis à jour à chaque étape franchie ;
> les rapports d'exécution datés partent dans `docs/archive/`, les références permanentes
> restent dans `docs/`. Règle : si ce n'est pas dans cette roadmap, ça n'existe pas.
>
> Dernière mise à jour : 2026-12-05

---

## 1. Les trois produits et leur vision

| Produit | Vision | État global |
|---|---|---|
| **Corporate IT Vision** (itvisionplus.sn) | Services B2B : maintenance, interventions, projets, devis/factures — le back-office qui fait vivre l'entreprise | mature, en consolidation |
| **DDM+** (ddm.sn) | Marketplace import Chine : prix indexés 1688, tout compris livré à Dakar, confiance par la transparence des coûts | actif — chantier prix/sourcing en cours |
| **Ligey (Xeuy Bi)** | Couche opérationnelle IA pour les services manuels en Afrique : intake voix/Wolof, copilote prestataire, formation, infra financière — voir `docs/vision_liguey.md` | apps fonctionnelles, fusion monorepo en dernier |

Doctrine transverse : **aucune action à conséquence (prix, publication, envoi client) sans validation humaine** — la machine prépare, l'admin décide (HITL). Jamais de LLM pour l'argent : le pricing est un moteur déterministe centralisé.

---

## 2. Chantiers actifs — par ordre de priorité

### P0 — Worker agents (déblocage transversal)
Le worker LangGraph ne tourne pas en prod (`AGENT_WORKER_ENABLED` défaut false dans `docker-compose.ec2.yml`). Conséquence : modération produits, agents corporate (`quote_draft`, `contract_renewal`, `client_digest`) et `sourcing_request` sont tous muets — « aucune recherche automatique traitée » au tableau de santé.
- [ ] Poser `AGENT_WORKER_ENABLED=true` sur EC2 (jobs non-navigateur)
- [ ] Worker local poste/machine dédiée pour les jobs navigateur (`AGENT_WORKER_TYPES=sourcing_scan,sourcing_request`) — IP résidentielle obligatoire
- [ ] Nettoyer les 4 jobs LangGraph bloqués en file
- [ ] Décision infra : machine toujours allumée (mini-PC boutique ?) — le scraping 1688/Alibaba ne vit que sur IP résidentielle

### P0 — Réconciliation prix 1688 (chantier : `scripts/1688/reconcile/CHANTIER.md`)
Pipeline fonctionnel bout en bout : extraction → validation LLM spec-aware → enrichissement variantes → versement `/admin/reconciliation`. 2 runs versés (batch-20 tech, batch-15 caméras).
- [ ] Validation humaine des 2 runs en attente (Hikvision PTZ +465 %, clé USB capacités, passerelles `meme_type` en vigilance)
- [ ] Mapping des prix par variante sur les fiches DDM (prix carte leurre documenté)
- [ ] Transport intérieur Chine : 5 ¥/commande (pas /article) — vérifier le branchement dans l'application des prix réconciliés
- [ ] `DEEPSEEK_API_KEY` au runtime serveur — la gateway bascule silencieusement sur qwen-flash
- [ ] Pont trouvez-moi ↔ 1688 : recherche image du brouillon choisi pour afficher coût Alibaba vs coût 1688 dans la proposition (marge en connaissance de cause)

### P1 — Trouvez-moi accéléré (objectif : réponse « souvent < 30 min »)
Chaîne câblée : demande → scan auto Alibaba (daemon local) → brouillons → email admin avec bouton → pré-remplissage 1 clic → envoi SMS. Théorique 10-15 min.
- [ ] Mesurer les délais réels sur demandes production avant toute promesse marketing
- [ ] Promesse marketing seulement si ≥ 85 % des demandes < 30 min mesurées
- [ ] Daemon toujours allumé (dépend de la décision infra P0)

### P1 — Garantie meilleur prix (déployé 2026-12-05)
Boucle complète : client poste lien → moteur de décision (plancher marge dégressive, jamais à perte) → file `/admin/prix-alignes` → réponse manuelle v1.
- [ ] Observer les premières demandes réelles
- [ ] Notification automatique au client après approbation (v2 — la réponse est manuelle pour l'instant)
- [ ] Mesurer le taux de conversion des demandes approuvées

### P2 — Refonte UX admin (spec : `docs/CHANTIER-ADMIN-UX.md`)
39 sections, navigation qui se perd. Drawers latéraux (ouverture par la droite jusqu'au milieu) pour toutes les actions d'une liste, landing restructurée sans cartes longues inutiles. À cerner l'existant section par section avant implémentation.

### P2 — Dette modèles (chantier planifié)
8 modèles de chat (`Message`, `ChatMessage`, `MarketMessage`, `SharedMessage`, `XeuyMessage`, `OrderChatMessage`, `GroupOrderChatMessage`, `DisputeMessage`), `Ticket`/`SupportTicket`, `Quote`/`AdminQuote`. Consolidation avec migrations — étude d'impact préalable obligatoire.
`api/client/*` (4 endpoints vivants du compte market) : à renommer sous le domaine market — cosmétique, pas urgent.

---

## 3. Backlog produit (hors chantiers actifs)

### DDM+ marketplace
- Analytics funnel produit → panier → paiement (instrumente tout le reste)
- Webhooks paiement certifiés, anti-double-paiement (limite audit oct. 2026)
- OTP changement de téléphone, MFA admin
- Recherche avancée (autocomplete puis moteur fuzzy/facettes)
- Avis enrichis photos/vidéos, KYC vendeur, Q&A produit
- Récupération panier abandonné, wishlist conversion
- Logistique : suivi transporteur, retours/remboursements complets
- i18n FR/EN/Wolof
- Alignement coût propositions trouvez-moi sur 1688 (cf. P0 pont)

### Corporate
- Agents corporate réveillés par le worker (P0) : devis auto post-rapport, renouvellements, digest client
- Notifications validation rapport : email + in-app
- Devis PDF brandé + envoi client
- Keycloak : reporté volontairement — autorisation par profils suffit, réévaluer si besoin SSO confirmé

### Ligey/Xeuy
- Déploiement webhook wallet prod (seul bloquant backend identifié)
- P1 : notation 5★, étape « arrivé » mission
- Fusion monorepo : en dernier, branche dédiée (déjà prévue)
- Vision long terme : intake vocal Wolof, copilote prestataire — ne pas commencer avant la fusion

---

## 4. Piste DevSecOps (apprentissage en cours)

État : quality gates solides (type-check, domaines, boundaries, capabilities, pricing) mais sécurité quasi absente — `npm ci --no-audit` partout, aucun scan.

Progression prévue (chaque brique avec son pourquoi) :
1. ✅ Audit dépendances + Dependabot (2026-12-05 — groupé, cooldown 7 j ; audit non-bloquant, phase mesure)
2. ✅ Secret scanning + push protection (2026-12-05 — repo public, activés au niveau repo)
3. SAST CodeQL — analyse statique du code
4. Scan conteneur Trivy sur l'image GHCR — la surface d'attaque livrée
5. SBOM — l'inventaire de ce qu'on embarque
6. Signature d'image cosign + vérification au déploiement — la preuve de provenance
7. Durcissement runtime EC2 (utilisateur non-root, read-only, capabilities)

---

## 5. Dette technique reconnue (registre)

| Dette | Sévérité | Verdict |
|---|---|---|
| Worker agents down en prod | haute | P0 en cours |
| 8 modèles de chat + doublons Ticket/Quote | moyenne | chantier P2 planifié |
| `npm --no-audit` dans CI | haute | DevSecOps étape 1 |
| Transport Chine 15 ¥/article vs 5 ¥/commande | moyenne | à corriger dans réconciliation |
| DeepSeek absent au runtime | basse | fallback qwen-flash correct |
| Backups Mongo : vérifier la recette de restauration | inconnue | à tester une fois |
| `data/fiches/`, `data/pricing-settings.json` untracked | basse | à qualifier |

---

## 6. Règles de vie de ce document

1. Tout nouveau chantier s'inscrit ici AVANT de commencer (une ligne suffit).
2. Chantier terminé → on raye, on date, on archive les docs d'exécution.
3. Revue d'ensemble à chaque début de session de travail majeure.
4. Les documents de référence permanents vivent dans `docs/` (DAT, architecture, business) ; ce fichier ne les duplique pas, il pointe.
