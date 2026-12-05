import mongoose, { Schema, Document } from 'mongoose'

/**
 * Demande d'alignement prix — « trouvé moins cher ailleurs ? postez le lien ».
 * Créée par /api/catalog/compare-external quand le lien client est moins cher
 * que notre prix sur un match confiant. La décision reste humaine (HITL) :
 * le verdict du moteur est une recommandation chiffrée, jamais une application.
 */
export interface IPriceMatchRequest extends Document {
  url: string
  merchant?: string
  externalName?: string
  externalPriceFcfa?: number
  externalIncludesShipping: boolean
  productId?: mongoose.Types.ObjectId
  productName?: string
  salePriceFcfa?: number
  price1688?: number
  confidence?: string
  matchScore?: number
  verdict?: {
    outcome: 'matchable' | 'already_cheaper' | 'floor_too_high' | 'not_comparable'
    floorPriceFcfa?: number
    suggestedPriceFcfa?: number
    marginPctAtSuggested?: number
    deltaPct?: number
    explanation?: string
  }
  /** Contact laissé par le client pour la réponse (téléphone ou email, jamais obligatoire). */
  contact?: string
  status: 'pending' | 'approved' | 'declined' | 'expired'
  reviewedBy?: string
  reviewedAt?: Date
  reviewNote?: string
  createdAt: Date
  updatedAt: Date
}

const PriceMatchRequestSchema = new Schema<IPriceMatchRequest>({
  url: { type: String, required: true },
  merchant: String,
  externalName: String,
  externalPriceFcfa: Number,
  externalIncludesShipping: { type: Boolean, default: false },
  productId: { type: Schema.Types.ObjectId, ref: 'Product' },
  productName: String,
  salePriceFcfa: Number,
  price1688: Number,
  confidence: String,
  matchScore: Number,
  verdict: {
    outcome: { type: String, enum: ['matchable', 'already_cheaper', 'floor_too_high', 'not_comparable'] },
    floorPriceFcfa: Number,
    suggestedPriceFcfa: Number,
    marginPctAtSuggested: Number,
    deltaPct: Number,
    explanation: String,
  },
  contact: { type: String, maxlength: 120 },
  status: { type: String, enum: ['pending', 'approved', 'declined', 'expired'], default: 'pending', index: true },
  reviewedBy: String,
  reviewedAt: Date,
  reviewNote: String,
}, { timestamps: true })

PriceMatchRequestSchema.index({ createdAt: -1 })
PriceMatchRequestSchema.index({ status: 1, createdAt: -1 })

export default mongoose.models.PriceMatchRequest || mongoose.model<IPriceMatchRequest>('PriceMatchRequest', PriceMatchRequestSchema)
