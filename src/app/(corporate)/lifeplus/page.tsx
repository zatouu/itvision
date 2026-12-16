import { Metadata } from 'next'
import Header from '@/components/Header'
import Footer from '@/components/Footer'
import {
  KeyRound,
  MessageSquareText,
  Zap,
  LayoutDashboard,
  DoorOpen,
  Sparkles,
  Building2,
  Hotel,
  CheckCircle,
  ArrowRight,
  Phone,
  ShieldCheck,
  WifiOff,
  Wallet,
  Clock,
  TrendingDown,
  BedDouble,
  CreditCard,
  Languages,
  Plug,
  Lock,
} from 'lucide-react'
import Link from 'next/link'
import { corporatePage } from '@/lib/seo'

export const metadata: Metadata = corporatePage(
  '/lifeplus',
  'Life+ — Plateforme hôtelière intelligente pour hôtels et résidences',
  'Check-in sans réception, codes d\'accès automatiques, concierge virtuel en français, wolof et anglais, économies d\'énergie mesurées en FCFA. Life+ fonctionne même sans internet.',
)

const painPoints = [
  {
    icon: TrendingDown,
    title: 'L\'énergie gaspillée se chiffre',
    description:
      'La climatisation représente 60 à 70 % de la consommation d\'une chambre — et tourne des heures dans des chambres vides. Au tarif professionnel SENELEC, une seule clim oubliée gaspille 2 000 à 2 700 FCFA par jour.',
    figure: '1,2 M FCFA/mois',
    figureLabel: 'de gaspillage potentiel sur 20 chambres',
  },
  {
    icon: Clock,
    title: 'La réception cumule trois métiers',
    description:
      'Check-in, remise des clés, réponses aux mêmes questions — jour et nuit. Chaque arrivée tardive mobilise une équipe qui pourrait accueillir au lieu d\'administrer.',
    figure: '24h/7j',
    figureLabel: 'de disponibilité exigée par les voyageurs',
  },
  {
    icon: WifiOff,
    title: 'Les solutions cloud meurent sans internet',
    description:
      'Les plateformes de gestion 100 % cloud s\'arrêtent à la première coupure. Or à Dakar, internet coupe — au moment précis où un client attend devant sa porte.',
    figure: '0 min',
    figureLabel: 'de tolérance du client devant sa chambre',
  },
  {
    icon: KeyRound,
    title: 'Les clés et badges coûtent à l\'invisible',
    description:
      'Badges perdus, clés copiées, serrures dont personne ne connaît l\'état de batterie avant la panne. Chaque incident est une nuit d\'exploitation perturbée.',
    figure: '15 %',
    figureLabel: 'de batterie sur une serrure : qui le sait avant la panne ?',
  },
]

const experiences = [
  {
    icon: DoorOpen,
    title: 'L\'enregistrement sans file d\'attente',
    description:
      'Le client reçoit avant son arrivée un message unique : numéro de chambre, code d\'accès personnel valable pour la durée exacte de son séjour, et identifiants WiFi. La porte s\'ouvre, pas la réception. Au départ, le code expire de lui-même.',
    tags: ['SMS & WhatsApp', 'Code temporisé', 'WiFi inclus'],
  },
  {
    icon: MessageSquareText,
    title: 'Le concierge virtuel multilingue',
    description:
      'Le client demande sur son téléphone, dans sa langue — français, wolof ou anglais : un restaurant, un taxi, des serviettes, la clim. L\'assistant recommande vos partenaires, transmet les demandes à la bonne équipe, à 3 h du matin comme à midi.',
    tags: ['Français · Wolof · Anglais', 'IA embarquée', 'Vos partenaires'],
  },
  {
    icon: Sparkles,
    title: 'L\'entrée en chambre scénarisée',
    description:
      'La première ouverture de la porte déclenche la scène d\'accueil : lumières chaleureuses, climatisation réglée. L\'effet « grande chaîne » — sans le prix d\'une grande chaîne.',
    tags: ['Scènes d\'ambiance', 'Automatisation'],
  },
  {
    icon: Zap,
    title: 'L\'énergie mesurée en francs, en direct',
    description:
      'Les capteurs remontent la consommation réelle de chaque chambre. Votre console affiche ce que chaque kilowatt coûte en FCFA, à votre tarif SENELEC — et la coupure automatique sur détection de présence transforme la mesure en économies.',
    tags: ['Coût FCFA temps réel', 'Détection de présence', 'Capteurs sans travaux'],
  },
  {
    icon: LayoutDashboard,
    title: 'La console qui simplifie le travail des équipes',
    description:
      'Demandes clients triées, ménage ordonné automatiquement aux départs, état de chaque chambre et batterie de chaque serrure en un coup d\'œil — sur téléphone. Votre réception redevient un accueil, pas un standard téléphonique.',
    tags: ['Ménage automatisé', 'Alertes batterie', 'Mobile'],
  },
  {
    icon: Lock,
    title: 'Le contrôle d\'accès maîtrisé',
    description:
      'Ouverture à distance depuis la réception pour un client bloqué, codes staff planifiés (ménage 9h-15h uniquement), journal complet des accès : qui est entré, quand, avec quel code.',
    tags: ['Journal d\'accès', 'Codes staff', 'Ouverture à distance'],
  },
]

