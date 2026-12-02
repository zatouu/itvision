'use client';
// Animation de découverte de la recherche par image (inspirée du bouton 1688) :
// au premier atterrissage de la session, de petites vignettes produits s'échappent
// du bouton caméra toutes les 3 s pour signaler la fonctionnalité. Sans effet si
// reduced-motion, arrêt définitif au clic ou après ~30 s, une seule fois par session.
import { useEffect, useRef, useState } from 'react';

const SESSION_KEY = 'ddm-campeek-done';
const CYCLE_MS = 3000;
const MAX_CYCLES = 10;

export default function CameraPeek() {
  const [images, setImages] = useState<string[]>([]);
  const [cycle, setCycle] = useState(-1); // -1 = inactif
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (sessionStorage.getItem(SESSION_KEY)) return;

    let cancelled = false;
    fetch('/api/catalog/products?limit=8&compact=1&sortBy=rating-desc')
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (cancelled || !data) return;
        const items = data?.products ?? data?.items ?? [];
        const found: string[] = items
          .map((p: any) => p?.image)
          .filter((src: unknown): src is string => typeof src === 'string' && src.length > 0)
          .filter((src: string, i: number, arr: string[]) => arr.indexOf(src) === i)
          .slice(0, 3);
        if (found.length === 0) return;
        setImages(found);
        setCycle(0);
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (cycle < 0) return;
    if (cycle >= MAX_CYCLES) {
      sessionStorage.setItem(SESSION_KEY, '1');
      setCycle(-1);
      return;
    }
    timer.current = window.setTimeout(() => setCycle(c => c + 1), CYCLE_MS);
    return () => window.clearTimeout(timer.current);
  }, [cycle]);

  if (cycle < 0 || images.length === 0) return null;

  const src = images[cycle % images.length];
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 z-20">
      <style>{`
        @keyframes cam-peek-pop {
          0% { opacity: 0; transform: translate(2px, 4px) scale(.3) rotate(0deg) }
          18% { opacity: 1; transform: translate(-4px, -8px) scale(1) rotate(-5deg) }
          70% { opacity: 1; transform: translate(-9px, -15px) scale(1.02) rotate(-8deg) }
          100% { opacity: 0; transform: translate(-13px, -24px) scale(.95) rotate(-11deg) }
        }
      `}</style>
      <img
        key={cycle}
        src={src}
        alt=""
        className="absolute -top-2 left-0 h-9 w-9 rounded-lg bg-white object-contain p-0.5 shadow-lg ring-1 ring-black/10"
        style={{ animation: 'cam-peek-pop 2.6s ease-out forwards' }}
      />
    </span>
  );
}
