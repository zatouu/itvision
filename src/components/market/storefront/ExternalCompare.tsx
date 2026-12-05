'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, ExternalLink, Loader2, MapPin } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from './Button';
import { CardImage } from './CardImage';
import { formatFcfa } from './formatFcfa';
import { useSourcingModal } from './SourcingModalContext';

interface ExternalProduct {
  url?: string;
  merchant?: string;
  name?: string;
  image?: string;
  originalPrice?: number;
  currency?: string;
  priceFcfa?: number;
}

interface ExternalMatch {
  id?: string;
  name?: string;
  image?: string;
  priceAmount?: number | null;
  deliveredTotal?: number | null;
  deliveredDuration?: string | null;
  visualScore?: number;
  confidence?: string;
}

interface CompareExternalResponse {
  success?: boolean;
  error?: string;
  external?: ExternalProduct;
  matches?: ExternalMatch[];
  matchConfidence?: 'high' | 'medium' | 'low' | 'none' | string;
  priceMatch?: { outcome?: string; message?: string };
}

const positiveNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;

function isValidUrl(value: string) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function merchantOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '') || 'site externe';
  } catch {
    return 'site externe';
  }
}

function externalPriceLabel(external: ExternalProduct) {
  const fcfa = positiveNumber(external.priceFcfa);
  if (fcfa) return formatFcfa(fcfa);
  const original = positiveNumber(external.originalPrice);
  if (!original) return 'Prix non lu';
  const formatted = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(original);
  return `${formatted}${external.currency ? ` ${external.currency}` : ''}`;
}

function externalFcfaValue(external: ExternalProduct) {
  const direct = positiveNumber(external.priceFcfa);
  if (direct) return direct;
  const currency = (external.currency || '').toUpperCase();
  if (currency === 'FCFA' || currency === 'XOF') return positiveNumber(external.originalPrice);
  return null;
}

function matchPrice(match: ExternalMatch) {
  return positiveNumber(match.deliveredTotal) ?? positiveNumber(match.priceAmount);
}

function Thumb({ image, alt }: { image?: string; alt: string }) {
  return (
    <span className="relative block h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-white ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
      <CardImage sources={[image]} alt={alt} />
    </span>
  );
}

function ExternalCard({ external, fallbackUrl }: { external: ExternalProduct; fallbackUrl: string }) {
  const url = external.url && isValidUrl(external.url) ? external.url : fallbackUrl;
  const merchant = external.merchant || merchantOf(url);
  const name = external.name || 'Produit externe';
  return (
    <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
      <div className="flex items-start gap-3">
        <Thumb image={external.image} alt={name} />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Chez {merchant}</p>
          {url && isValidUrl(url) ? (
            <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="mt-1 line-clamp-2 text-[13px] font-semibold leading-tight text-slate-900 hover:underline dark:text-white [overflow-wrap:anywhere]">
              {name}
              <ExternalLink className="ml-1 inline h-3 w-3 align-[-1px] text-slate-400" aria-hidden />
            </a>
          ) : (
            <p className="mt-1 line-clamp-2 text-[13px] font-semibold leading-tight text-slate-900 dark:text-white [overflow-wrap:anywhere]">{name}</p>
          )}
        </div>
      </div>
      <p className="mt-3 text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">{externalPriceLabel(external)}</p>
    </div>
  );
}

function DdmMatchCard({ match }: { match: ExternalMatch }) {
  const id = match.id || '';
  const name = match.name || 'Produit DDM';
  const href = `/produits/${encodeURIComponent(id)}`;
  const delivered = positiveNumber(match.deliveredTotal);
  // Prix principal = marchandise (frais DDM inclus, transport exclu) : seule
  // base comparable au prix externe, qui est marchandise seule. Le total livré
  // est affiché séparément, avec son libellé.
  const merch = positiveNumber(match.priceAmount) ?? matchPrice(match);
  return (
    <div className="min-w-0 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900/70 dark:bg-emerald-950/20">
      <div className="flex items-start gap-3">
        <Thumb image={match.image} alt={name} />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">Chez DDM</p>
          <Link href={href} className="mt-1 line-clamp-2 block text-[13px] font-semibold leading-tight text-slate-900 hover:underline dark:text-white [overflow-wrap:anywhere]">
            {name}
          </Link>
        </div>
      </div>
      <p className="mt-3 text-lg font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300">{merch ? formatFcfa(merch) : '—'}</p>
      {delivered ? (
        <p className="mt-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          ≈ {formatFcfa(delivered)} livré à Dakar, tout compris{match.deliveredDuration ? ` (${match.deliveredDuration})` : ''}
        </p>
      ) : merch ? (
        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Prix avant estimation du transport</p>
      ) : null}
      <Link href={href} className="mt-2 inline-flex min-h-9 items-center text-[12px] font-bold text-emerald-700 underline underline-offset-2 dark:text-emerald-300">
        Voir le produit
      </Link>
    </div>
  );
}

