import { connectMongoose } from '@/lib/mongoose'
import { ScrapeJob } from '@/lib/models/ScrapeJob'

/**
 * Job cron `sourcing-scan` — enfile les imports récurrents configurés dans /admin/sourcing.
 * Pour chaque modèle (template) dont l'intervalle est écoulé, crée un job 'queued'
 * que le démon local du poste équipe exécutera à sa prochaine connexion.
 * À enchaîner quotidiennement (ex. 6h) — le démon n'a pas besoin d'être en ligne à cette heure.
 */
export async function runSourcingScanJob() {
  await connectMongoose()
  const now = Date.now()
  const templates = await ScrapeJob.find({ isTemplate: true })
  const created: string[] = []
  for (const tpl of templates) {
    const intervalMs = tpl.recurrence === 'daily' ? 24 * 3600 * 1000 : 7 * 24 * 3600 * 1000
    const last = tpl.lastEnqueuedAt ? new Date(tpl.lastEnqueuedAt).getTime() : 0
    if (now - last < intervalMs) continue
    // Ne pas empiler : si un job de ce modèle est déjà en attente ou en cours, on attend
    const pending = await ScrapeJob.countDocuments({
      isTemplate: { $ne: true }, keywords: tpl.keywords, platform: tpl.platform,
      status: { $in: ['queued', 'running', 'waiting_captcha'] },
    })
    if (pending > 0) continue
    await ScrapeJob.create({
      keywords: tpl.keywords,
      urls: tpl.urls,
      category: tpl.category,
      groupBuyEligible: tpl.groupBuyEligible,
      platform: tpl.platform,
      limit: tpl.limit,
      includeReview: tpl.includeReview,
      createdBy: tpl.createdBy,
      status: 'queued',
    })
    tpl.lastEnqueuedAt = new Date()
    await tpl.save()
    created.push(`${tpl.platform}:${tpl.keywords}`)
  }
  return { created: created.length, scans: created }
}
