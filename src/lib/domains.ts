/**
 * ═══════════════════════════════════════════════════════════════════════════
 * REGISTRE DES DOMAINES — source unique de vérité (cf. docs/AUDIT_GLOBAL_SORTIE_MONOLITHE.md)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Le dépôt héberge 3 produits distincts :
 *
 *   corporate → IT Vision B2B : portail-entreprise, interventions, contrats,
 *               devis/factures, projets, support, tech-interface
 *   market    → DDM+ : marketplace import Chine (ddm.sn),
 *               commandes, achats groupés, grains, vendeurs
 *   xeuy      → App mobile de mise en relation de services (consumer+provider,
 *               fusion prévue EN DERNIER sur branche dédiée)
 *
 *   admin     → back-office transversal (à namespacer : admin/corporate|market|xeuy)
 *   shared    → socle commun : identité, auth, notifications, messagerie, upload
 *   public    → pages publiques / marketing
 *   deprecated→ code mort à supprimer (ne plus rien ajouter ici)
 *
 * RÈGLES POUR LES AGENTS :
 * - 1 tâche = 1 domaine. Ne jamais importer un modèle d'un autre domaine
 *   (sauf modèles 'shared') depuis une route de ce domaine.
 * - Toute nouvelle route DOIT être déclarée ici.
 * - Les interactions inter-domaines passent par le bus d'événements
 *   ou /api/internal/* — jamais par un import direct de modèle.
 */

export type Domain =
  | 'corporate'
  | 'market'
  | 'xeuy'
  | 'admin'
  | 'shared'
  | 'public'
  | 'deprecated'

/**
 * Accès requis par profil — remplace progressivement la logique de rôle global.
 * 'companyClient' = user.companyClientId (client B2B portail-entreprise)
 * 'corporate'     = user.corporateProfileId (personnel IT Vision)
 * 'marketplace'   = user.marketplaceProfileId
 * 'provider'      = user.providerProfileId (prestataire Xeuy)
 * 'vendor'        = user.vendorProfileId (vendeur DDM+)
 */
export type RequiredProfile =
  | 'companyClient'
  | 'corporate'
  | 'marketplace'
  | 'provider'
  | 'vendor'

export interface RouteRule {
  /** Préfixe de route (match sur pathname === prefix || pathname.startsWith(prefix + '/')) */
  prefix: string
  domain: Domain
  /** Accès : 'public' | 'auth' (connecté) | profil requis | rôles staff interne */
  access: 'public' | 'auth' | { profile: RequiredProfile } | { staffRoles: string[] }
  /** Marqueur de revue : classification incertaine, à confirmer */
  review?: boolean
  note?: string
}

// ─── PAGES ──────────────────────────────────────────────────────────────────
// IMPORTANT : ordre = priorité. Les préfixes les plus longs en premier.

