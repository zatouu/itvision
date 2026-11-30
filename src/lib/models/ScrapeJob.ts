import mongoose, { Schema, type Document, type Model } from 'mongoose'

/**
 * File d'attente des imports automatisés 1688/Alibaba.
 * Le scraping s'exécute sur le poste local de l'équipe (session navigateur connectée)
 * via le démon `npm run scrape:daemon` — jamais sur le serveur.
 */
export interface IScrapeJob extends Document {
  keywords: string
  /** URLs d'offres directes (liens de contacts/fournisseurs) — le scan saute la recherche */
  urls: string[]
  category?: string
  groupBuyEligible: boolean
  /** Demande « Trouvez-moi » à l'origine du scan (recherche auto client) */
  sourcingRequestId?: string
  sourcingRequestRef?: string
  platform: '1688' | 'alibaba'
  limit: number
  includeReview: boolean
  status: 'queued' | 'running' | 'done' | 'error' | 'waiting_captcha' | 'cancelled'
  progress: {
    found: number
    scraped: number
    ok: number
    review: number
    rejected: number
    failed: number
    imported: number
    currentLabel?: string
  }
  productIds: string[]
  error?: string
  createdBy?: string
  startedAt?: Date
  finishedAt?: Date
  // Modèle récurrent : le cron crée une copie 'queued' quand l'intervalle est écoulé
  isTemplate: boolean
  recurrence?: 'daily' | 'weekly'
  lastEnqueuedAt?: Date
  createdAt: Date
  updatedAt: Date
}

const ScrapeJobSchema = new Schema<IScrapeJob>(
  {
    keywords: { type: String, default: '', trim: true },
    urls: [{ type: String }],
    category: { type: String },
    groupBuyEligible: { type: Boolean, default: true },
    sourcingRequestId: { type: String, index: true },
    sourcingRequestRef: { type: String },
    platform: { type: String, enum: ['1688', 'alibaba'], default: 'alibaba' },
    limit: { type: Number, default: 10, min: 1, max: 100 },
    includeReview: { type: Boolean, default: true },
    status: { type: String, enum: ['queued', 'running', 'done', 'error', 'waiting_captcha', 'cancelled'], default: 'queued', index: true },
    progress: {
      found: { type: Number, default: 0 },
      scraped: { type: Number, default: 0 },
      ok: { type: Number, default: 0 },
      review: { type: Number, default: 0 },
      rejected: { type: Number, default: 0 },
      failed: { type: Number, default: 0 },
      imported: { type: Number, default: 0 },
      currentLabel: { type: String },
    },
    productIds: [{ type: String }],
    error: { type: String },
    createdBy: { type: String },
    startedAt: { type: Date },
    finishedAt: { type: Date },
    isTemplate: { type: Boolean, default: false },
    recurrence: { type: String, enum: ['daily', 'weekly'] },
    lastEnqueuedAt: { type: Date },
  },
  { timestamps: true }
)

export const ScrapeJob: Model<IScrapeJob> =
  mongoose.models.ScrapeJob || mongoose.model<IScrapeJob>('ScrapeJob', ScrapeJobSchema)
