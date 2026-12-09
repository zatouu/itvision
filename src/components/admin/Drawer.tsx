'use client'

import { useEffect } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'

/**
 * Drawer — panneau coulissant droit partagé de l'admin.
 * Vision propriétaire du 04/12 : « un truc qui sort de la droite jusqu'au
 * milieu, où l'on peut presque tout faire » — au lieu d'ouvrir une nouvelle page.
 *
 * - Plein écran sur mobile (règle responsive du dépôt), largeur contrôlée desktop
 * - Échap ferme, clic sur l'overlay ferme (désactivables), scroll body verrouillé
 * - Entrée spring cohérente avec le shell admin
 *
 * Usage :
 *   <Drawer open={!!selected} onClose={() => setSelected(null)} title="Commande #123">
 *     …contenu…
 *   </Drawer>
 */
export default function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  widthClassName = 'sm:w-[min(56vw,52rem)]',
  closeOnOverlay = true,
  closeOnEscape = true,
  headerActions
}: {
  open: boolean
  onClose: () => void
  title: React.ReactNode
  subtitle?: React.ReactNode
  children: React.ReactNode
  /** Largeur desktop — mobile est toujours plein écran. */
  widthClassName?: string
  closeOnOverlay?: boolean
  closeOnEscape?: boolean
  /** Boutons d'action dans l'en-tête, avant le bouton fermer. */
  headerActions?: React.ReactNode
}) {
  useEffect(() => {
    if (!open || !closeOnEscape) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, closeOnEscape, onClose])

  useEffect(() => {
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previous }
  }, [open])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={closeOnOverlay ? onClose : undefined}
          aria-hidden="true"
        >
          <motion.aside
            role="dialog"
            aria-modal="true"
            className={`absolute inset-y-0 right-0 flex h-full w-full flex-col bg-white shadow-2xl sm:rounded-l-2xl ${widthClassName}`}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 300 }}
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-stone-200 px-4 py-4 sm:px-6">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-stone-900 truncate">{title}</h2>
                {subtitle && <div className="text-sm text-stone-500 mt-0.5">{subtitle}</div>}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {headerActions}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Fermer le panneau"
                  className="grid h-10 w-10 place-items-center rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-100 transition-colors"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto">{children}</div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
