// Zones thématiques de la vitrine DDM+ — univers transverses qui rassemblent des
// produits au-delà des catégories (« Zone Geek », « Espace IoT »…).
// Une zone sert à la fois de carte sur l'accueil et de filtre catalogue (?zone=<slug>) :
// la correspondance est calculée côté serveur (catégories OU mots-clés nom/tags/tagline).
import { Cpu, Gamepad2, ShieldCheck, Sun, Headphones, Wrench, type LucideIcon } from 'lucide-react';

export type CatalogZone = {
  slug: string;
  title: string;
  subtitle: string;
  keywords: string[];
  categories: string[];
  Icon: LucideIcon;
  /** Dégradé Tailwind de la carte (from-/via-/to-). */
  gradient: string;
};

export const CATALOG_ZONES: CatalogZone[] = [
  {
    slug: 'espace-iot',
    title: 'Espace IoT',
    subtitle: 'Maison connectée & objets smart',
    keywords: ['tuya', 'zigbee', 'smart life', 'connecté', 'connectée', 'domotique', 'connecte'],
    categories: ['domotique'],
    Icon: Cpu,
    gradient: 'from-cyan-600 via-sky-600 to-blue-700',
  },
  {
    slug: 'zone-geek',
    title: 'Zone Geek',
    subtitle: 'Gaming, gadgets & setup',
    keywords: ['gaming', 'gamer', 'rgb', 'drone', 'gadget', 'mécanique', 'mecanique', 'usb'],
    categories: ['informatique'],
    Icon: Gamepad2,
    gradient: 'from-violet-600 via-purple-600 to-fuchsia-700',
  },
  {
    slug: 'securite-pro',
    title: 'Sécurité Pro',
    subtitle: 'Caméras & vidéosurveillance',
    keywords: [],
    categories: ['securite'],
    Icon: ShieldCheck,
    gradient: 'from-emerald-600 via-teal-600 to-cyan-700',
  },
  {
    slug: 'energie-solaire',
    title: 'Énergie & Solaire',
    subtitle: 'Onduleurs, batteries & panneaux',
    keywords: ['solaire', 'onduleur', 'photovoltaïque', 'photovoltaique'],
    categories: ['energie'],
    Icon: Sun,
    gradient: 'from-amber-500 via-orange-500 to-red-600',
  },
  {
    slug: 'audio-hifi',
    title: 'Audio & Hi-Fi',
    subtitle: 'Écouteurs, casques & enceintes',
    keywords: ['écouteurs', 'ecouteurs', 'casque', 'enceinte', 'earbuds', 'tws'],
    categories: [],
    Icon: Headphones,
    gradient: 'from-rose-500 via-pink-600 to-fuchsia-700',
  },
  {
    slug: 'brico-pro',
    title: 'Brico Pro',
    subtitle: 'Outillage & équipement',
    keywords: [],
    categories: ['bricolage'],
    Icon: Wrench,
    gradient: 'from-slate-600 via-zinc-600 to-stone-700',
  },
];

export function getZoneBySlug(slug: string): CatalogZone | undefined {
  const normalized = slug.trim().toLowerCase();
  return CATALOG_ZONES.find(zone => zone.slug === normalized);
}