const editions = [
  {
    icon: Building2,
    name: 'Life+ Résidences',
    audience: 'Appartements meublés & résidences de standing',
    description:
      'Pensée pour les séjours courts et longs : arrivées autonomes sans réception permanente, facturation énergie pour les longs séjours, gestion centralisée de plusieurs bâtiments.',
    highlights: [
      'Check-in 100 % autonome, même sans personnel sur place',
      'Suivi énergie par appartement — facturable au locataire longue durée',
      'Accès prestataires (ménage, maintenance) planifiés et tracés',
      'Multi-bâtiments depuis une seule console',
    ],
  },
  {
    icon: Hotel,
    name: 'Life+ Hôtellerie',
    audience: 'Hôtels & maisons d\'hôtes',
    description:
      'Pensée pour l\'exploitation quotidienne : flux check-in/check-out fluide, ménage synchronisé avec les départs, synchronisation avec vos canaux de réservation.',
    highlights: [
      'Synchronisation avec votre PMS et vos outils internes (iCal, API, SOAP)',
      'Ménage déclenché automatiquement au check-out',
      'Concierge virtuel qui répond aux questions récurrentes',
      'Cartes hôtelières physiques en option, pour les clients qui préfèrent',
    ],
  },
]

const tiers = [
  {
    name: 'Essentiel',
    price: '7 000',
    unit: 'FCFA / chambre / mois',
    positioning: 'Vos serrures deviennent un système vivant',
    features: [
      'Tableau de bord centralisé des serrures',
      'Codes PIN par séjour, envoyés par SMS/WhatsApp',
      'Numéro de chambre + WiFi dans le même message',
      'Journal d\'accès complet',
      'Alertes batterie proactives',
      'Codes staff planifiés (ménage, maintenance)',
      'Ouverture à distance depuis la réception',
    ],
    highlighted: false,
  },
  {
    name: 'Professionnel',
    price: '13 000',
    unit: 'FCFA / chambre / mois',
    positioning: 'Le self check-in complet et l\'expérience client',
    features: [
      'Tout l\'Essentiel, plus :',
      'Self check-in / check-out intégral',
      'Portail client web — aucune application à installer',
      'Concierge IA français, wolof, anglais',
      'Bouton « ouvrir ma porte » dans le portail client',
      'Ménage automatisé au départ',
      'Synchronisation avec votre PMS et vos outils internes (iCal, API, SOAP)',
      'Paiement en ligne — vers vos propres comptes Wave / Orange Money',
    ],
    highlighted: true,
  },
  {
    name: 'Premium',
    price: '20 000',
    unit: 'FCFA / chambre / mois',
    positioning: 'L\'énergie et l\'automatisation complète',
    features: [
      'Tout le Professionnel, plus :',
      'Consommation énergie par chambre en FCFA, temps réel',
      'Économiseur automatique : chambre vide, clim coupée',
      'Facturation énergie longue durée — mesure réelle ou prépayée au locataire',
      'Suivi consommation eau',
      'Rapports & analytics d\'exploitation',
      'Alertes intrusion temps réel',
    ],
    highlighted: false,
    note: 'Capteurs et matériel de mesure en sus, dimensionnés à l\'audit — pose sans travaux.',
  },
]

const comparison = [
  { label: 'Internet coupé', cloud: 'Tout s\'arrête', lifeplus: 'Rien ne change — les codes ouvrent toujours' },
  { label: 'Données clients', cloud: 'Serveurs tiers à l\'étranger', lifeplus: 'Hébergées dans votre établissement' },
  { label: 'Paiements en ligne', cloud: 'Commissionnés par la plateforme', lifeplus: 'Vers vos propres comptes Wave / Orange Money' },
  { label: 'Recommandations clients', cloud: 'Partenaires de la plateforme', lifeplus: 'Vos partenaires, vos prix' },
  { label: 'Langues', cloud: 'Français, anglais', lifeplus: 'Français, anglais — et wolof' },
]

