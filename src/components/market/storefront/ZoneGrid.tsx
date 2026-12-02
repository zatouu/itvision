'use client';
// Cartes zonales de l'accueil DDM+ — univers thématiques transverses
// (« Zone Geek », « Espace IoT »…) qui rassemblent des produits au-delà
// des catégories. Titres et liens rendus immédiatement (config statique) ;
// visuels et compteurs chargés en tâche de fond depuis le catalogue.
// Mobile : rail horizontal à snap (pattern Alibaba) — desktop : grille 3 colonnes.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CATALOG_ZONES, type CatalogZone } from '@/lib/market/zones';
import { isVideoUrl } from '@/lib/media';

type ZoneStats = { images: string[]; total: number };

function ZoneProductImage({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className="h-full w-full object-contain p-1.5"
    />
  );
}

function ZoneCard({ zone, stats, loading }: { zone: CatalogZone; stats?: ZoneStats; loading: boolean }) {
  const images = (stats?.images ?? []).slice(0, 4);
  return (
    <Link
      href={`/produits?zone=${zone.slug}`}
      className="group flex w-[78vw] max-w-[330px] flex-shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:border-zinc-800 dark:bg-zinc-900 sm:w-[300px] lg:w-auto lg:max-w-none"
    >
      {/* En-tête dégradé : univers + promesse */}
      <div className={cn('relative overflow-hidden bg-gradient-to-br p-4 text-white', zone.gradient)}>
        <zone.Icon aria-hidden strokeWidth={1.2} className="pointer-events-none absolute -right-4 -top-4 h-24 w-24 rotate-12 text-white/15 transition-transform group-hover:rotate-0" />
        <span className="relative z-10 flex items-center gap-1.5 text-base font-extrabold leading-snug sm:text-lg">
          {zone.title}
          <ArrowRight size={15} aria-hidden className="transition-transform group-hover:translate-x-1" />
        </span>
        <span className="relative z-10 mt-0.5 block text-xs font-medium text-white/85">{zone.subtitle}</span>
      </div>

      {/* Visuels produits du catalogue — tuiles blanches façon Alibaba */}
      <div className="grid grid-cols-4 gap-1.5 p-2.5">
        {loading && images.length === 0
          ? Array.from({ length: 4 }).map((_, i) => (
              <span key={i} className="aspect-square animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800" />
            ))
          : images.map((src, i) => (
              <span key={i} className="aspect-square overflow-hidden rounded-xl border border-zinc-100 bg-white dark:border-zinc-800 dark:bg-zinc-950">
                <ZoneProductImage src={src} />
              </span>
            ))}
        {!loading && images.length === 0 && (
          <span className="col-span-4 grid aspect-[4/1] place-items-center text-zinc-300 dark:text-zinc-700">
            <zone.Icon size={28} strokeWidth={1.2} aria-hidden />
          </span>
        )}
      </div>

      {/* Pied : volume réel du catalogue */}
      <div className="mt-auto flex items-center justify-between px-3.5 pb-3">
        <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
          {stats && stats.total > 0 ? `${stats.total} produit${stats.total > 1 ? 's' : ''}` : 'Explorer la sélection'}
        </span>
        <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">Explorer</span>
      </div>
    </Link>
  );
}

export default function ZoneGrid() {
  const [statsByZone, setStatsByZone] = useState<Record<string, ZoneStats>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    // Une requête compacte par zone — cache catalogue côté serveur, exécution parallèle.
    Promise.all(
      CATALOG_ZONES.map(async zone => {
        try {
          const response = await fetch(`/api/catalog/products?zone=${zone.slug}&limit=10&compact=1&sortBy=rating-desc`);
          if (!response.ok) return null;
          const data = await response.json();
          const items = data?.products ?? data?.items ?? [];
          const images = items
            .map((p: any) => p?.image)
            .filter((src: unknown): src is string => typeof src === 'string' && src.length > 0 && !isVideoUrl(src))
            .filter((src: string, i: number, arr: string[]) => arr.indexOf(src) === i);
          return { slug: zone.slug, stats: { images, total: data?.pagination?.total ?? 0 } };
        } catch {
          return null;
        }
      })
    ).then(results => {
      if (cancelled) return;
      const next: Record<string, ZoneStats> = {};
      for (const entry of results) if (entry) next[entry.slug] = entry.stats;
      setStatsByZone(next);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="scrollbar-hide -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-1 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-3 lg:gap-4 lg:overflow-visible lg:px-0 lg:pb-0">
      {CATALOG_ZONES
        // Zone sans aucun produit au catalogue : impasse commerciale, on la masque
        // (undefined = requête en échec, on garde la carte — elle reste cliquable).
        .filter(zone => !(statsByZone[zone.slug] && statsByZone[zone.slug].total === 0))
        .map(zone => (
          <ZoneCard key={zone.slug} zone={zone} stats={statsByZone[zone.slug]} loading={loading} />
        ))}
    </div>
  );
}
