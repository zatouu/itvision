'use client';
// Barre flottante du comparateur — point d'entrée visible dès qu'un produit est
// sélectionné (icône ⚖ des cartes). Sans elle, la sélection était invisible et
// le comparateur semblait « ne pas marcher ».
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { GitCompareArrows, X } from 'lucide-react';
import { useCompare } from './useWishlist';

export default function CompareBar() {
  const router = useRouter();
  const { ids, toggle } = useCompare();
  if (ids.length === 0) return null;

  const clear = () => {
    try { localStorage.setItem('compare:ids', ''); } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent('compare:updated'));
  };

  return (
    <div className="fixed inset-x-3 bottom-[calc(var(--mkt-bottom-nav-h,5rem)+0.75rem)] z-40 mx-auto flex max-w-md items-center gap-2.5 rounded-2xl border border-violet-200 bg-white/95 p-2.5 pl-3.5 shadow-xl backdrop-blur dark:border-violet-900 dark:bg-slate-900/95 md:bottom-6">
      <span className="grid h-8 w-8 flex-shrink-0 place-items-center rounded-full bg-violet-600 text-white">
        <GitCompareArrows size={15} aria-hidden />
      </span>
      <p className="min-w-0 flex-1 text-[12px] font-bold text-slate-900 dark:text-white">
        {ids.length} produit{ids.length > 1 ? 's' : ''} à comparer
        {ids.length < 2 && <span className="block text-[10px] font-medium text-slate-500 dark:text-slate-400">Sélectionnez-en un 2e avec l’icône ⚖</span>}
      </p>
      {ids.length >= 2 ? (
        <Link href="/produits/compare" className="flex-shrink-0 rounded-xl bg-violet-600 px-3.5 py-2 text-[11px] font-bold text-white hover:bg-violet-700">
          Comparer
        </Link>
      ) : (
        <button type="button" onClick={() => router.push('/produits')} className="flex-shrink-0 rounded-xl bg-violet-100 px-3 py-2 text-[11px] font-bold text-violet-700 dark:bg-violet-950 dark:text-violet-300">
          + Ajouter
        </button>
      )}
      <button type="button" onClick={clear} aria-label="Vider la comparaison" className="grid h-7 w-7 flex-shrink-0 place-items-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800">
        <X size={13} />
      </button>
    </div>
  );
}