function CompareResult({ result, fallbackUrl, onSourcing }: { result: CompareExternalResponse; fallbackUrl: string; onSourcing: () => void }) {
  const external = result.external || {};
  const matches = (Array.isArray(result.matches) ? result.matches : [])
    .filter((match): match is ExternalMatch => !!match && typeof match.id === 'string' && match.id.length > 0);
  const confidence = result.matchConfidence || 'none';
  const weakMatch = confidence === 'low' || confidence === 'none';
  const bestMatch = !weakMatch && matches.length > 0 ? matches[0] : null;

  if (!bestMatch) {
    return (
      <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-900/70 dark:bg-amber-950/30">
        <div className="flex items-start gap-2">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-amber-900 dark:text-amber-200">Aucun équivalent exact trouvé</p>
            <p className="mt-1 text-[12px] leading-relaxed text-amber-800 dark:text-amber-300/90">
              Nous n’avons pas identifié ce produit avec assez de certitude dans le catalogue DDM.
            </p>
          </div>
        </div>
        <div className="mt-3">
          <ExternalCard external={external} fallbackUrl={fallbackUrl} />
        </div>
        {matches.length > 0 && (
          <div className="mt-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Pistes proches</p>
            <ul className="mt-2 space-y-2">
              {matches.slice(0, 3).map(match => {
                const total = matchPrice(match);
                return (
                  <li key={match.id} className="flex items-center justify-between gap-3 rounded-lg bg-white px-3 py-2 text-sm dark:bg-slate-900">
                    <Link href={`/produits/${encodeURIComponent(match.id || '')}`} className="min-w-0 flex-1 truncate font-semibold text-slate-800 hover:underline dark:text-slate-100">
                      {match.name || 'Produit DDM'}
                    </Link>
                    <span className="shrink-0 text-[12px] font-bold tabular-nums text-emerald-700 dark:text-emerald-300">{total ? formatFcfa(total) : '—'}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <Button type="button" variant="outline" size="sm" className="mt-3 w-full sm:w-auto" onClick={onSourcing}>
          Demander le sourcing de ce lien
        </Button>
      </div>
    );
  }

  const externalPrice = externalFcfaValue(external);
  // Verdict marchandise-contre-marchandise : le prix externe extrait est
  // marchandise SEULE (sans livraison internationale ni douane). Comparer au
  // total livré DDM serait défavorable et trompeur — la base honnête est le
  // prix marchandise DDM. La direction reste conservative : le coût réel
  // externe est plus élevé, donc l'économie réelle est au moins celle affichée
  // quand DDM gagne.
  const ddmPrice = positiveNumber(bestMatch.priceAmount) ?? matchPrice(bestMatch);
  const delta = externalPrice && ddmPrice ? externalPrice - ddmPrice : null;
  const merchant = external.merchant || merchantOf(external.url && isValidUrl(external.url) ? external.url : fallbackUrl);

  return (
    <div className="mt-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <ExternalCard external={external} fallbackUrl={fallbackUrl} />
        <DdmMatchCard match={bestMatch} />
      </div>
      {delta !== null && externalPrice ? (
        <div className={cn(
          'mt-3 rounded-xl px-3 py-2',
          delta > 0
            ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
            : delta < 0
              ? 'bg-amber-50 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200'
              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
        )}>
          <p className="text-sm font-semibold">
            {delta > 0
              ? `vous économisez ${formatFcfa(delta)} (−${Math.round((delta / externalPrice) * 100)} %)`
              : delta < 0
                ? `plus cher chez nous de ${formatFcfa(Math.abs(delta))} — mais livraison, douane et garantie comprises`
                : 'prix équivalent — avec livraison, douane et garantie comprises chez DDM'}
          </p>
          <p className="mt-0.5 text-[11px] opacity-80">Comparaison marchandise contre marchandise, hors frais de livraison et douane côté {merchant}.</p>
          {delta < 0 && result.priceMatch?.message && (
            <p className="mt-2 rounded-lg bg-white/70 px-2.5 py-2 text-[12px] font-semibold text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100">
              🏷️ Garantie meilleur prix : {result.priceMatch.message}
            </p>
          )}
          {delta < 0 && !result.priceMatch?.message && (
            <p className="mt-2 text-[11px] font-semibold opacity-90">
              Trouvé moins cher ? Laissez votre numéro ci-dessus — on vérifie et on s’aligne ou on fait mieux.
            </p>
          )}
        </div>
      ) : (
        <p className="mt-3 rounded-xl bg-slate-100 px-3 py-2 text-[12px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          Le prix externe n’a pas pu être converti en FCFA : la comparaison reste indicative.
        </p>
      )}
    </div>
  );
}

export default function ExternalCompare({ productName }: { productName?: string }) {
  const { open: openSourcing } = useSourcingModal();
  const [expanded, setExpanded] = useState(false);
  const [url, setUrl] = useState('');
  const [submittedUrl, setSubmittedUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<CompareExternalResponse | null>(null);
  const [contact, setContact] = useState('');
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (expanded) inputRef.current?.focus();
  }, [expanded]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = url.trim();
    if (!isValidUrl(trimmed)) {
      setError('Collez un lien http(s) valide.');
      setResult(null);
      return;
    }
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const response = await fetch('/api/catalog/compare-external', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed, contact: contact.trim() || undefined }),
      });
      const data = await response.json().catch(() => null) as CompareExternalResponse | null;
      if (!response.ok || data?.success === false) {
        throw new Error(data?.error || 'Impossible de comparer ce lien pour le moment.');
      }
      if (!data?.success || !data.external) {
        throw new Error('La réponse de comparaison est incomplète.');
      }
      setResult(data);
      setSubmittedUrl(trimmed);
    } catch (failure) {
      setError(failure instanceof Error && failure.message ? failure.message : 'Impossible de comparer ce lien pour le moment.');
    } finally {
      setLoading(false);
    }
  };

  const requestSourcing = () => {
    const externalUrl = result?.external?.url || submittedUrl || url.trim();
    const merchant = result?.external?.merchant || merchantOf(externalUrl);
    openSourcing({
      source: 'link',
      externalUrl,
      title: result?.external?.name || productName || 'Produit vu ailleurs',
      description: `Produit vu chez ${merchant} : ${externalUrl}`,
    });
  };

  if (!expanded) {
    return (
      <section className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50/80 p-3 dark:border-slate-700 dark:bg-slate-900/60">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
              <MapPin className="h-4 w-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-bold text-slate-900 dark:text-white">Vous l’avez vu ailleurs ?</p>
              <p className="mt-0.5 text-[12px] leading-snug text-slate-500 dark:text-slate-400">Moins cher ailleurs ? Collez le lien — on s’aligne ou on fait mieux.</p>
            </div>
          </div>
          <Button type="button" variant="outline" size="sm" className="w-full shrink-0 sm:w-auto" onClick={() => setExpanded(true)}>
            Comparer
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby={`${inputId}-title`} className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50/80 p-3 dark:border-slate-700 dark:bg-slate-900/60">
      <div className="flex items-start gap-2.5">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
          <MapPin className="h-4 w-4" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id={`${inputId}-title`} className="text-[13px] font-bold text-slate-900 dark:text-white">Vous l’avez vu ailleurs ?</h2>
          <p className="mt-0.5 text-[12px] leading-snug text-slate-500 dark:text-slate-400">Moins cher ailleurs ? Collez le lien — on s’aligne ou on fait mieux.</p>
        </div>
      </div>
      <form className="mt-3 flex flex-col gap-2 sm:flex-row" onSubmit={submit}>
        <label htmlFor={inputId} className="sr-only">Lien externe</label>
        <input
          ref={inputRef}
          id={inputId}
          type="url"
          inputMode="url"
          autoComplete="url"
          required
          value={url}
          onChange={event => setUrl(event.target.value)}
          placeholder="https://exemple.com/produit…"
          aria-invalid={!!error}
          aria-describedby={error ? `${inputId}-error` : undefined}
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
        />
        <Button type="submit" variant="primary" size="md" disabled={loading} className="w-full shrink-0 sm:w-auto">
          {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {loading ? 'Lecture de la page…' : 'Comparer les prix'}
        </Button>
      </form>
      <input
        type="text"
        inputMode="tel"
        autoComplete="tel"
        value={contact}
        onChange={event => setContact(event.target.value)}
        placeholder="Votre numéro (facultatif) — pour la réponse garantie prix"
        aria-label="Numéro de contact facultatif"
        className="mt-2 min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
      />
      {error && (
        <p id={`${inputId}-error`} role="alert" className="mt-2 text-sm font-semibold text-red-700 dark:text-red-300">{error}</p>
      )}
      {result && <CompareResult result={result} fallbackUrl={submittedUrl || url.trim()} onSourcing={requestSourcing} />}
    </section>
  );
}
