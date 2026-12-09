import mongoose, { Schema, Document } from 'mongoose'

export interface IReconcileCandidate {
  offerId: string
  offerUrl?: string
  title?: string
  priceCny?: number
  moq?: number
  salesCount?: number
  shopName?: string
  imageUrl?: string
  visualScore?: number
  rank?: number
  verdict?: 'meme_modele' | 'meme_type' | 'different'
  confidence?: number
  reason?: string
  priceNote?: string
  priceReliability?: string
  offerDetail?: {
    pagePrice?: number
    variantMin?: number
    variantMax?: number
    variantCount?: number
    variantUniform?: boolean
    variantPrices?: Array<{ group?: string; name: string; price: number }>
  }
}

export interface IReconcileEntry {
  productId: string
  name: string
  platform?: string
  sourceUrl?: string
  image?: string
  priceFcfa?: number
  price1688?: number
  searchUrl?: string
  imageId?: string
  candidates: IReconcileCandidate[]
  error?: string
  status: 'pending' | 'approved' | 'rejected' | 'applied'
  approvedOfferId?: string
  reviewedBy?: string
  reviewedAt?: Date
  appliedAt?: Date
}

export interface IReconcileRun extends Document {
  label?: string
  llmModel?: string
  status: 'open' | 'closed'
  summary: {
    total: number
    withCandidates: number
    validated: number
    errors: number
    applied: number
  }
  entries: IReconcileEntry[]
  createdAt: Date
  updatedAt: Date
}

const CandidateSchema = new Schema<IReconcileCandidate>({
  offerId: { type: String, required: true },
  offerUrl: String,
  title: String,
  priceCny: Number,
  moq: Number,
  salesCount: Number,
  shopName: String,
  imageUrl: String,
  visualScore: Number,
  rank: Number,
  verdict: { type: String, enum: ['meme_modele', 'meme_type', 'different'] },
  confidence: Number,
  reason: String,
  priceNote: String,
  priceReliability: String,
  offerDetail: {
    pagePrice: Number,
    variantMin: Number,
    variantMax: Number,
    variantCount: Number,
    variantUniform: Boolean,
    // Prix réels par variante (¥) — la carte 1688 affiche souvent une variante-leurre.
    // Conservés pour le mapping variantes à l'application (reprice.ts).
    variantPrices: {
      type: [new Schema({
        group: { type: String },
        name: { type: String, required: true },
        price: { type: Number, required: true },
      }, { _id: false })],
      default: undefined,
    },
  },
}, { _id: false })

const EntrySchema = new Schema<IReconcileEntry>({
  productId: { type: String, required: true },
  name: { type: String, required: true },
  platform: String,
  sourceUrl: String,
  image: String,
  priceFcfa: Number,
  price1688: Number,
  searchUrl: String,
  imageId: String,
  candidates: { type: [CandidateSchema], default: [] },
  error: String,
  status: { type: String, enum: ['pending', 'approved', 'rejected', 'applied'], default: 'pending' },
  approvedOfferId: String,
  reviewedBy: String,
  reviewedAt: Date,
  appliedAt: Date,
}, { _id: false })

const ReconcileRunSchema = new Schema<IReconcileRun>({
  label: String,
  llmModel: String,
  status: { type: String, enum: ['open', 'closed'], default: 'open', index: true },
  summary: {
    total: { type: Number, default: 0 },
    withCandidates: { type: Number, default: 0 },
    validated: { type: Number, default: 0 },
    errors: { type: Number, default: 0 },
    applied: { type: Number, default: 0 },
  },
  entries: { type: [EntrySchema], default: [] },
}, { timestamps: true })

ReconcileRunSchema.index({ createdAt: -1 })

export default mongoose.models.ReconcileRun || mongoose.model<IReconcileRun>('ReconcileRun', ReconcileRunSchema)
