// Dédoublonnage des signalements du watchdog prix (job cron `price-watchdog`) :
// un produit déjà signalé pour une règle n'est pas re-notifié avant 30 jours.
import mongoose, { Schema, type Document } from 'mongoose'

export interface IPriceWatchFlag extends Document {
  productId: string
  rule: 'margin_critical' | 'high_margin'
  detail: string
  createdAt: Date
}

const PriceWatchFlagSchema = new Schema<IPriceWatchFlag>({
  productId: { type: String, required: true },
  rule: { type: String, required: true },
  detail: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now },
})

PriceWatchFlagSchema.index({ productId: 1, rule: 1, createdAt: -1 })

export const PriceWatchFlag =
  mongoose.models.PriceWatchFlag || mongoose.model<IPriceWatchFlag>('PriceWatchFlag', PriceWatchFlagSchema)
