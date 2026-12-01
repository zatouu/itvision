'use client';

import { useState, useRef, useEffect, useCallback, useId } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { X, Camera, Upload, Loader2, Search, ImageOff, RefreshCw, Sparkles, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatFcfa } from './formatFcfa';
import { compressImage } from '@/lib/image-compress';
import { useSourcingModal } from './SourcingModalContext';

type Step = 'pick' | 'searching' | 'results' | 'empty' | 'error';

interface VisualResult {
  id: string;
  name: string;
  image: string | null;
  category: string | null;
  priceAmount: number | null;
  currency: string;
  finalScore: number;
  confidence: 'high' | 'medium' | 'low';
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** Texte saisi dans la barre de recherche — affine la correspondance visuelle. */
  searchText?: string;
}

const CONFIDENCE_LABEL: Record<VisualResult['confidence'], string | null> = {
  high: 'Forte correspondance',
  medium: 'Produit similaire',
  low: null,
};

/**
 * Recherche par image : le catalogue DDM est interrogé visuellement AVANT tout —
 * si le produit y est déjà, le client l'achète directement. « Trouvez-moi »
 * n'est proposé qu'en repli, avec la photo déjà chargée.
 */
export default function ImageSearchModal({ isOpen, onClose, searchText }: Props) {
  const [mounted, setMounted] = useState(false);
  const [step, setStep] = useState<Step>('pick');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [results, setResults] = useState<VisualResult[]>([]);
  const [analyzed, setAnalyzed] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const fieldId = useId();
  const { open: openSourcing } = useSourcingModal();

  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!mounted || !isOpen || !dialog) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [mounted, isOpen]);

  const reset = useCallback(() => {
    setStep('pick');
    setFile(null);
    setPreview(null);
    setResults([]);
    setAnalyzed(null);
    setErrorMsg(null);
  }, []);

  const handleClose = useCallback(() => {
    onClose();
    reset();
  }, [onClose, reset]);

  const search = useCallback(async (imageFile: File) => {
    setStep('searching');
    setErrorMsg(null);
    try {
      const body = new FormData();
      body.append('image', await compressImage(imageFile));
      if (searchText?.trim()) body.append('searchText', searchText.trim());
      const res = await fetch('/api/catalog/search-by-image', { method: 'POST', body });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setStep('error');
        setErrorMsg(data?.error || 'La recherche a échoué. Réessayez.');
        return;
      }
      const hits = (data.results || []) as VisualResult[];
      setAnalyzed(typeof data.meta?.totalAnalyzed === 'number' ? data.meta.totalAnalyzed : null);
      setResults(hits);
      setStep(hits.length > 0 ? 'results' : 'empty');
    } catch {
      setStep('error');
      setErrorMsg('Erreur réseau. Vérifiez votre connexion et réessayez.');
    }
  }, [searchText]);

  const selectFile = useCallback((selected: File | undefined) => {
    if (!selected) return;
    if (!selected.type.startsWith('image/')) {
      setErrorMsg('Le fichier doit être une image (jpg, png, webp…)');
      return;
    }
    setErrorMsg(null);
    setFile(selected);
    const reader = new FileReader();
    reader.onload = (ev) => setPreview(ev.target?.result as string);
    reader.readAsDataURL(selected);
    void search(selected);
  }, [search]);

  const launchSourcing = useCallback(() => {
    if (!file) return;
    onClose();
    reset();
    openSourcing({ source: 'photo', imageFile: file });
  }, [file, onClose, reset, openSourcing]);

  if (!mounted || !isOpen) return null;

  const content = (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${fieldId}-heading`}
      aria-modal="true"
      onCancel={(event) => { event.preventDefault(); handleClose(); }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-transparent p-0 text-inherit backdrop:bg-slate-950/60 backdrop:backdrop-blur-sm"
    >
      <div className="flex h-full items-end justify-center md:items-center md:p-4" onClick={(event) => { if (event.target === event.currentTarget) handleClose(); }}>
        <div className={cn(
          'relative z-10 w-full max-w-full md:max-w-[620px] bg-white dark:bg-slate-900 shadow-2xl overflow-hidden',
          'rounded-t-3xl md:rounded-2xl',
          'max-h-[92dvh] md:max-h-[90dvh] flex flex-col'
        )}>
          {/* Header */}
          <div className="flex-shrink-0 flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 p-4">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                <Camera size={20} />
              </span>
              <div>
                <h2 id={`${fieldId}-heading`} className="text-[15px] font-extrabold text-slate-900 dark:text-white">Recherche par image</h2>
                <p className="text-[12px] text-slate-500 dark:text-slate-400">On cherche d'abord dans notre catalogue</p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Fermer"
              title="Fermer"
              onClick={handleClose}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 transition"
            >
              <X size={18} />
            </button>
          </div>

          {/* Corps */}
          <div className="flex-1 overflow-y-auto overscroll-contain p-4">
            {step === 'pick' && (
              <div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-emerald-300 bg-emerald-50/50 px-6 py-10 text-center transition hover:border-emerald-500 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30 dark:hover:border-emerald-600"
                >
                  <span className="grid h-14 w-14 place-items-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300">
                    <Upload size={24} />
                  </span>
                  <span className="text-[15px] font-bold text-slate-900 dark:text-white">Prenez ou choisissez une photo du produit</span>
                  <span className="text-[12px] text-slate-500 dark:text-slate-400">
                    On la compare visuellement à tout le catalogue — si le produit y est, vous l'avez en quelques secondes.
                  </span>
                </button>
                {errorMsg && <p className="mt-3 text-center text-[13px] font-medium text-red-600">{errorMsg}</p>}
              </div>
            )}

            {(step === 'searching' || step === 'results' || step === 'empty' || step === 'error') && preview && (
              <div className="mb-4 flex items-center gap-3">
                <img src={preview} alt="Votre photo" className="h-16 w-16 rounded-xl border border-slate-200 object-cover dark:border-slate-700" />
                <div className="min-w-0 flex-1">
                  {step === 'searching' ? (
                    <p className="flex items-center gap-2 text-[13px] font-semibold text-emerald-700 dark:text-emerald-300">
                      <Loader2 size={15} className="animate-spin" /> Analyse de votre photo…
                    </p>
                  ) : (
                    <p className="text-[13px] font-semibold text-slate-700 dark:text-slate-200">
                      {step === 'results' && `${results.length} produit(s) similaire(s) dans le catalogue`}
                      {step === 'empty' && 'Aucun produit similaire dans le catalogue'}
                      {step === 'error' && 'La recherche a échoué'}
                    </p>
                  )}
                  {analyzed !== null && step !== 'searching' && (
                    <p className="text-[11px] text-slate-400">{analyzed} produits analysés visuellement</p>
                  )}
                </div>
                {step !== 'searching' && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex min-h-11 items-center gap-1.5 rounded-lg bg-slate-100 px-3 text-[12px] font-semibold text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                  >
                    <RefreshCw size={13} /> Autre photo
                  </button>
                )}
              </div>
            )}

            {step === 'error' && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-center dark:border-red-900 dark:bg-red-950/40">
                <p className="text-[13px] font-semibold text-red-700 dark:text-red-300">{errorMsg}</p>
                <button
                  type="button"
                  onClick={() => file && void search(file)}
                  className="mt-3 min-h-11 rounded-lg bg-red-600 px-4 text-[13px] font-bold text-white hover:bg-red-700"
                >
                  Réessayer
                </button>
              </div>
            )}

            {step === 'results' && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {results.map((r) => (
                  <Link
                    key={r.id}
                    href={`/produits/${r.id}`}
                    onClick={handleClose}
                    className="group overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:border-emerald-400 hover:shadow-md dark:border-slate-700 dark:bg-slate-800"
                  >
                    <div className="relative aspect-square bg-slate-100 dark:bg-slate-900">
                      {r.image ? (
                        <img src={r.image} alt={r.name} className="h-full w-full object-cover" loading="lazy" />
                      ) : (
                        <span className="grid h-full w-full place-items-center text-slate-300"><ImageOff size={28} /></span>
                      )}
                      {CONFIDENCE_LABEL[r.confidence] && (
                        <span className={cn(
                          'absolute left-1.5 top-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold text-white',
                          r.confidence === 'high' ? 'bg-emerald-600' : 'bg-sky-600'
                        )}>
                          {CONFIDENCE_LABEL[r.confidence]}
                        </span>
                      )}
                    </div>
                    <div className="p-2.5">
                      <p className="line-clamp-2 text-[12px] font-semibold text-slate-800 dark:text-slate-100">{r.name}</p>
                      <p className="mt-1 text-[13px] font-extrabold text-emerald-700 dark:text-emerald-300">
                        {typeof r.priceAmount === 'number' ? formatFcfa(r.priceAmount) : 'Sur devis'}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            )}

            {step === 'empty' && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center dark:border-slate-700 dark:bg-slate-800/60">
                <Search size={26} className="mx-auto text-slate-300 dark:text-slate-600" />
                <p className="mt-2 text-[14px] font-bold text-slate-800 dark:text-slate-100">Ce produit n'est pas encore au catalogue</p>
                <p className="mt-1 text-[12px] text-slate-500 dark:text-slate-400">
                  C'est exactement le rôle de « Trouvez-moi » : on le source en Chine pour vous, avec proposition sous 24 h ouvrées.
                </p>
              </div>
            )}
          </div>

          {/* Pied — poursuite vers Trouvez-moi */}
          {(step === 'results' || step === 'empty') && file && (
            <div className="flex-shrink-0 border-t border-slate-200 bg-violet-50/60 p-4 dark:border-slate-800 dark:bg-violet-950/20">
              <div className="flex flex-col items-center gap-2 sm:flex-row sm:justify-between">
                <p className="flex items-center gap-1.5 text-[12px] font-medium text-slate-600 dark:text-slate-300">
                  <Sparkles size={14} className="text-violet-500" />
                  {step === 'results' ? 'Ce n\'est pas le bon produit ?' : 'On le trouve pour vous'}
                </p>
                <button
                  type="button"
                  onClick={launchSourcing}
                  className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-violet-600 px-4 text-[13px] font-bold text-white shadow-sm transition hover:bg-violet-700 sm:w-auto"
                >
                  Trouvez-moi ce produit <ChevronRight size={15} />
                </button>
              </div>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => { selectFile(e.target.files?.[0]); e.target.value = ''; }}
          />
        </div>
      </div>
    </dialog>
  );

  return createPortal(content, document.body);
}
