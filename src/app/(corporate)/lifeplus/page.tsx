import Header from '@/components/Header'
import Footer from '@/components/Footer'
import { corporatePage } from '@/lib/seo'

export const metadata = corporatePage(
  '/lifeplus',
  'Life+ by IT Vision — Gestion des hôtels et résidences à Dakar',
  'Préparez les arrivées, coordonnez le ménage et la maintenance et suivez les coûts en FCFA. Découvrez le catalogue Life+ et demandez une démonstration.',
)

const demo = `https://wa.me/221774133440?text=${encodeURIComponent('Bonjour, je souhaite une démonstration Life+ pour mon établissement.')}`
const offers = [
  ['Essentiel', '7 000', 'Accès et séjours', 'Inventaire par logement et suivi des séjours. Codes temporaires, historique et remontée des batteries à valider avec vos serrures connectées.'],
  ['Professionnel', '13 000', 'Accueil et équipes', 'Essentiel, portail client, assistant numérique, ménage et maintenance. À tester en pilote : envoi du numéro de chambre, du code et des identifiants Wi-Fi par SMS ou WhatsApp.'],
  ['Premium', '20 000', 'Énergie et confort', 'Professionnel et mesure des kWh sur les circuits équipés. Estimation des coûts en FCFA à votre tarif. Les automatismes de climatisation nécessitent une étude spécifique.'],
]

export default function LifePlusPage() {
  return (
    <>
      <Header />
      <main className="page-content bg-stone-50 text-stone-900 dark:bg-slate-950 dark:text-white">
        <section className="bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 text-white">
          <div className="mx-auto grid max-w-7xl gap-12 px-6 py-16 lg:grid-cols-2 lg:items-center lg:px-10 lg:py-24">
            <div>
              <p className="mb-6 text-sm font-semibold uppercase tracking-widest text-emerald-300">Life+ by IT Vision · Dakar</p>
              <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Une chambre se libère.<br /><span className="text-emerald-300">Qui prépare la suite ?</span></h1>
              <p className="my-7 max-w-lg text-lg leading-relaxed text-stone-200">
                Suivez les arrivées, les départs et les demandes des clients sur une même console. La réception sait ce qui reste à faire avant de remettre les clés.
              </p>
              <div className="flex flex-wrap items-center gap-5">
                <a href={demo} className="rounded-xl bg-emerald-300 px-5 py-3 font-semibold text-slate-950 hover:bg-emerald-200">Demander une démo sur WhatsApp</a>
                <a href="/LifePlus-Catalogue.pdf" download className="underline underline-offset-4">Télécharger le catalogue PDF</a>
              </div>
            </div>
            <figure className="rounded-2xl bg-white p-6 text-slate-900 shadow-xl sm:p-9">
              <figcaption className="border-b pb-5 text-sm font-semibold uppercase tracking-widest text-emerald-800">Suite 12 · Exemple de journée</figcaption>
              <ol>
                {[
                  ['11 h', 'Réception', 'Le départ est confirmé. La suite passe au ménage.'],
                  ['12 h', 'Maintenance', 'L’équipe vérifie la climatisation signalée par le client.'],
                  ['14 h', 'Accueil', 'Le ménage est terminé et la climatisation vérifiée. La suite est prête.'],
                ].map(([time, team, action]) => (
                  <li key={time} className="flex gap-5 border-b py-5 last:border-0 last:pb-0">
                    <span className="shrink-0 font-semibold tabular-nums text-emerald-800">{time}</span>
                    <div><strong>{team}</strong><p className="mt-1 text-slate-600">{action}</p></div>
                  </li>
                ))}
              </ol>
            </figure>
          </div>
        </section>
        <div className="mx-auto max-w-7xl px-6 py-14 lg:px-10">
          <section className="grid gap-8 md:grid-cols-2">
            <div>
              <h2 className="mb-3 text-3xl font-semibold">Life+ Résidences</h2>
              <p>Préparez les arrivées tardives, suivez les prolongations et coordonnez les prestataires. Pour les longs séjours, identifiez les logements les plus consommateurs grâce aux capteurs adaptés.</p>
            </div>
            <div>
              <h2 className="mb-3 text-3xl font-semibold">Life+ Hôtellerie</h2>
              <p>Donnez aux équipes de réception et d’étage une vue commune des séjours. Le client consulte les informations pratiques et transmet ses demandes depuis son téléphone, sans installer d’application.</p>
            </div>
          </section>
          <section id="offres" className="mt-16 scroll-mt-32">
            <h2 className="text-3xl font-semibold">Trois formules par chambre ou appartement</h2>
            <div className="my-6 grid gap-5 lg:grid-cols-3">
              {offers.map(([name, price, title, description]) => (
                <div key={name} className={`rounded-2xl border p-6 ${name === 'Professionnel' ? 'border-emerald-700 bg-emerald-950 text-white' : 'border-stone-300 dark:border-slate-700'}`}>
                  <h3 className="text-xl font-semibold">{name}</h3>
                  <p className="my-5">Dès <strong className="text-3xl">{price}</strong> FCFA / mois</p>
                  <strong>{title}</strong>
                  <p className="mt-2 leading-relaxed">{description}</p>
                </div>
              ))}
            </div>
            <p>Tarifs indicatifs. Le devis précise la mise en service, la formation, le matériel complémentaire — facturé séparément, il reste votre propriété — et les frais des services tiers. Facturation minimum : trois chambres par établissement.</p>
          </section>
          <section className="mt-14 border-t pt-10">
            <h2 className="text-3xl font-semibold">Un pilote de 15 jours sur une ou deux unités</h2>
            <div className="my-6 grid gap-6 md:grid-cols-2">
              <p><strong>Sur place.</strong> Nous vérifions les serrures connectées et la couverture des passerelles. Les commandes à distance dépendent d’Internet. Nous convenons avec vous de la procédure de secours.</p>
              <p><strong>Avec vos outils.</strong> Nous étudions les interfaces de votre logiciel hôtelier (PMS, API, SOAP ou iCal) et la possibilité de raccorder vos propres comptes marchands Wave ou Orange Money. Chaque intégration est à confirmer.</p>
            </div>
            <p>Au bilan : temps de préparation des arrivées, demandes d’assistance et délai de remise à disposition des logements.</p>
            <a href={demo} className="mt-6 inline-block rounded-xl bg-emerald-800 px-6 py-3 font-semibold text-white hover:bg-emerald-900">Préparer mon pilote avec IT Vision</a>
          </section>
        </div>
      </main>
      <Footer />
    </>
  )
}