export const PAGE_RULES: RouteRule[] = [
  // ── Racine : homepage du site corporate ──
  { prefix: '/', domain: 'corporate', access: 'public', note: 'Homepage (DigitalHomepage) — app/(corporate)/page.tsx' },

  // ── Corporate : portail B2B ──
  { prefix: '/portail-entreprise', domain: 'corporate', access: { profile: 'companyClient' }, note: 'Portail client entreprise — le portail B2B officiel' },
  { prefix: '/tech-interface', domain: 'corporate', access: { staffRoles: ['TECHNICIAN', 'ADMIN', 'SUPER_ADMIN'] } },
  { prefix: '/validation-rapports', domain: 'corporate', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN'] } },
  { prefix: '/validation', domain: 'corporate', access: 'public', note: 'Validation pilote depuis un mail — protégée par jeton à usage unique (WorkflowApproval)' },
  { prefix: '/workflow-engine', domain: 'corporate', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN'] }, review: true },
  { prefix: '/workflows', domain: 'corporate', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN'] } },

  // ── Back-office transversal (à namespacer par domaine) ──
  // Sections accessibles aux rôles staff non-admin (le middleware honore staffRoles).
  { prefix: '/admin/produits', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN', 'PRODUCT_MANAGER'] }, note: 'Catalogue produits + pricing B2B → sous-domaine market' },
  { prefix: '/admin/sourcing', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN', 'PRODUCT_MANAGER'] }, note: 'DDM : file de sourcing automatise 1688/Alibaba (jobs executes par le demon local)' },
  { prefix: '/admin/fournisseurs', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN', 'PRODUCT_MANAGER'] }, note: 'DDM : grilles de fournisseurs directs (aperçu prix Dakar, import en base réservé ADMIN)' },
  { prefix: '/admin/prices', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN', 'PRODUCT_MANAGER'] } },
  { prefix: '/admin/catalog', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN', 'PRODUCT_MANAGER'] } },
  { prefix: '/admin/comptabilite', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN', 'ACCOUNTANT'] } },
  { prefix: '/admin/tresorerie', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN', 'ACCOUNTANT'] } },
  { prefix: '/admin/devis', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN', 'ACCOUNTANT'] } },
  { prefix: '/admin/factures', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN', 'ACCOUNTANT'] } },
  { prefix: '/admin/documents', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN', 'ACCOUNTANT'] }, note: 'Bibliothèque documentaire : pièces des projets, devis et factures' },
  { prefix: '/admin/receptions', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN'] }, note: 'PV de réception chantiers corporate : réponse aux réserves, levée, publication portail' },
  { prefix: '/admin/doe', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN'] }, note: 'Dossiers d’exécution (DOE) : inventaire, implantation, câblage, accès — remise client contre accusé, PDF' },
  { prefix: '/admin/depenses', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN', 'ACCOUNTANT'] } },
  { prefix: '/admin/paiements', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN', 'ACCOUNTANT'] } },
  { prefix: '/admin/platform/remboursements', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN', 'ACCOUNTANT'] }, note: 'Xeuy : remboursements clients et retraits prestataires' },
  { prefix: '/admin/marketplace/remboursements', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN', 'ACCOUNTANT'] }, note: 'DDM+ : commandes annulées payées, achats groupés annulés, retours reçus' },
  { prefix: '/admin/marketplace/ambassadeurs', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN', 'ACCOUNTANT'] }, note: 'DDM+ : commissions ambassadeurs et versements' },
  { prefix: '/admin/marketplace/points-retrait', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN'] }, note: 'DDM+ : points de retrait par quartier' },
  { prefix: '/admin/marketplace/tunnel', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN'] }, note: 'DDM+ : tunnel visites → groupes → paiements, ambassadeurs, revendeurs' },
  { prefix: '/admin/marketplace/avis', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN', 'PRODUCT_MANAGER'] }, note: 'DDM+ : modération des avis produits (avis sans achat vérifié)' },
  { prefix: '/admin/reconciliation', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN', 'PRODUCT_MANAGER'] }, note: 'DDM+ : réconciliation des prix fournisseurs sur 1688 (validation humaine avant application) → sous-domaine market' },
  { prefix: '/admin/prix-alignes', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN', 'PRODUCT_MANAGER'] }, note: 'DDM+ : garantie meilleur prix — file des demandes d’alignement postées par les clients (HITL) → sous-domaine market' },
  { prefix: '/admin', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN'] }, note: 'Console unique des 3 domaines — à éclater en sections namespacées' },
  { prefix: '/admin-reports', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN'] } },
  { prefix: '/admin-prix', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN', 'PRODUCT_MANAGER'] }, note: 'Édition prix produits → sous-domaine market' },
  { prefix: '/admin-produits', domain: 'deprecated', access: 'public', note: 'Redirect vers /admin/produits — supprimer' },

  // ── Corporate : vitrine publique ──
  { prefix: '/services', domain: 'corporate', access: 'public' },
  { prefix: '/realisations', domain: 'corporate', access: 'public' },
  { prefix: '/digitalisation', domain: 'corporate', access: 'public' },
  { prefix: '/domotique', domain: 'corporate', access: 'public' },
  { prefix: '/lifeplus', domain: 'corporate', access: 'public', note: 'Life+ — plateforme hôtelière IT Vision (check-in autonome, concierge IA, énergie)' },
  { prefix: '/maintenance-digital', domain: 'corporate', access: 'public' },
  { prefix: '/gestion-projets', domain: 'corporate', access: 'public' },
  { prefix: '/portail-valeur', domain: 'corporate', access: 'public' },
  { prefix: '/generateur-devis', domain: 'corporate', access: 'public' },
  { prefix: '/intervention', domain: 'corporate', access: 'public', note: 'Formulaire public de demande d\'intervention' },
  { prefix: '/mobile-app', domain: 'deprecated', access: 'public', note: 'Ancien portail tech terrain (MobileInterventionApp, 46 Ko, orphelin, non utilisé). DÉCISION : supprimer — le besoin terrain sera refait proprement via tech-interface rendu responsive (une seule interface, pas deux)' },
  { prefix: '/about', domain: 'corporate', access: 'public' },
  { prefix: '/contact', domain: 'corporate', access: 'public' },

  // ── Marketplace DDM+ ──
  { prefix: '/market/compte', domain: 'market', access: 'auth' },
  { prefix: '/market', domain: 'market', access: 'public' },
  { prefix: '/produits', domain: 'market', access: 'public', note: 'Sur itvisionplus.sn : réécrit → /corporate-produits (vitrine B2B)' },
  { prefix: '/corporate-produits', domain: 'market', access: 'public' },
  { prefix: '/boutiques', domain: 'market', access: 'public' },
  { prefix: '/tarification', domain: 'market', access: 'public' },
  { prefix: '/comment-ca-marche', domain: 'market', access: 'public', note: 'Achat groupé expliqué (paiement à la clôture, poids réel, ambassadeurs, revendeurs) + FAQ structurée' },
  { prefix: '/prix-transparent', domain: 'market', access: 'public' },
  { prefix: '/retrouver-ma-commande', domain: 'market', access: 'public' },
  { prefix: '/suivi', domain: 'market', access: 'public', review: true },
  { prefix: '/devenir-vendeur', domain: 'market', access: 'public' },
  { prefix: '/vendeur', domain: 'market', access: 'public' },
  { prefix: '/panier', domain: 'market', access: 'public' },
  { prefix: '/checkout', domain: 'market', access: 'public', note: 'Checkout invité autorisé — la commande est validée côté API (stock + prix DB)' },
  { prefix: '/commandes', domain: 'market', access: 'public', note: 'Détail commande : session propriétaire OU tracking token invité — contrôle dans /api/order/[orderId]' },
  { prefix: '/achats-groupes', domain: 'market', access: 'public' },
  { prefix: '/precommande', domain: 'market', access: 'public', note: 'Précommandes d\'un revendeur pour ses clients : réservation sans paiement, aucune PII exposée' },
  { prefix: '/grains', domain: 'market', access: 'auth' },
  { prefix: '/compte', domain: 'market', access: 'auth', note: 'Compte client marketplace. Règle : CLIENT+companyClientId → redirect /portail-entreprise' },
  { prefix: '/espace-vendeur', domain: 'market', access: { profile: 'vendor' } },
  { prefix: '/paiement', domain: 'market', access: 'public', note: 'Checkout paiement : AG-… pay-by-link ; CMD-… session propriétaire ou token — voir /api/payment/resolve' },
  { prefix: '/payment', domain: 'market', access: 'public', note: 'Pages retour gateway (success/cancel) — publiques par nature' },
  { prefix: '/messages', domain: 'shared', access: 'auth', note: 'Messagerie transversale' },

  // ── Auth & légal (publics) ──
  { prefix: '/login', domain: 'shared', access: 'public' },
  { prefix: '/opengraph-image', domain: 'shared', access: 'public', note: 'Image de partage (Open Graph) propre au domaine : itvisionplus.sn ou ddm.sn' },
  { prefix: '/register', domain: 'shared', access: 'public' },
  { prefix: '/register-corporate', domain: 'shared', access: 'public' },
  { prefix: '/forgot-password', domain: 'shared', access: 'public' },
  { prefix: '/reset-password', domain: 'shared', access: 'public' },
  { prefix: '/cgv', domain: 'shared', access: 'public' },
  { prefix: '/mentions-legales', domain: 'shared', access: 'public' },
  { prefix: '/politique-confidentialite', domain: 'shared', access: 'public' },
  { prefix: '/suppression-compte', domain: 'shared', access: 'public', note: 'Procédure de suppression de compte (exigence Google Play)' },

  // ── Code mort ──
  { prefix: '/client-portal-v2', domain: 'deprecated', access: 'public', note: 'Doublon de portail-entreprise (ModernClientPortal, 107 Ko)' },
  { prefix: '/client-portal', domain: 'deprecated', access: 'public', note: 'Doublon de portail-entreprise' },
  { prefix: '/test-inputs', domain: 'deprecated', access: 'public', note: 'Page de test dev' },
]

// ─── API ────────────────────────────────────────────────────────────────────

export const API_RULES: RouteRule[] = [
  // ── Xeuy (mobile) — futur service séparé api.xeuy.* ──
  { prefix: '/api/services/price-estimate', domain: 'xeuy', access: 'public', note: 'Estimations de prix par catégorie (agrégats médiane/p25/p75, aucune PII) — rate-limité' },
  { prefix: '/api/services/providers', domain: 'xeuy', access: 'public', note: 'Listing public de prestataires (sans téléphone ni PII — cf. handler)' },
  { prefix: '/api/services/route', domain: 'xeuy', access: 'auth', note: 'Proxy Google Directions (clé serveur) — auth requise pour protéger le quota' },
  { prefix: '/api/services', domain: 'xeuy', access: 'auth' },
  { prefix: '/api/provider', domain: 'xeuy', access: { profile: 'provider' } },
  { prefix: '/api/ai', domain: 'xeuy', access: 'auth', note: 'Matching/assistance services' },
  { prefix: '/api/wallet/webhook', domain: 'xeuy', access: 'public', note: 'Webhook Mobile Money (wallet Xeuy) — signature vérifiée dans le handler' },
  { prefix: '/api/wallet', domain: 'xeuy', access: 'auth' },
  { prefix: '/api/kyc', domain: 'xeuy', access: 'auth', review: true },

  // ── Corporate B2B ──
  { prefix: '/api/client-enterprise', domain: 'corporate', access: { profile: 'companyClient' } },
  { prefix: '/api/clients', domain: 'corporate', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN'] } },
  { prefix: '/api/interventions', domain: 'corporate', access: 'auth' },
  { prefix: '/api/maintenance', domain: 'corporate', access: 'auth' },
  { prefix: '/api/installations', domain: 'corporate', access: 'auth' },
  { prefix: '/api/scheduling', domain: 'corporate', access: 'auth' },
  { prefix: '/api/technicians', domain: 'corporate', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN', 'TECHNICIAN'] } },
  { prefix: '/api/tech', domain: 'corporate', access: { staffRoles: ['TECHNICIAN', 'ADMIN', 'SUPER_ADMIN'] } },
  { prefix: '/api/approvals', domain: 'corporate', access: 'public', note: 'Décision de validation pilote — protégée par jeton à usage unique dans le handler' },
  { prefix: '/api/projects', domain: 'corporate', access: 'auth' },
  { prefix: '/api/workflows', domain: 'corporate', access: 'auth' },
  { prefix: '/api/tickets', domain: 'corporate', access: 'auth' },
  { prefix: '/api/reports', domain: 'corporate', access: 'auth' },
  { prefix: '/api/accounting', domain: 'corporate', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN', 'ACCOUNTANT'] } },
  { prefix: '/api/realizations', domain: 'corporate', access: 'public' },
  { prefix: '/api/quotes', domain: 'corporate', access: 'auth', note: 'Sur AdminQuote — shim de compatibilité legacy (status approved→accepted, serviceCode→title, totalTTC→total)' },

  // ── Marketplace DDM+ ──
  { prefix: '/api/market', domain: 'market', access: 'public' },
  { prefix: '/api/account', domain: 'market', access: 'auth' },
  { prefix: '/api/catalog/compare-external', domain: 'market', access: 'public', note: 'Comparaison externe « vous l\'avez vu ailleurs ? » — extraction SSRF-safe + matching visuel, rate-limité, persiste ExternalPriceObservation' },
  { prefix: '/api/catalog', domain: 'market', access: 'public' },
  { prefix: '/api/products', domain: 'market', access: 'public' },
  { prefix: '/api/promo', domain: 'market', access: 'public' },
  { prefix: '/api/pricing', domain: 'market', access: 'public' },
  { prefix: '/api/shops', domain: 'market', access: 'public' },
  { prefix: '/api/promo-slides', domain: 'market', access: 'public' },
  { prefix: '/api/order/track-public', domain: 'market', access: 'public', note: 'Suivi masqué par n° de commande — aucune PII ni montant' },
  { prefix: '/api/order', domain: 'market', access: 'public', note: 'POST = checkout invité ; GET [orderId] = session propriétaire ou tracking token — auth interne' },
  { prefix: '/api/order-chat', domain: 'market', access: 'auth' },
  { prefix: '/api/escrow', domain: 'market', access: 'public', note: 'Garantie GAR-… des commandes et achats groupés (pages /suivi) : référence = capacité, données masquées ; POST litige = propriétaire ou phoneLast4. Sans rapport avec le séquestre des missions Xeuy (Payment)' },
  { prefix: '/api/group-orders', domain: 'market', access: 'public', note: 'GET public (catalogue groupes) ; POST/join = invité ou session via resolveGuestOrAuthUser ; PATCH/DELETE = admin' },
  { prefix: '/api/og', domain: 'market', access: 'public', note: 'Visuels de partage générés (aperçus de lien, statut WhatsApp, TikTok) — données publiques uniquement' },
  { prefix: '/api/grains', domain: 'market', access: 'auth' },
  { prefix: '/api/favorites', domain: 'market', access: 'auth' },
  { prefix: '/api/returns', domain: 'market', access: 'auth' },
  { prefix: '/api/reviews', domain: 'market', access: 'auth' },
  { prefix: '/api/vendor', domain: 'market', access: { profile: 'vendor' } },
  { prefix: '/api/payment/resolve', domain: 'market', access: 'public', note: 'Résolution référence paiement : groupe = données masquées ; commande = owner/token' },
  { prefix: '/api/payment/status', domain: 'market', access: 'public', note: 'Statut par référence (polling checkout) — pas de PII' },
  { prefix: '/api/payment/checkout', domain: 'market', access: 'public', note: 'Init paiement : AG-… et TR-… (transport au poids réel) pay-by-link ; CMD-… owner/token — contrôle dans le handler' },
  { prefix: '/api/payment/paydunya/callback', domain: 'market', access: 'public', note: 'Webhook PayDunya — appelé serveur-à-serveur, vérifié par signature/token' },
  { prefix: '/api/payment', domain: 'market', access: 'auth', note: 'Init/callbacks spécifiques déclarés plus haut ; reste = authentifié' },
  { prefix: '/api/payment/add-ons', domain: 'market', access: 'auth' },
  { prefix: '/api/shipping/rates-public', domain: 'market', access: 'public', note: 'Tarifs transport publics — simulateur panier/checkout (aucune donnée sensible)' },
  { prefix: '/api/shipping', domain: 'market', access: 'auth' },
  { prefix: '/api/shipping-rates', domain: 'market', access: 'public' },
  { prefix: '/api/exchange-rate', domain: 'market', access: 'public' },
  { prefix: '/api/corporate', domain: 'market', access: 'public', note: 'Catalogue produits B2B (corporate-produits)', review: true },
  { prefix: '/api/newsletter', domain: 'market', access: 'public', note: 'Inscription newsletter footer — rate-limité, idempotent par email' },

  // ── Back-office transversal ──
  { prefix: '/api/admin/campaigns/templates', domain: 'admin', access: 'public', note: 'Templates de campagne statiques (aucune donnée) — lus par la console admin' },
  { prefix: '/api/admin/execution-dossiers', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN'] }, note: 'Dossiers d’exécution corporate (données sensibles, jamais exposées au portail client)' },
  { prefix: '/api/admin', domain: 'admin', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN', 'PRODUCT_MANAGER', 'ACCOUNTANT'] } },

  // ── Partagé / socle ──
  { prefix: '/api/auth', domain: 'shared', access: 'public', note: 'Login web+mobile, OTP, register — point d\'entrée des 3 domaines' },
  { prefix: '/api/notifications/vapid-public-key', domain: 'shared', access: 'public', note: 'Clé publique VAPID (web push) — publique par nature' },
  { prefix: '/api/notifications', domain: 'shared', access: 'auth' },
  { prefix: '/api/messages', domain: 'shared', access: 'auth' },
  { prefix: '/api/payments/manual-review', domain: 'shared', access: 'public', note: 'Décision admin sur paiement manuel via lien email — session admin requise dans le handler + token HMAC signé mono-objet (7j)' },
  { prefix: '/api/payments/manual-config', domain: 'shared', access: 'public', note: 'Coordonnées de paiement manuel affichées au checkout (pas de secret)' },
  { prefix: '/api/payments/webhook', domain: 'shared', access: 'public', note: 'Webhook Mobile Money serveur-à-serveur — signature vérifiée dans le handler' },
  { prefix: '/api/payments', domain: 'shared', access: 'auth', note: 'Gateway transversale : Order (market) + ServiceRequest (xeuy) — candidat module payment séparé', review: true },
  { prefix: '/api/users', domain: 'shared', access: 'auth' },
  { prefix: '/api/feedback', domain: 'shared', access: 'auth' },
  { prefix: '/api/analytics', domain: 'shared', access: 'public' },
  { prefix: '/api/upload', domain: 'shared', access: 'auth' },
  { prefix: '/api/uploads', domain: 'shared', access: 'auth' },
  { prefix: '/api/booking/ics', domain: 'shared', access: 'public', note: 'Export calendrier ICS — le demandeur fournit lui-même titre/dates, aucune donnée lue en base' },
  { prefix: '/api/booking/confirm', domain: 'shared', access: 'public', note: 'Formulaire public de réservation (emails/SMS) — rate-limité dans le handler' },
  { prefix: '/api/booking', domain: 'shared', access: 'auth', review: true },
  { prefix: '/api/internal', domain: 'shared', access: 'public', note: 'Gateway serveur-à-serveur inter-domaines — protégée par x-cron-secret dans les handlers (jamais appelée client)' },
  { prefix: '/api/cron', domain: 'shared', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN'] } },
  { prefix: '/api/csrf', domain: 'shared', access: 'public' },
  { prefix: '/api/diagnostic/submit', domain: 'shared', access: 'public', note: 'Formulaire public de diagnostic (prospection) — rate-limité dans le handler' },
  { prefix: '/api/diagnostic', domain: 'shared', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN'] } },
  { prefix: '/api/health', domain: 'shared', access: 'public' },
  { prefix: '/api/security', domain: 'shared', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN'] } },
  { prefix: '/api/test-email', domain: 'shared', access: { staffRoles: ['ADMIN', 'SUPER_ADMIN'] } },

  // ── Compte client marketplace (les endpoints corporate du client-portal ont été supprimés) ──
  { prefix: '/api/client/address-from-position', domain: 'market', access: 'auth', note: 'Géocodage inverse sur demande explicite, coordonnées non persistées' },
  { prefix: '/api/client', domain: 'market', access: 'auth', note: 'Reste : profile + request-pro (compte/checkout/panier + mobile CORS)' },
]

// ─── MODÈLES ────────────────────────────────────────────────────────────────

export const MODEL_DOMAINS: Record<string, Domain> = {
  // Corporate
  Client: 'corporate',
  CorporateProfile: 'corporate',
  MaintenanceContract: 'corporate',
  MaintenanceActivity: 'corporate',
  MaintenanceReport: 'corporate',
  AcceptanceReport: 'corporate',
  ExecutionDossier: 'corporate',
  MaintenanceBid: 'corporate',
  Intervention: 'corporate',
  Project: 'corporate',
  ProjectImage: 'corporate',
  AdminQuote: 'corporate',
  AdminInvoice: 'corporate',
  CreditNote: 'corporate',
  DocumentCounter: 'corporate',
  Ticket: 'corporate',
  Technician: 'corporate',
  MilestoneKnowledge: 'corporate',
  ReportPhoto: 'corporate',
  Lead: 'corporate',
  Contact: 'corporate',
  Installation: 'corporate',
  AccountingEntry: 'corporate',
  Expense: 'corporate',
  WorkflowApproval: 'corporate',
  Realization: 'corporate',
  Workflow: 'corporate',
  ArchivedDocument: 'corporate',
  Quote: 'deprecated',
  SupportTicket: 'deprecated',

  // Market
  Product: 'market',
  ReconcileRun: 'market',
  PriceMatchRequest: 'market',
  ProductCategory: 'market',
  ProductQuestion: 'market',
  Order: 'market',
  GroupOrder: 'market',
  GroupShareEvent: 'market',
  GroupInterest: 'market',
  Shop: 'market',
  MarketplaceProfile: 'market',
  VendorProfile: 'market',
  GrainsTransaction: 'market',
  Reward: 'market',
  UserReward: 'market',
  WheelSpin: 'market',
  Challenge: 'market',
  UserChallenge: 'market',
  MonthlyContest: 'market',
  DailyCheckIn: 'market',
  Review: 'market',
  ReturnRequest: 'market',
  SourcingRequest: 'market',
  ChinaPurchase: 'market',
  VendorPayout: 'market',
  StockMovement: 'market',
  ShopFollower: 'market',
  AgentJob: 'shared',
  ScrapeJob: 'shared',
  AgentRun: 'shared',
  AgentDecision: 'shared',
  OrderChatMessage: 'deprecated',
  GroupOrderChatMessage: 'deprecated',
  MarketMessage: 'market',
  Campaign: 'market',
  PromoSlide: 'market',
  PromoCode: 'market',
  ExternalSearchLog: 'market',
  ExternalPriceObservation: 'market',
  VisibilityDispatch: 'market',
  NewsletterSubscriber: 'market',
  AmbassadorCommission: 'market',
  PickupPoint: 'market',
  ResellerPreorder: 'market',
  PriceWatchFlag: 'market',

  // Xeuy
  ServiceRequest: 'xeuy',
  ServiceCategory: 'xeuy',
  Service: 'xeuy',
  ServiceReview: 'xeuy',
  Offer: 'xeuy',
  ProviderProfile: 'xeuy',
  ProviderSubscription: 'xeuy',
  ProviderPortfolio: 'xeuy',
  Assignment: 'xeuy',
  DisputeEvidence: 'xeuy',
  DisputeMessage: 'deprecated',
  EscrowTransaction: 'market',
  MissionAuditLog: 'xeuy',
  MissionUnlock: 'xeuy',
  TopupPayment: 'xeuy',
  Wallet: 'xeuy',
  WalletTransaction: 'xeuy',
  AiUsage: 'xeuy',
  WithdrawalRequest: 'xeuy',
  KycRequest: 'xeuy',
  ChatMessage: 'deprecated',
  XeuyMessage: 'xeuy',

  // Shared / socle
  User: 'shared',
  Notification: 'shared',
  InAppNotification: 'shared',
  PushSubscription: 'shared',
  PushToken: 'shared',
  Activity: 'shared',
  AuditLog: 'shared',
  Conversation: 'shared',
  Message: 'deprecated',
  SharedMessage: 'shared',
  Feedback: 'shared',
  PageVisit: 'shared',
  AppConfig: 'shared',
  ScheduledTask: 'shared',
  RefreshToken: 'shared',
  SentEmail: 'shared',
  OtpCode: 'shared',
  Payment: 'shared',
}

// ─── HELPERS ────────────────────────────────────────────────────────────────

function matchPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(prefix + '/')
}

/** Règle la plus spécifique pour un chemin de page. */
export function getPageRule(pathname: string): RouteRule | null {
  return PAGE_RULES.find(r => matchPrefix(pathname, r.prefix)) ?? null
}

/** Règle la plus spécifique pour un chemin d'API. */
export function getApiRule(pathname: string): RouteRule | null {
  return API_RULES.find(r => matchPrefix(pathname, r.prefix)) ?? null
}

/** Domaine d'un chemin (page ou API). null si non déclaré. */
export function getDomainForPath(pathname: string): Domain | null {
  if (pathname.startsWith('/api/')) return getApiRule(pathname)?.domain ?? null
  return getPageRule(pathname)?.domain ?? null
}

/** Domaine d'un modèle Mongoose. */
export function getModelDomain(modelName: string): Domain | null {
  return MODEL_DOMAINS[modelName] ?? null
}
