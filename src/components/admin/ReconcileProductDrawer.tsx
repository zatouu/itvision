'use client'
import { useEffect, useState } from 'react'
import { X, Loader2, Check, Pencil, AlertCircle } from 'lucide-react'
import { motion } from 'framer-motion'
import NumInput from '@/components/ui/NumInput'

export interface DrawerProduct {
  productId: string
  name: string
  image?: string
  liveProduct?: {
    name?: string
    price?: number
    price1688?: number
    marketPriceFcfa?: number
  }
}

/**
 * Drawer d'édition rapide d'un produit depuis la réconciliation 1688.
 * Périmètre volontairement restreint : les champs qu'on corrige PENDANT la
 * validation (titre, prix de vente, coût 1688, prix marché Dakar) — la fiche
 * complète reste dans /admin/produits. N'envoie au PATCH que les champs modifiés.
 */
export default function ReconcileProductDrawer({
  product,
  onClose,
  onSaved,
}: {
  product: DrawerProduct | null
  onClose: () => void
  onSaved: (productId: string, patch: { name?: string; price?: number; price1688?: number; marketPriceFcfa?: number }) => void
}) {
  const [name, setName] = useState('')
  const [price, setPrice] = useState<number | undefined>()
  const [price1688, setPrice1688] = useState<number | undefined>()
  const [marketPrice, setMarketPrice] = useState<number | undefined>()
  const [initial, setInitial] = useState<{ name: string; price?: number; price1688?: number; marketPriceFcfa?: number } | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [savedFlash, setSavedFlash] = useState(false)

  useEffect(() => {
    if (!product) return
    const live = product.liveProduct || {}
    const init = {
      name: live.name || product.name,
      price: typeof live.price === 'number' ? live.price : undefined,
      price1688: typeof live.price1688 === 'number' ? live.price1688 : undefined,
      marketPriceFcfa: typeof live.marketPriceFcfa === 'number' ? live.marketPriceFcfa : undefined,
    }
    setInitial(init)
    setName(init.name)
    setPrice(init.price)
    setPrice1688(init.price1688)
    setMarketPrice(init.marketPriceFcfa)
    setError('')
    setSavedFlash(false)
  }, [product])

  if (!product) return null

  const dirty =
    initial !== null &&
    (name !== initial.name ||
      price !== initial.price ||
      price1688 !== initial.price1688 ||
      marketPrice !== initial.marketPriceFcfa)

  async function save() {
    if (!initial || saving || !dirty) return
    setSaving(true)
    setError('')
    const patch: Record<string, unknown> = {}
    if (name !== initial.name) patch.name = name.trim()
    if (price !== initial.price) patch.price = price
    if (price1688 !== initial.price1688) patch.price1688 = price1688
    if (marketPrice !== initial.marketPriceFcfa) patch.marketPriceFcfa = marketPrice
    try {
      const res = await fetch('/api/products', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: product!.productId, ...patch }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data.success === false) {
        setError(data.error || `Échec de l'enregistrement (${res.status})`)
        setSaving(false)
        return
      }
      onSaved(product!.productId, patch as { name?: string; price?: number; price1688?: number; marketPriceFcfa?: number })
      setInitial({
        name: (patch.name as string) ?? initial.name,
        price: (patch.price as number) ?? initial.price,
        price1688: (patch.price1688 as number) ?? initial.price1688,
        marketPriceFcfa: (patch.marketPriceFcfa as number) ?? initial.marketPriceFcfa,
      })
      setSavedFlash(true)
      setTimeout(() => setSavedFlash(false), 2500)
    } catch {
      setError('Erreur réseau — modifications non enregistrées')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50" onClick={onClose}>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.2 }}
        className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
      />
      <motion.aside
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
        className="absolute inset-y-0 right-0 h-full w-full max-w-lg overflow-y-auto bg-stone-50 shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        {/* En-tête */}
        <div className="sticky top-0 z-10 bg-gradient-to-r from-slate-900 to-slate-700 px-6 py-5 text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              {product.image && (
                <img src={product.image} alt="" referrerPolicy="no-referrer" className="h-14 w-14 shrink-0 rounded-lg border border-white/20 object-cover" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-medium uppercase tracking-wider text-slate-300">Édition rapide — produit</p>
                <h2 className="mt-1 line-clamp-2 text-lg font-bold leading-snug">{product.name}</h2>
              </div>
            </div>
            <button onClick={onClose} className="rounded-full p-1.5 text-white/70 transition hover:bg-white/10 hover:text-white">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="space-y-6 px-6 py-6">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {savedFlash && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
              <Check className="h-4 w-4" />
              <span>Modifications enregistrées — la tarification a été recalculée si nécessaire.</span>
            </div>
          )}

          {/* Titre */}
          <div>
            <label className="text-sm font-semibold text-stone-900">Titre du produit</label>
            <textarea
              value={name}
              onChange={e => setName(e.target.value)}
              rows={2}
              className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm focus:border-slate-400 focus:outline-none"
            />
            <p className="mt-1 text-xs text-stone-500">
              Visible tel quel dans le catalogue et les achats groupés.
            </p>
          </div>

          {/* Prix */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="text-sm font-semibold text-stone-900">Prix de vente (FCFA)</label>
              <div className="mt-2 rounded-xl border border-stone-200 bg-white px-3 py-2">
                <NumInput value={price} onChange={setPrice} className="w-full bg-transparent text-sm focus:outline-none" />
              </div>
              <p className="mt-1 text-xs text-stone-500">Prix à l&apos;unité affiché au client.</p>
            </div>
            <div>
              <label className="text-sm font-semibold text-stone-900">Prix marché Dakar (FCFA)</label>
              <div className="mt-2 rounded-xl border border-stone-200 bg-white px-3 py-2">
                <NumInput value={marketPrice} onChange={setMarketPrice} className="w-full bg-transparent text-sm focus:outline-none" />
              </div>
              <p className="mt-1 text-xs text-stone-500">
                Relevé terrain — s&apos;il est renseigné, le prix de vente se cale dessus à l&apos;enregistrement (−10 % par défaut).
              </p>
            </div>
          </div>

          <div>
            <label className="text-sm font-semibold text-stone-900">Coût 1688 (¥, transport Chine inclus)</label>
            <div className="mt-2 max-w-xs rounded-xl border border-stone-200 bg-white px-3 py-2">
              <NumInput value={price1688} onChange={setPrice1688} className="w-full bg-transparent text-sm focus:outline-none" />
            </div>
            <p className="mt-1 text-xs text-stone-500">
              La validation d&apos;un candidat à l&apos;étape suivante peut le réécrire — c&apos;est le but de la réconciliation.
            </p>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-3 border-t border-stone-200 pt-5">
            <button
              onClick={save}
              disabled={!dirty || saving}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Pencil className="h-4 w-4" />}
              Enregistrer
            </button>
            <button onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-stone-600 transition hover:bg-stone-200">
              Fermer
            </button>
            {!dirty && !savedFlash && <span className="text-xs text-stone-400">Aucune modification</span>}
          </div>

          <p className="text-xs leading-relaxed text-stone-400">
            Périmètre volontairement restreint aux corrections utiles pendant la validation.
            La fiche complète (variantes, galerie, descriptions) reste dans Produits.
          </p>
        </div>
      </motion.aside>
    </div>
  )
}
