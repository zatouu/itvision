'use client';
// Cartes zonales compactes — univers thématiques (« Zone Geek », « Espace IoT »…).
// Deux présentations partageant les mêmes données (cache module, une seule requête
// par zone) : `ZonePanel` = grille verticale intégrée à la bande hero sur desktop,
// `ZoneGrid` = rail horizontal compact sur mobile/tablette.
// Les vignettes flottent en permanence (effet vivant façon 1688) et se déploient au survol.
import { useEffect, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CATALOG_ZONES, type CatalogZone } from '@/lib/market/zones';
import { isVideoUrl } from '@/lib/media';

type ZoneStats = { images: string[]; total: number };

// Cache module : les deux présentations (panel desktop + rail mobile) partagent
// les mêmes promesses — une seule requête réseau par zone quoi qu'il arrive.
const zoneFetchCache = new Map<string, Promise<ZoneStats | null>>();

function fetchZoneStats(slug: string): Promise<ZoneStats | null> {
  let cached = zoneFetchCache.get(slug);
  if (!cached) {
    cached = (async () => {
      try {
        const response = await fetch(`/api/catalog/products?zone=${slug}&limit=10&compact=1&sortBy=rating-desc`);
        if (!response.ok) return null;
        const data = await response.json();
        const items = data?.products ?? data?.items ?? [];
        const images: string[] = items
          .map((p: any) => p?.image)
          .filter((src: unknown): src is string => typeof src === 'string' && src.length > 0 && !isVideoUrl(src))
          .filter((src: string, i: number, arr: string[]) => arr.indexOf(src) === i);
        return { images, total: data?.pagination?.total ?? 0 };
      } catch {
        return null;
      }
    })();
    zoneFetchCache.set(slug, cached);
  }
  return cached;
}

function useZoneStats() {
  const [statsByZone, setStatsByZone] = useState<Record<string, ZoneStats>>({});
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    Promise.all(CATALOG_ZONES.map(async zone => ({ slug: zone.slug, stats: await fetchZoneStats(zone.slug) }))).then(results => {
      if (cancelled) return;
      const next: Record<string, ZoneStats> = {};
      for (const entry of results) if (entry.stats) next[entry.slug] = entry.stats;
      setStatsByZone(next);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, []);
  return { statsByZone, loading };
}

function ZoneProductImage({ src, className }: { src: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)}
      className={cn('h-full w-full object-contain p-1', className)} />
  );
}

/** Carte compacte : dégradé doux, vignettes flottantes animées, volume réel. */
function ZoneMiniCard({ zone, stats, index }: { zone: CatalogZone; stats?: ZoneStats; index: number }) {
  const images = (stats?.images ?? []).slice(0, 2);
  return (
    <Link
      href={`/produits?zone=${zone.slug}`}
      className={cn(
        'group relative flex min-h-[84px] w-[210px] flex-shrink-0 snap-start items-center gap-2.5 overflow-hidden rounded-2xl bg-gradient-to-br p-2.5 pr-1.5 text-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 lg:w-auto',
        zone.gradient,
      )}
    >
      <span className="min-w-0 flex-1 pl-0.5">
        <span className="flex items-center gap-1 text-[13px] font-extrabold leading-tight">
          <zone.Icon size={13} aria-hidden className="shrink-0" />
          <span className="truncate">{zone.title}</span>
        </span>
        <span className="mt-0.5 block truncate text-[10px] font-medium text-white/80">{zone.subtitle}</span>
        <span className="mt-1 flex items-center gap-1 text-[10px] font-bold text-white/95">
          {stats && stats.total > 0 ? `${stats.total} produit${stats.total > 1 ? 's' : ''}` : 'Explorer'}
          <ArrowRight size={10} aria-hidden className="transition-transform group-hover:translate-x-0.5" />
        </span>
      </span>
      {/* Vignettes superposées — flottement continu décalé, éclosion au survol */}
      <span className="relative flex h-14 w-[72px] shrink-0 items-center" aria-hidden>
        {images.length === 0 && (
          <zone.Icon size={26} strokeWidth={1.4} className="ml-auto mr-2 text-white/40" />
        )}
        {images.map((src, i) => (
          <span
            key={src}
            className={cn(
              'zone-float absolute right-0 h-12 w-12 overflow-hidden rounded-xl bg-white shadow-md transition-transform duration-300',
              i === 0 ? 'z-10 -rotate-6 group-hover:-rotate-12 group-hover:-translate-x-2' : 'translate-x-[-14px] rotate-6 group-hover:rotate-12',
            )}
            style={{ '--float-delay': `${(index * 0.7 + i * 1.3).toFixed(1)}s` } as CSSProperties}
          >
            <ZoneProductImage src={src} />
          </span>
        ))}
      </span>
    </Link>
  );
}

const FLOAT_STYLE = (
  <style>{`
    @media (prefers-reduced-motion: no-preference) {
      @keyframes zone-float-bob {
        0%, 100% { transform: translateY(0) }
        50% { transform: translateY(-4px) }
      }
      .zone-float img { animation: zone-float-bob 3.2s ease-in-out infinite; animation-delay: var(--float-delay, 0s) }
      .group:hover .zone-float img { animation-play-state: paused }
    }
  `}</style>
);

function useVisibleZones() {
  const { statsByZone, loading } = useZoneStats();
  // Zone sans aucun produit : impasse commerciale, masquée — sauf si la requête a échoué (pas de stats).
  const zones = CATALOG_ZONES.filter(zone => !(statsByZone[zone.slug] && statsByZone[zone.slug].total === 0));
  return { zones, statsByZone, loading };
}

/** Rail mobile/tablette — cartes compactes bord à bord. */
export function ZoneGrid() {
  const { zones, statsByZone } = useVisibleZones();
  return (
    <div className="scrollbar-hide -mx-4 flex snap-x snap-mandatory gap-2.5 overflow-x-auto scroll-px-4 px-4 pb-1 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:mx-0 lg:px-0">
      {FLOAT_STYLE}
      {zones.map((zone, index) => (
        <ZoneMiniCard key={zone.slug} zone={zone} stats={statsByZone[zone.slug]} index={index} />
      ))}
    </div>
  );
}

/** Panneau desktop intégré à la bande hero : grille 2×3 calée sur la hauteur du carrousel. */
export function ZonePanel({ className }: { className?: string }) {
  const { zones, statsByZone } = useVisibleZones();
  return (
    <aside aria-label="Univers produits" className={cn('grid grid-cols-2 content-stretch gap-2.5', className)}>
      {FLOAT_STYLE}
      {zones.map((zone, index) => (
        <ZoneMiniCard key={zone.slug} zone={zone} stats={statsByZone[zone.slug]} index={index} />
      ))}
    </aside>
  );
}