const pilotSteps = [
  {
    step: '1',
    title: 'Une ou deux chambres équipées',
    description: 'Installation en conditions réelles d\'accueil — avec vos serrures connectées si elles sont compatibles, ou celles que nous installons.',
  },
  {
    step: '2',
    title: '30 jours d\'exploitation réelle',
    description: 'Vos clients, vos équipes, vos coupures internet. La plateforme tourne, nous observons ensemble.',
  },
  {
    step: '3',
    title: 'Un bilan chiffré',
    description: 'Économies mesurées en FCFA, demandes traitées par le concierge, temps gagné à la réception, retours clients.',
  },
  {
    step: '4',
    title: 'Vous décidez avec des chiffres',
    description: 'Pas de promesses à croire : des mesures à lire. Le déploiement se décide sur pièce.',
  },
]

export default function LifePlusPage() {
  return (
    <main>
      <Header />

      {/* Hero */}
      <section className="relative page-content bg-gradient-to-br from-stone-900 via-slate-900 to-emerald-950 text-white overflow-hidden">
        <div className="absolute inset-0 opacity-10" style={{ backgroundImage: 'radial-gradient(circle at 20% 50%, rgba(16,185,129,0.4) 0%, transparent 50%), radial-gradient(circle at 80% 20%, rgba(20,184,166,0.3) 0%, transparent 50%)' }} />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-24 md:py-32">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 px-4 py-2 rounded-full text-sm font-semibold mb-8">
              <BedDouble className="h-4 w-4" />
              Plateforme hôtelière — un produit IT Vision
            </div>
            <h1 className="text-4xl md:text-6xl font-bold leading-tight mb-6">
              Life<span className="text-emerald-400">+</span> — l&apos;hôtellerie qui fonctionne{' '}
              <span className="bg-gradient-to-r from-emerald-400 to-teal-300 bg-clip-text text-transparent">
                même quand internet s&apos;arrête
              </span>
            </h1>
            <p className="text-xl text-stone-300 leading-relaxed mb-10">
              Check-in sans réception, codes d&apos;accès automatiques, concierge virtuel en français,
              wolof et anglais, économies d&apos;énergie mesurées en FCFA. Sur un boîtier local qui ne
              dépend de rien — pour hôtels, résidences et appartements de standing.
            </p>
            <div className="flex flex-col sm:flex-row gap-4">
              <a
                href="https://wa.me/221774133440?text=Bonjour, je souhaite une démonstration de la plateforme Life+ pour mon établissement.%0A- Nom de l%27établissement:%0A- Type (hôtel, résidence, appartements):%0A- Nombre de chambres/appartements:%0AMerci"
                target="_blank"
                rel="noopener noreferrer"
                className="bg-emerald-500 hover:bg-emerald-600 text-white px-8 py-4 rounded-lg font-semibold transition-all duration-300 inline-flex items-center justify-center shadow-lg hover:shadow-xl transform hover:-translate-y-1"
              >
                <svg className="h-5 w-5 mr-2" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893A11.821 11.821 0 0020.885 3.488" />
                </svg>
                Demander une démonstration
              </a>
              <a
                href="#offres"
                className="border-2 border-white/40 text-white px-8 py-4 rounded-lg font-semibold hover:bg-white hover:text-stone-900 transition-all duration-300 inline-flex items-center justify-center"
              >
                Voir les offres
                <ArrowRight className="h-5 w-5 ml-2" />
              </a>
            </div>
            <div className="mt-10 flex flex-wrap gap-x-8 gap-y-3 text-sm text-stone-400">
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-400" /> Données hébergées chez vous
              </span>
              <span className="inline-flex items-center gap-2">
                <Languages className="h-4 w-4 text-emerald-400" /> Français · Wolof · Anglais
              </span>
              <span className="inline-flex items-center gap-2">
                <WifiOff className="h-4 w-4 text-emerald-400" /> Opérationnel hors-ligne
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Le constat */}
      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold text-stone-900 mb-4">
              Le constat que tout hôtelier sénégalais connaît
            </h2>
            <p className="text-lg text-stone-600 max-w-3xl mx-auto">
              Quatre réalités qui coûtent cher chaque jour — et qu&apos;une plateforme pensée pour
              le terrain peut enfin adresser.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {painPoints.map((point, index) => {
              const IconComponent = point.icon
              return (
                <div key={index} className="bg-stone-50 rounded-2xl border border-stone-100 p-8 hover:shadow-lg transition-shadow">
                  <div className="flex items-center justify-center w-12 h-12 bg-gradient-to-br from-emerald-500 to-teal-600 rounded-xl mb-5">
                    <IconComponent className="h-6 w-6 text-white" />
                  </div>
                  <h3 className="text-xl font-bold text-stone-900 mb-3">{point.title}</h3>
                  <p className="text-stone-600 leading-relaxed mb-5">{point.description}</p>
                  <div className="border-t border-stone-200 pt-4">
                    <div className="text-2xl font-bold text-emerald-600">{point.figure}</div>
                    <div className="text-sm text-stone-500">{point.figureLabel}</div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* Les expériences */}
      <section className="py-20 bg-gradient-to-br from-stone-50 via-white to-emerald-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold text-stone-900 mb-4">
              Ce que vos clients et vos équipes vivront
            </h2>
            <p className="text-lg text-stone-600 max-w-3xl mx-auto">
              Six expériences concrètes, pas des promesses de brochure — chacune tourne aujourd&apos;hui
              sur la plateforme.
            </p>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {experiences.map((exp, index) => {
              const IconComponent = exp.icon
              return (
                <div key={index} className="bg-white rounded-2xl shadow-lg border border-stone-100 p-8 hover:shadow-xl transition-shadow">
                  <div className="flex items-start gap-5">
                    <div className="flex items-center justify-center w-12 h-12 bg-gradient-to-br from-emerald-500 to-teal-600 rounded-xl flex-shrink-0">
                      <IconComponent className="h-6 w-6 text-white" />
                    </div>
                    <div className="flex-1">
                      <h3 className="text-xl font-bold text-stone-900 mb-3">{exp.title}</h3>
                      <p className="text-stone-600 leading-relaxed mb-4">{exp.description}</p>
                      <div className="flex flex-wrap gap-2">
                        {exp.tags.map((tag, tagIndex) => (
                          <span key={tagIndex} className="bg-emerald-50 text-emerald-700 border border-emerald-100 px-3 py-1 rounded-full text-xs font-medium">
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* Deux éditions */}
      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold text-stone-900 mb-4">
              Une plateforme, deux éditions
            </h2>
            <p className="text-lg text-stone-600 max-w-3xl mx-auto">
              Une résidence de standing n&apos;opère pas comme un hôtel. Life+ s&apos;adapte à votre
              modèle d&apos;exploitation — pas l&apos;inverse.
            </p>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {editions.map((edition, index) => {
              const IconComponent = edition.icon
              return (
                <div key={index} className="rounded-2xl overflow-hidden border border-stone-100 shadow-lg">
                  <div className="bg-gradient-to-r from-emerald-600 to-teal-600 p-6 text-white">
                    <div className="flex items-center gap-3 mb-3">
                      <div className="flex items-center justify-center w-12 h-12 bg-white/20 backdrop-blur-sm rounded-xl">
                        <IconComponent className="h-6 w-6 text-white" />
                      </div>
                      <div>
                        <h3 className="text-2xl font-bold">{edition.name}</h3>
                        <p className="text-white/90 text-sm font-medium">{edition.audience}</p>
                      </div>
                    </div>
                    <p className="text-white/95 leading-relaxed">{edition.description}</p>
                  </div>
                  <div className="bg-white p-6">
                    <div className="space-y-3">
                      {edition.highlights.map((highlight, hlIndex) => (
                        <div key={hlIndex} className="flex items-start">
                          <CheckCircle className="h-5 w-5 text-emerald-600 mr-3 mt-0.5 flex-shrink-0" />
                          <span className="text-stone-700">{highlight}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* Offres / Tiers */}
      <section id="offres" className="scroll-mt-28 py-20 bg-gradient-to-br from-stone-900 via-slate-900 to-emerald-950 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold mb-4">
              Trois offres, une seule exigence : la mesure
            </h2>
            <p className="text-lg text-stone-300 max-w-3xl mx-auto">
              Redevance mensuelle par chambre, sans surprise. Vous possédez déjà des serrures
              connectées compatibles ? L&apos;Essentiel et le Professionnel s&apos;installent sans
              aucun matériel supplémentaire.
            </p>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {tiers.map((tier, index) => (
              <div
                key={index}
                className={`rounded-2xl overflow-hidden ${
                  tier.highlighted
                    ? 'bg-gradient-to-b from-emerald-500/20 to-teal-500/10 border-2 border-emerald-400 shadow-2xl shadow-emerald-500/20 scale-[1.02]'
                    : 'bg-white/5 border border-white/10'
                }`}
              >
                <div className="p-8">
                  {tier.highlighted && (
                    <div className="inline-block bg-emerald-500 text-white px-3 py-1 rounded-full text-xs font-bold mb-4">
                      Recommandé
                    </div>
                  )}
                  <h3 className="text-2xl font-bold mb-1">{tier.name}</h3>
                  <p className="text-stone-300 text-sm mb-6">{tier.positioning}</p>
                  <div className="mb-6">
                    <div className="flex items-baseline gap-2">
                      <span className="text-sm text-stone-400">à partir de</span>
                      <span className="text-4xl font-bold text-emerald-400">{tier.price}</span>
                    </div>
                    <span className="text-sm text-stone-400">{tier.unit}</span>
                  </div>
                  <div className="space-y-3 mb-6">
                    {tier.features.map((feature, fIndex) => (
                      <div key={fIndex} className="flex items-start">
                        <CheckCircle className="h-5 w-5 text-emerald-400 mr-3 mt-0.5 flex-shrink-0" />
                        <span className="text-stone-200 text-sm">{feature}</span>
                      </div>
                    ))}
                  </div>
                  {tier.note && (
                    <p className="text-xs text-stone-400 border-t border-white/10 pt-4">{tier.note}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-12 text-center">
            <p className="text-stone-400 text-sm max-w-2xl mx-auto">
              Installation et formation de vos équipes : forfait unique à la mise en service, dimensionné
              selon votre établissement. Engagement annuel : deux mois offerts.
            </p>
          </div>
        </div>
      </section>

      {/* Paiements souverains */}
      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div>
              <div className="flex items-center justify-center w-12 h-12 bg-gradient-to-br from-emerald-500 to-teal-600 rounded-xl mb-6">
                <Wallet className="h-6 w-6 text-white" />
              </div>
              <h2 className="text-3xl md:text-4xl font-bold text-stone-900 mb-6">
                Votre argent reste chez vous
              </h2>
              <p className="text-lg text-stone-600 leading-relaxed mb-6">
                Le paiement en ligne du séjour — acompte ou solde — arrive directement sur{' '}
                <strong>vos propres comptes marchands Wave et Orange Money</strong>. Life+ ne touche
                jamais un franc de votre chiffre d&apos;affaires : ni intermédiaire, ni commission
                cachée, ni délai de reversement.
              </p>
              <div className="space-y-3">
                {[
                  'Comptes marchands de votre établissement, branchés en configuration',
                  'Paiement confirmé → code d\'accès envoyé automatiquement',
                  'Orange Money et Wave, les moyens de paiement que vos clients utilisent déjà',
                ].map((item, index) => (
                  <div key={index} className="flex items-start">
                    <CheckCircle className="h-5 w-5 text-emerald-600 mr-3 mt-0.5 flex-shrink-0" />
                    <span className="text-stone-700">{item}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              {[
                { icon: CreditCard, title: '0 %', text: 'de commission sur vos encaissements' },
                { icon: Clock, title: '0 jour', text: 'de délai de reversement' },
                { icon: ShieldCheck, title: '100 %', text: 'des flux vers vos comptes marchands' },
                { icon: Plug, title: '2 min', text: 'pour brancher Wave ou Orange Money' },
              ].map((stat, index) => {
                const IconComponent = stat.icon
                return (
                  <div key={index} className="bg-stone-50 rounded-2xl border border-stone-100 p-6 text-center">
                    <IconComponent className="h-8 w-8 text-emerald-600 mx-auto mb-3" />
                    <div className="text-2xl font-bold text-stone-900 mb-1">{stat.title}</div>
                    <div className="text-sm text-stone-600">{stat.text}</div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Offline-first / comparaison */}
      <section className="py-20 bg-stone-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold text-stone-900 mb-4">
              Pourquoi Life+ plutôt qu&apos;une plateforme cloud
            </h2>
            <p className="text-lg text-stone-600 max-w-3xl mx-auto">
              Un boîtier discret dans votre local technique pilote tout. Les codes d&apos;accès sont
              validés par l&apos;algorithme embarqué dans chaque serrure : même internet coupé, même
              serveur éteint, vos clients entrent.
            </p>
          </div>
          <div className="max-w-4xl mx-auto overflow-x-auto rounded-2xl shadow-lg border border-stone-200">
            <table className="w-full min-w-[640px] bg-white">
              <thead>
                <tr className="bg-stone-900 text-white">
                  <th scope="col" className="text-left px-6 py-4 font-semibold"><span className="sr-only">Critère</span></th>
                  <th scope="col" className="text-left px-6 py-4 font-semibold">Solutions cloud</th>
                  <th scope="col" className="text-left px-6 py-4 font-semibold text-emerald-400">Life+</th>
                </tr>
              </thead>
              <tbody>
                {comparison.map((row, index) => (
                  <tr key={index} className={index % 2 === 0 ? 'bg-stone-50' : 'bg-white'}>
                    <td className="px-6 py-4 font-medium text-stone-900">{row.label}</td>
                    <td className="px-6 py-4 text-stone-500">{row.cloud}</td>
                    <td className="px-6 py-4 text-stone-900 font-medium">{row.lifeplus}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Pilote */}
      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <div className="inline-block mb-4">
              <span className="bg-emerald-100 text-emerald-700 px-4 py-2 rounded-full text-sm font-semibold">
                Offre pilote
              </span>
            </div>
            <h2 className="text-3xl md:text-4xl font-bold text-stone-900 mb-4">
              Ne nous croyez pas : mesurez
            </h2>
            <p className="text-lg text-stone-600 max-w-3xl mx-auto">
              Nous ne demandons pas de confiance aveugle. Nous proposons trente jours d&apos;exploitation
              réelle, suivis d&apos;un bilan chiffré.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
            {pilotSteps.map((step, index) => (
              <div key={index} className="relative bg-stone-50 rounded-2xl border border-stone-100 p-6">
                <div className="flex items-center justify-center w-10 h-10 bg-gradient-to-br from-emerald-500 to-teal-600 rounded-full text-white font-bold mb-4">
                  {step.step}
                </div>
                <h3 className="text-lg font-bold text-stone-900 mb-2">{step.title}</h3>
                <p className="text-stone-600 text-sm leading-relaxed">{step.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA final */}
      <section className="py-20 bg-gradient-to-br from-emerald-600 via-teal-600 to-emerald-700 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-3xl md:text-5xl font-bold mb-6">
            Vos serrures sont installées. Il manque la plateforme.
          </h2>
          <p className="text-xl text-white/90 mb-4 max-w-3xl mx-auto">
            Vous exploitez déjà des serrures connectées ? Si elles sont compatibles, l&apos;Essentiel
            et le Professionnel se déploient sans toucher à votre matériel. Sinon, nous équipons — pose sans travaux,
            une chambre en moins d&apos;une heure.
          </p>
          <p className="text-white/80 mb-10 max-w-2xl mx-auto">
            Audit gratuit de votre parc existant : état des serrures, batteries, couverture réseau —
            avant même de parler contrat.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <a
              href="https://wa.me/221774133440?text=Bonjour, je souhaite un audit gratuit de mon établissement pour Life+.%0A- Nom de l%27établissement:%0A- Type (hôtel, résidence, appartements):%0A- Nombre de chambres/appartements:%0A- Serrures connectées déjà installées (oui/non):%0AMerci"
              target="_blank"
              rel="noopener noreferrer"
              className="bg-white text-emerald-600 px-8 py-4 rounded-lg font-semibold hover:bg-stone-100 transition-all duration-300 inline-flex items-center justify-center shadow-lg hover:shadow-xl transform hover:-translate-y-1"
            >
              <svg className="h-5 w-5 mr-2" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893A11.821 11.821 0 0020.885 3.488" />
              </svg>
              Audit gratuit par WhatsApp
            </a>
            <Link
              href="/contact"
              className="border-2 border-white text-white px-8 py-4 rounded-lg font-semibold hover:bg-white hover:text-emerald-600 transition-all duration-300 inline-flex items-center justify-center"
            >
              Être rappelé par un expert
              <ArrowRight className="h-5 w-5 ml-2" />
            </Link>
            <a
              href="tel:+221774133440"
              className="border-2 border-white/50 text-white px-8 py-4 rounded-lg font-semibold hover:bg-white/10 transition-all duration-300 inline-flex items-center justify-center"
            >
              <Phone className="h-5 w-5 mr-2" />
              +221 77 413 34 40
            </a>
          </div>
        </div>
      </section>

      <Footer />
    </main>
  )
}
