'use client';

import { useState, useEffect, useMemo, useRef, useCallback, Fragment } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { cn } from '@/lib/utils';
import { formatFcfa } from '../formatFcfa';
import { useSourcingModal } from '../SourcingModalContext';
import { Icon } from '../Icon';
import { Button } from '../Button';
import { ProductCard } from '../ProductCard';
import { ProductGridSkeleton } from '../Skeleton';
import RetryNotice from '../RetryNotice';
import { useQuickAdd } from '../useQuickAdd';
import { mapCatalogItem, mapCategory } from '../data-mappers';
import { PAGE_SIZE, MOQ_BUCKETS, buildCatalogParams, filtersFromParams, type CatalogFilters } from '../catalog-query';
import { getZoneBySlug } from '@/lib/market/zones';
import type { Product, Category } from '../types';

/** Première page du catalogue rendue côté serveur (indexable), pour les filtres d'URL donnés. */
export type CatalogInitialData = {
  filters: CatalogFilters;
  products: Product[];
  total: number;
  hasMore: boolean;
  categories: Category[];
};

export default function ScreenCatalog({ initialData }: { initialData?: CatalogInitialData | null } = {}) {
  const router = useRouter();
  const { open: openSourcing } = useSourcingModal();
  const { quickAdd, toast: quickAddToast } = useQuickAdd();
  const [loading, setLoading] = useState(!initialData);
  const [CATEGORIES, setCATEGORIES] = useState<Category[]>(initialData?.categories ?? []);
  const [CATALOG, setCATALOG] = useState<Product[]>(initialData?.products ?? []);
  const [total, setTotal] = useState(initialData?.total ?? 0);
  const [page, setPage] = useState(initialData ? 1 : 0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(initialData?.hasMore ?? true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const loadGen = useRef(0);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const serverRendered = useRef(Boolean(initialData));

  const [cat, setCat] = useState(initialData?.filters.cat ?? "Tous"); // clé catégorie (slug)
  const [priceRange, setPriceRange] = useState([0, 0]);
  const [moqFilter, setMoqFilter] = useState(initialData?.filters.moq ?? "all");
  const [groupOnly, setGroupOnly] = useState(initialData?.filters.groupOnly ?? false);
  const [zone, setZone] = useState(initialData?.filters.zone ?? '');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [minSave, setMinSave] = useState(0);
  const [sort, setSort] = useState("popular");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [query, setQuery] = useState(initialData?.filters.q ?? "");
  const [queryDeb, setQueryDeb] = useState(initialData?.filters.q ?? "");

  // Debounce recherche (les frappes ne doivent pas relancer un fetch à chaque lettre)
  useEffect(() => {
    const t = setTimeout(() => setQueryDeb(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);

  // Charge une page catalogue (params serveur : recherche, catégorie, tri, groupes)
  const loadPage = useCallback(async (p: number, gen: number, replace: boolean) => {
    const params = buildCatalogParams(p, { cat, q: queryDeb, moq: moqFilter, groupOnly, sort, zone });

    const response = await fetch(`/api/catalog/products?${params}`);
    if (!response.ok) throw new Error('Le catalogue est temporairement indisponible. Vos filtres sont conservés.');
    const res = await response.json();
    if (gen !== loadGen.current) return; // réponse périmée (filtres changés entre-temps)

    if (!Array.isArray(res?.products ?? res?.items)) throw new Error('Les produits n’ont pas pu être chargés.');

    const items = ((res?.products || res?.items || []) as unknown[]).map(mapCatalogItem) as Product[];
    setCATALOG(prev => {
      const base = replace ? [] : prev;
      const seen = new Set(base.map(x => x.id));
      return [...base, ...items.filter(m => !seen.has(m.id))];
    });
    const t = res?.pagination?.total ?? 0;
    setTotal(t);
    setHasMore(res?.pagination?.hasMore ?? false);
    setPage(p);
  }, [cat, queryDeb, groupOnly, sort, moqFilter, zone]);

  // (Re)chargement initial + à chaque changement de filtre côté serveur
  useEffect(() => {
    // Première page déjà rendue par le serveur pour ces filtres : pas de rechargement au montage
    if (serverRendered.current) { serverRendered.current = false; return; }
    const gen = ++loadGen.current;
    setLoading(true);
    setLoadingMore(false);
    setError(null);
    setCATALOG([]);
    setHasMore(true);
    loadPage(1, gen, true)
      .catch(failure => { if (gen === loadGen.current) setError(failure.message); })
      .finally(() => { if (gen === loadGen.current) setLoading(false); });
    return () => { loadGen.current++; };
  }, [loadPage, attempt]);

  // Catégories : une seule fois (elles ne dépendent pas des filtres)
  useEffect(() => {
    if (initialData?.categories?.length) return;
    fetch('/api/catalog/categories').then(r => r.json()).catch(() => null)
      .then(catRes => {
        const catList = catRes?.categories || catRes?.items;
        if (catList?.length) setCATEGORIES(catList.map(mapCategory));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Infinite scroll : le sentinelle charge la page suivante en approchant du bas
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore || loading || loadingMore || error) return;
    const gen = loadGen.current;
    const obs = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) {
        setLoadingMore(true);
        loadPage(page + 1, gen, false).catch(failure => {
          if (gen === loadGen.current) setError(failure.message);
        }).finally(() => {
          if (gen === loadGen.current) setLoadingMore(false);
        });
      }
    }, { rootMargin: '600px' });
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, loading, loadingMore, page, loadPage, error]);

  // Paramètres d'entrée : ?cat=<slug>, ?q=<recherche>, ?moq=<bucket>, ?groupe=1
  // Abonné à useSearchParams : une recherche depuis le header alors qu'on est
  // déjà sur /produits doit répercuter le nouveau terme.
  const searchParams = useSearchParams();
  useEffect(() => {
    const f = filtersFromParams(key => searchParams.get(key));
    setCat(f.cat);
    setQuery(f.q);
    // « lot » = produits vendus par lots (lot minimum > 1), aligné sur l'API
    setMoqFilter(f.moq);
    setGroupOnly(f.groupOnly);
    setZone(f.zone);
  }, [searchParams]);

  // Plage de prix réelle du catalogue (le slider suit le max observé)
  const catalogMaxPrice = useMemo(
    () => Math.max(30000, Math.ceil(Math.max(0, ...CATALOG.map(p => p.price || 0)) / 10000) * 10000),
    [CATALOG]
  );
  const effectivePriceRange: [number, number] = [priceRange[0], priceRange[1] === 0 ? catalogMaxPrice : priceRange[1]];

  // Filtres d'affinage côté client (moq, vérifié, économie, prix) — la catégorie
  // (famille + sous-catégories) est déjà filtrée par l'API.
  const filtered = useMemo(() => {
    return CATALOG.filter((p) => {
      if (p.price < effectivePriceRange[0] || p.price > effectivePriceRange[1]) return false;
      if (moqFilter === "lot" && (p.moq ?? p.minOrderQty ?? 1) <= 1) return false;
      if (moqFilter === "1-4" && (p.moq ?? p.minOrderQty ?? 0) > 4) return false;
      if (moqFilter === "5-9" && ((p.moq ?? p.minOrderQty ?? 0) < 5 || (p.moq ?? p.minOrderQty ?? 0) > 9)) return false;
      if (moqFilter === "10-24" && ((p.moq ?? p.minOrderQty ?? 0) < 10 || (p.moq ?? p.minOrderQty ?? 0) > 24)) return false;
      if (moqFilter === "25+" && (p.moq ?? p.minOrderQty ?? 0) < 25) return false;
      if (groupOnly && !p.hasGroup) return false;
      if (verifiedOnly && !p.verified) return false;
      if ((p.save ?? 0) < minSave) return false;
      return true;
    });
  }, [CATALOG, cat, effectivePriceRange, moqFilter, groupOnly, verifiedOnly, minSave]);

  // Filtres uniquement côté client → le total serveur n'est pas fiable pour le compteur
  // `lot` et `25+` sont entièrement appliqués côté serveur → total fiable
  const clientOnlyFilters = !["all", "lot", "25+"].includes(moqFilter) || verifiedOnly || minSave > 0 ||
    effectivePriceRange[0] > 0 || effectivePriceRange[1] < catalogMaxPrice;
  const displayCount = clientOnlyFilters ? filtered.length : (total || filtered.length);

  // Famille dépliée dans le panneau : la catégorie choisie ou la famille de la sous-catégorie choisie
  const openFamily = CATEGORIES.find(c => c.key === cat || c.subs?.some(s => s.key === cat));
  const catLabel = (key: string) =>
    CATEGORIES.find(c => c.key === key)?.label || openFamily?.subs?.find(s => s.key === key)?.label || key;
  // Familles vides masquées (sauf sélection) dès que les compteurs sont connus
  const hasCounts = CATEGORIES.some(c => c.count > 0);
  const visibleCategories = hasCounts ? CATEGORIES.filter(c => c.count > 0 || c.key === openFamily?.key) : CATEGORIES;

  // Chaque filtre actif est retirable individuellement via sa chip.
  const activeFilters = ([
    cat !== "Tous" && { key: 'cat', label: catLabel(cat), clear: () => setCat("Tous") },
    moqFilter !== "all" && { key: 'moq', label: moqFilter === "lot" ? "Vendu par lot" : `Lot ${moqFilter}`, clear: () => setMoqFilter("all") },
    groupOnly && { key: 'group', label: "Groupe actif", clear: () => setGroupOnly(false) },
    verifiedOnly && { key: 'verified', label: "Vérifiés", clear: () => setVerifiedOnly(false) },
    minSave > 0 && { key: 'save', label: `-${minSave}% min`, clear: () => setMinSave(0) },
    (effectivePriceRange[0] > 0 || effectivePriceRange[1] < catalogMaxPrice) && { key: 'price', label: `${formatFcfa(effectivePriceRange[0])}—${formatFcfa(effectivePriceRange[1])}`, clear: () => setPriceRange([0, 0]) },
  ]).filter((f): f is { key: string; label: string; clear: () => void } => Boolean(f));

  const reset = () => {
    setCat("Tous"); setPriceRange([0, 0]); setMoqFilter("all");
    setGroupOnly(false); setVerifiedOnly(false); setMinSave(0); setQuery("");
  };

  const retry = () => {
    if (!CATALOG.length) { setAttempt(value => value + 1); return; }
    const generation = loadGen.current;
    setError(null);
    setLoadingMore(true);
    loadPage(page + 1, generation, false)
      .catch(failure => { if (generation === loadGen.current) setError(failure.message); })
      .finally(() => { if (generation === loadGen.current) setLoadingMore(false); });
  };

  if (error && CATALOG.length === 0) return <section className="mx-auto max-w-6xl px-4 py-8"><h1 className="text-2xl font-bold">Catalogue</h1><RetryNotice message={error} onRetry={retry}/></section>;

  // Sentinelle de scroll infini — partagée mobile/desktop
  const LoadMore = () => (
    <div ref={sentinelRef} className="flex flex-wrap items-center justify-center gap-2 py-6">
      {error && <RetryNotice message={error} onRetry={retry}/>}
      {loadingMore && (
        <span className="inline-flex items-center gap-2 text-[12px] font-semibold text-slate-500 dark:text-slate-400">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-emerald-600"/>
          Chargement…
        </span>
      )}
      {!loadingMore && !hasMore && CATALOG.length > 0 && (
        <span className="text-[11px] text-slate-400 dark:text-slate-500">Fin du catalogue</span>
      )}
    </div>
  );

  const FiltersPanel = () => (
    <div className="space-y-5 p-4">
      <div>
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Catégorie</p>
        <div className="space-y-1">
          <button onClick={() => setCat("Tous")} className={cn("flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[12px] font-semibold", cat === "Tous" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800")}>
            <span>Toutes</span><span className="text-[11px] tabular-nums text-slate-400">{total || CATALOG.length}</span>
          </button>
          {visibleCategories.map((c) => (
            <Fragment key={c.key}>
              <button onClick={() => setCat(c.key)} className={cn("flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[12px] font-semibold", cat === c.key ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800")}>
                <span className="flex min-w-0 items-center gap-1.5"><Icon name={c.icon} size={12}/><span className="truncate">{c.label}</span></span>
                <span className="text-[11px] tabular-nums text-slate-400">{c.count}</span>
              </button>
              {openFamily?.key === c.key && (c.subs ?? []).filter(s => s.count > 0 || s.key === cat || !hasCounts).map((s) => (
                <button key={s.key} onClick={() => setCat(s.key)} className={cn("ml-4 flex w-[calc(100%-1rem)] items-center justify-between rounded-lg border-l border-slate-200 px-2.5 py-1 text-[12px] dark:border-slate-700", cat === s.key ? "bg-emerald-50 font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800")}>
                  <span className="truncate">{s.label}</span>
                  <span className="text-[11px] tabular-nums text-slate-400">{s.count}</span>
                </button>
              ))}
            </Fragment>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Prix</p>
        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1 tabular-nums">
          <span>{formatFcfa(effectivePriceRange[0])}</span>
          <span>{formatFcfa(effectivePriceRange[1])}</span>
        </div>
        <input type="range" min="0" max={catalogMaxPrice} step="1000" value={effectivePriceRange[1]} onChange={e => setPriceRange([0, +e.target.value])} className="w-full accent-emerald-600"/>
      </div>

      <div>
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Lot minimum</p>
        <div className="grid grid-cols-2 gap-1.5">
          {[["all","Tous"],["lot","Par lot (2+)"],["1-4","1-4"],["5-9","5-9"],["10-24","10-24"],["25+","25+"]].map(([k,l]) => (
            <button key={k} onClick={() => setMoqFilter(k)} className={cn("rounded-lg py-1.5 text-[11px] font-semibold", moqFilter === k ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300")}>
              {l}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Options</p>
        <label className="flex items-center gap-2 py-1.5 cursor-pointer">
          <input type="checkbox" checked={groupOnly} onChange={e => setGroupOnly(e.target.checked)} className="h-4 w-4 rounded accent-violet-600"/>
          <span className="text-[12px] font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1"><Icon name="users" size={12} className="text-violet-600 dark:text-violet-400"/>Groupe actif</span>
        </label>
        <label className="flex items-center gap-2 py-1.5 cursor-pointer">
          <input type="checkbox" checked={verifiedOnly} onChange={e => setVerifiedOnly(e.target.checked)} className="h-4 w-4 rounded accent-emerald-600"/>
          <span className="text-[12px] font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1"><Icon name="shield" size={12} className="text-emerald-600 dark:text-emerald-400"/>Fournisseur vérifié</span>
        </label>
      </div>

      <div>
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Économie</p>
        <div className="grid grid-cols-4 gap-1.5">
          {[[0,"Tous"],[20,"-20%"],[30,"-30%"],[40,"-40%"]].map(([v,l]) => (
            <button key={v} onClick={() => setMinSave(Number(v))} className={cn("rounded-lg py-1.5 text-[11px] font-semibold", minSave === Number(v) ? "bg-red-600 text-white" : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300")}>
              {l}
            </button>
          ))}
        </div>
      </div>

      {activeFilters.length > 0 && (
        <Button variant="secondary" size="sm" onClick={reset} className="w-full">
          <Icon name="x" size={14}/>Réinitialiser {activeFilters.length} filtre{activeFilters.length > 1 ? "s" : ""}
        </Button>
      )}
    </div>
  );

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-5 md:px-6">
        <div className="h-10 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
        <ProductGridSkeleton count={8} className="mt-4" />
      </div>
    );
  }

  // Catalogue réellement vide (aucune recherche ni filtre serveur) : proposer la
  // seule action utile (sourcing). Avec une recherche/filtre sans résultat, on
  // garde la vue normale : barre de recherche effaçable + état « aucun résultat ».
  const hasServerFilter = !!queryDeb || cat !== 'Tous' || groupOnly || moqFilter !== 'all' || !!zone;
  if (CATALOG.length === 0 && !hasServerFilter) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center px-6 py-20 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
          <Icon name="package" size={26} />
        </span>
        <p className="mt-4 text-[15px] font-extrabold text-slate-900 dark:text-white">Catalogue momentanément vide</p>
        <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">
          Dites-nous ce que vous cherchez : notre équipe en Chine vous répond sous 24h ouvrées.
        </p>
        <Button variant="violet" size="md" className="mt-5" onClick={openSourcing}>
          <Icon name="camera" size={14} />Demander un sourcing
        </Button>
      </div>
    );
  }

  const activeZone = zone ? getZoneBySlug(zone) : undefined;

  return (
    <>
      <div className="min-h-full bg-slate-50 dark:bg-slate-950">

        {/* Tri + filtres : barre sticky sous le header. La recherche vit dans
            le header (SearchAutocomplete) — pas de second champ ici. */}
        <div className="sticky top-[var(--mkt-header-h,0px)] z-20 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-950/95">
          <div className="mx-auto max-w-6xl px-4 py-2.5 md:px-6 md:py-3">
            <div className="flex flex-wrap items-center gap-2 md:flex-nowrap md:gap-3">
              {activeZone && (
                <div className="flex min-w-0 flex-1 basis-full items-center gap-2 rounded-xl bg-violet-50 px-3 py-2 dark:bg-violet-950/40 md:basis-auto">
                  <activeZone.Icon size={14} className="flex-shrink-0 text-violet-700 dark:text-violet-400"/>
                  <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-violet-800 dark:text-violet-300">{activeZone.title} — {activeZone.subtitle}</span>
                  <button onClick={() => router.push('/produits')} aria-label="Quitter la zone" className="grid h-6 w-6 flex-shrink-0 place-items-center rounded-full text-violet-700 hover:bg-violet-100 dark:text-violet-300 dark:hover:bg-violet-900/60"><Icon name="x" size={12}/></button>
                </div>
              )}
              {query && (
                <div className="flex min-w-0 flex-1 basis-full items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 dark:bg-emerald-950/40 md:basis-auto">
                  <Icon name="search" size={14} className="flex-shrink-0 text-emerald-700 dark:text-emerald-400"/>
                  <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-emerald-800 dark:text-emerald-300">« {query} »</span>
                  <button onClick={() => { setQuery(''); router.push('/produits'); }} aria-label="Effacer la recherche" className="grid h-6 w-6 flex-shrink-0 place-items-center rounded-full text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/60"><Icon name="x" size={12}/></button>
                </div>
              )}
              <div className="flex w-full items-center gap-2 md:w-auto">
                <button onClick={() => setFiltersOpen(true)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-sm font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300 lg:hidden">
                  <Icon name="filter" size={12}/>Filtres
                  {activeFilters.length > 0 && <span className="grid h-4 w-4 place-items-center rounded-full bg-emerald-600 text-[11px] text-white tabular-nums">{activeFilters.length}</span>}
                </button>
                <select aria-label="Trier les produits" value={sort} onChange={e => setSort(e.target.value)} className="min-h-11 min-w-0 flex-1 rounded-lg bg-slate-100 border-0 px-3 py-2 text-sm font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300 md:flex-none md:border md:border-slate-200 md:bg-white md:font-semibold md:outline-none md:dark:border-slate-700 md:dark:bg-slate-900 md:dark:text-white">
                  <option value="popular">Populaires</option>
                  <option value="price_asc">Prix croissant</option>
                  <option value="price_desc">Prix décroissant</option>
                  <option value="save">+ d&apos;économies</option>
                  <option value="new">Récents</option>
                </select>
              </div>
            </div>
            {activeFilters.length > 0 && (
              <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1 -mx-4 px-4 md:mx-0 md:flex-wrap md:gap-2 md:px-0">
                {activeFilters.map(f => (
                  <button key={f.key} onClick={f.clear} aria-label={`Retirer le filtre ${f.label}`} className="flex-shrink-0 inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] md:text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-900 dark:text-emerald-300">
                    {f.label}<Icon name="x" size={10}/>
                  </button>
                ))}
                <button onClick={reset} className="flex-shrink-0 text-[11px] font-bold text-slate-500 dark:text-slate-400 underline">Tout effacer</button>
              </div>
            )}
          </div>
        </div>

        <div className="mx-auto max-w-6xl px-4 py-4 md:px-6 md:py-6">
          {/* Fil d'ariane + titre : desktop uniquement */}
          <div className="mb-4 flex items-baseline justify-between">
            <div>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mb-1">
                <Link href="/" className="cursor-pointer">Accueil</Link><Icon name="chevronRight" size={12}/><span className="text-slate-700 dark:text-slate-300">Catalogue</span>
              </div>
              <h1 className="text-2xl font-extrabold tracking-normal text-slate-900 dark:text-white">
                {cat === "Tous" ? "Tous les produits" : catLabel(cat)}
              </h1>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400"><b className="text-slate-900 dark:text-white tabular-nums">{displayCount}</b> produit{displayCount > 1 ? "s" : ""} trouvé{displayCount > 1 ? "s" : ""}</p>
            </div>
          </div>

          <div className="lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-6">
            {/* Sidebar filtres : desktop uniquement (mobile = bottom sheet) */}
            <aside className="sticky top-[calc(var(--mkt-header-h,0px)+12px)] hidden self-start dark:border-slate-800 lg:block">
              {FiltersPanel()}
            </aside>

            <div>
              {filtered.length === 0 && (!hasMore || CATALOG.length >= PAGE_SIZE * 3) ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border-slate-200 px-6 py-16 text-center md:border md:bg-white md:p-16 dark:border-slate-800 dark:md:bg-slate-900">
                  <div className="grid h-20 w-20 md:h-24 md:w-24 place-items-center rounded-full bg-slate-100 dark:bg-slate-800 mb-4">
                    <Icon name="search" size={32} className="text-slate-400"/>
                  </div>
                  <p className="text-[14px] md:text-[16px] font-extrabold text-slate-900 dark:text-white">
                    {query ? <>Aucun résultat pour « {query} »</> : 'Aucun produit avec ces filtres'}
                  </p>
                  <p className="mt-1 text-[12px] md:text-sm text-slate-500 dark:text-slate-400 max-w-xs md:max-w-md">
                    {query ? 'Vérifiez l’orthographe, élargissez la recherche ou faites-nous sourcer ce produit.' : 'Essayez d’élargir vos filtres ou envoyez une demande de sourcing.'}
                  </p>
                  <div className="mt-4 md:mt-6 flex flex-col md:flex-row gap-2 md:gap-3 w-full md:w-auto max-w-xs">
                    <Button variant="secondary" size="md" onClick={() => { reset(); if (query) router.push('/produits'); }}>
                      {query ? 'Effacer la recherche' : 'Réinitialiser les filtres'}
                    </Button>
                    <Button variant="violet" size="md" onClick={() => openSourcing(query ? { source: 'text', title: query, description: query } : undefined)}><Icon name="camera" size={14}/>Trouvez-moi ce produit</Button>
                  </div>
                </div>
              ) : filtered.length === 0 ? (
                /* Filtres client restrictifs : le chargement continue en arrière-plan */
                <div>{LoadMore()}</div>
              ) : (
                <Fragment>
                  <p className="mb-3 text-[11px] font-semibold text-slate-500 dark:text-slate-400 md:hidden"><b className="text-slate-900 dark:text-white tabular-nums">{displayCount}</b> produit{displayCount > 1 ? "s" : ""}</p>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4">
                    {filtered.map((p) => <ProductCard key={p.id} product={p} onQuickAdd={quickAdd} href={`/produits/${p.id}`} onClick={() => router.push(`/produits/${p.id}`)}/>)}
                  </div>
                  <div className="mt-4 hidden items-center justify-center md:flex">
                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">Affichage {filtered.length} / {displayCount}</span>
                  </div>
                  {LoadMore()}
                </Fragment>
              )}
            </div>
          </div>
        </div>

        {/* Bottom sheet filtres — mobile uniquement */}
        {filtersOpen && (
          <div className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden" onClick={() => setFiltersOpen(false)}>
            <div className="absolute bottom-0 left-0 right-0 max-h-[85%] rounded-t-2xl bg-white dark:bg-slate-950 overflow-hidden" onClick={e => e.stopPropagation()}>
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-4 py-3">
                <p className="text-[14px] font-extrabold text-slate-900 dark:text-white">Filtres</p>
                <button aria-label="Fermer les filtres" onClick={() => setFiltersOpen(false)} className="grid h-11 w-11 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><Icon name="x" size={18}/></button>
              </div>
              <div className="overflow-y-auto max-h-[calc(85vh-56px-64px)]">
                {FiltersPanel()}
              </div>
              <div className="border-t border-slate-200 dark:border-slate-800 p-3 flex gap-2">
                <Button variant="secondary" size="md" onClick={reset} className="flex-1">Réinitialiser</Button>
                <Button variant="primary" size="md" onClick={() => setFiltersOpen(false)} className="flex-1">Voir {displayCount}</Button>
              </div>
            </div>
          </div>
        )}
      </div>
      {quickAddToast}
    </>
  );
}
