import Link from 'next/link';
import { cn } from '@/lib/utils';
import { formatFcfa } from './formatFcfa';
import { CardImage } from './CardImage';
import { Icon } from './Icon';

export interface SimilarCompareItem {
  id: string;
  name: string;
  image?: string;
  href?: string;
  current?: boolean;
  price?: number | null;
  deliveredTotal?: number | null;
  deliveredDuration?: string | null;
  minOrderQty?: number | null;
  rating?: number | null;
  reviewCount?: number | null;
}

const positiveNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;

const productCellClass = (item: SimilarCompareItem, extra?: string) => cn(
  'snap-start border-l border-slate-200 px-3 py-3 align-middle dark:border-slate-800',
  item.current && 'bg-violet-50/50 dark:bg-violet-950/20',
  extra
);

function RatingValue({ rating, reviewCount }: { rating?: number | null; reviewCount?: number | null }) {
  const safeRating = positiveNumber(rating);
  const count = typeof reviewCount === 'number' && Number.isFinite(reviewCount) && reviewCount > 0 ? reviewCount : 0;
  if (!safeRating || count === 0) return <span className="text-slate-400 dark:text-slate-500">—</span>;
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="flex items-center justify-center gap-0.5" aria-hidden>
        {Array.from({ length: 5 }).map((_, index) => (
          <Icon
            key={index}
            name="star"
            size={11}
            strokeWidth={0}
            className={index < Math.round(safeRating) ? 'fill-amber-500 text-amber-500' : 'fill-slate-200 text-slate-200 dark:fill-slate-700 dark:text-slate-700'}
          />
        ))}
      </div>
      <span className="text-[11px] font-semibold tabular-nums text-slate-700 dark:text-slate-300">
        {safeRating.toFixed(1)} · {count} avis
      </span>
    </div>
  );
}

export default function SimilarCompareTable({ items }: { items: SimilarCompareItem[] }) {
  const products = items.filter(item => item && item.id && item.name).slice(0, 4);
  if (products.length < 2) return null;

  const deliveredValues = products
    .map(item => positiveNumber(item.deliveredTotal))
    .filter((value): value is number => value !== null);
  const bestDelivered = deliveredValues.length > 0 ? Math.min(...deliveredValues) : null;

  return (
    <div className="snap-x snap-mandatory overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950 md:snap-none">
      <table className="w-full min-w-[640px] table-fixed border-collapse text-sm">
        <caption className="sr-only">Comparaison du produit affiché avec des produits similaires</caption>
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-800">
            <th scope="col" className="w-28 px-3 py-3 text-left align-bottom md:w-36">
              <span className="sr-only">Critère</span>
            </th>
            {products.map(item => (
              <th key={item.id} scope="col" className={productCellClass(item, 'align-top font-normal')}>
                <div className="flex min-w-0 flex-col items-center gap-2 text-center">
                  {item.current ? (
                    <span className="rounded-full bg-violet-600 px-2 py-0.5 text-[10px] font-bold text-white">Ce produit</span>
                  ) : (
                    <span aria-hidden className="h-[18px]" />
                  )}
                  {item.href ? (
                    <Link href={item.href} className="group block min-w-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
                      <span className="relative mx-auto block h-16 w-16 overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
                        <CardImage sources={[item.image]} alt={item.name} />
                      </span>
                      <span className="mt-2 line-clamp-2 block text-[12px] font-semibold leading-tight text-slate-900 group-hover:underline dark:text-white [overflow-wrap:anywhere]">
                        {item.name}
                      </span>
                    </Link>
                  ) : (
                    <span className="block min-w-0">
                      <span className="relative mx-auto block h-16 w-16 overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
                        <CardImage sources={[item.image]} alt={item.name} />
                      </span>
                      <span className="mt-2 line-clamp-2 block text-[12px] font-semibold leading-tight text-slate-900 dark:text-white [overflow-wrap:anywhere]">
                        {item.name}
                      </span>
                    </span>
                  )}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 text-center dark:divide-slate-800">
          <tr>
            <th scope="row" className="px-3 py-3 text-left text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Prix</th>
            {products.map(item => {
              const price = positiveNumber(item.price);
              return (
                <td key={item.id} className={productCellClass(item)}>
                  <span className="text-sm font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {price ? formatFcfa(price) : 'Sur devis'}
                  </span>
                </td>
              );
            })}
          </tr>
          <tr>
            <th scope="row" className="px-3 py-3 text-left text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Livré à Dakar
            </th>
            {products.map(item => {
              const delivered = positiveNumber(item.deliveredTotal);
              const best = delivered !== null && bestDelivered !== null && Math.abs(delivered - bestDelivered) < 0.5;
              return (
                <td key={item.id} className={productCellClass(item)}>
                  {delivered ? (
                    <div className="flex flex-col items-center gap-1">
                      <span className={cn(
                        'text-sm font-extrabold tabular-nums',
                        best ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-900 dark:text-white'
                      )}>
                        {formatFcfa(delivered)}
                      </span>
                      {item.deliveredDuration && (
                        <span className="text-[11px] leading-tight text-slate-500 dark:text-slate-400">{item.deliveredDuration}</span>
                      )}
                      {best && (
                        <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-700 dark:bg-violet-950 dark:text-violet-300">
                          Moins cher livré
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-slate-400 dark:text-slate-500">—</span>
                  )}
                </td>
              );
            })}
          </tr>
          <tr>
            <th scope="row" className="px-3 py-3 text-left text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Lot minimum</th>
            {products.map(item => {
              const qty = positiveNumber(item.minOrderQty) ?? 1;
              return (
                <td key={item.id} className={productCellClass(item)}>
                  <span className="text-[13px] font-semibold text-slate-700 dark:text-slate-300">
                    {qty > 1 ? `${qty} pièces` : '1 pièce'}
                  </span>
                </td>
              );
            })}
          </tr>
          <tr>
            <th scope="row" className="px-3 py-3 text-left text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Note</th>
            {products.map(item => (
              <td key={item.id} className={productCellClass(item)}>
                <RatingValue rating={item.rating} reviewCount={item.reviewCount} />
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
