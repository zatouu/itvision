import mongoose, { Schema, Document } from 'mongoose'

/**
 * Observation de prix externe (« vous l'avez vu ailleurs ? ») — une ligne par
 * comparaison réussie, qu'un produit du catalogue ait été matché ou non.
 * Alimente les relevés de prix du marché (Dakar et plateformes) : c'est de la
 * data marché gratuite, le volume est faible (rate-limit 6/min/IP).
 */
export interface IExternalPriceObservation extends Document {
  /** URL collée par le client (page produit externe) */
  url: string
  /** Marchand déduit du hostname (Jumia, AliExpress, Amazon… ou hostname nu) */
  merchant: string
  /** Nom du produit extrait de la page */
  name?: string
  /** Prix relevé dans la devise d'origine */
  originalPrice?: number
  /** Devise d'origine (XOF, USD, EUR…) */
  currency?: string
  /** Prix converti en FCFA — null si devise inconnue */
  priceFcfa: number | null
  /** Image principale extraite */
  imageUrl?: string
  /** Meilleur match catalogue (null si aucun) */
  productId?: mongoose.Types.ObjectId | null
  /** Confiance du matching : high/medium = visuel fort, low = visuel faible ou texte seul */
  confidence: 'high' | 'medium' | 'low' | 'none'
  /** Score visuel du meilleur match (0-100), null si matching texte ou aucun match */
  matchScore: number | null
  createdAt: Date
  updatedAt: Date
}

const ExternalPriceObservationSchema = new Schema<IExternalPriceObservation>(
  {
    url: { type: String, required: true, maxlength: 2000 },
    merchant: { type: String, required: true, maxlength: 120 },
    name: { type: String, maxlength: 300 },
    originalPrice: { type: Number, min: 0 },
    currency: { type: String, maxlength: 8 },
    priceFcfa: { type: Number, min: 0, default: null },
    imageUrl: { type: String, maxlength: 1000 },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', default: null },
    confidence: { type: String, enum: ['high', 'medium', 'low', 'none'], required: true, default: 'none' },
    matchScore: { type: Number, min: 0, max: 100, default: null },
  },
  { timestamps: true }
)

ExternalPriceObservationSchema.index({ createdAt: -1 })
ExternalPriceObservationSchema.index({ merchant: 1, createdAt: -1 })
ExternalPriceObservationSchema.index({ productId: 1, createdAt: -1 })

export const ExternalPriceObservation =
  mongoose.models.ExternalPriceObservation ||
  mongoose.model<IExternalPriceObservation>('ExternalPriceObservation', ExternalPriceObservationSchema)

export default ExternalPriceObservation
