import { sendSms } from '@/lib/sms'
import { MARKET_BRAND } from '@/lib/branding'
import { randomUUID } from 'crypto'
import SourcingRequest from '@/lib/models/SourcingRequest'

const MAX_NOTIFICATION_ATTEMPTS = 3
const NOTIFICATION_LEASE_MS = 5 * 60_000

export function pendingSourcingProposalNotification() {
  return { status: 'pending' as const, attempts: 0, nextAttemptAt: new Date() }
}

export async function deliverSourcingProposalNotification(
  requestId: string,
  send: typeof sendSourcingProposalSms = sendSourcingProposalSms
): Promise<boolean> {
  const now = new Date()
  const leaseId = randomUUID()
  const doc = await SourcingRequest.findOneAndUpdate(
    {
      _id: requestId,
      status: 'proposal_sent',
      'proposal.expiresAt': { $gt: now },
      'proposalNotification.status': { $in: ['pending', 'sending'] },
      'proposalNotification.nextAttemptAt': { $lte: now },
      'proposalNotification.attempts': { $lt: MAX_NOTIFICATION_ATTEMPTS },
    },
    {
      $set: {
        'proposalNotification.status': 'sending',
        'proposalNotification.leaseId': leaseId,
        'proposalNotification.nextAttemptAt': new Date(now.getTime() + NOTIFICATION_LEASE_MS),
      },
      $inc: { 'proposalNotification.attempts': 1 },
    },
    { new: true }
  )
  if (!doc?.proposal || !doc.proposalNotification) return false

  let submitted = false
  try {
    submitted = await send(doc, doc.proposal)
  } catch {
    console.warn('[sourcing] tentative de notification échouée pour', doc.reference)
  }
  const attempts = doc.proposalNotification.attempts
  await SourcingRequest.updateOne(
    { _id: doc._id, 'proposalNotification.leaseId': leaseId, 'proposalNotification.status': 'sending' },
    {
      $set: {
        'proposalNotification.status': submitted ? 'submitted' : attempts >= MAX_NOTIFICATION_ATTEMPTS ? 'failed' : 'pending',
        ...(submitted
          ? { 'proposalNotification.submittedAt': new Date() }
          : { 'proposalNotification.nextAttemptAt': new Date(Date.now() + attempts * 15 * 60_000) }),
      },
      $unset: { 'proposalNotification.leaseId': 1 },
    }
  )
  return submitted
}

export async function retrySourcingProposalNotifications() {
  const now = new Date()
  await SourcingRequest.updateMany(
    {
      'proposalNotification.status': { $in: ['pending', 'sending'] },
      'proposalNotification.nextAttemptAt': { $lte: now },
      $or: [
        { 'proposalNotification.attempts': { $gte: MAX_NOTIFICATION_ATTEMPTS } },
        { 'proposal.expiresAt': { $lte: now } },
        { status: { $ne: 'proposal_sent' } },
      ],
    },
    { $set: { 'proposalNotification.status': 'failed' }, $unset: { 'proposalNotification.leaseId': 1 } }
  )
  const pending = await SourcingRequest.find({
    status: 'proposal_sent',
    'proposal.expiresAt': { $gt: now },
    'proposalNotification.status': { $in: ['pending', 'sending'] },
    'proposalNotification.nextAttemptAt': { $lte: now },
    'proposalNotification.attempts': { $lt: MAX_NOTIFICATION_ATTEMPTS },
  }).select('_id').sort({ 'proposalNotification.nextAttemptAt': 1 }).limit(20).lean()
  for (const request of pending) {
    await deliverSourcingProposalNotification(String(request._id)).catch(() => {
      console.warn('[sourcing] notification à reprendre pour', String(request._id))
    })
  }
}

/** URL publique du site (liens SMS, images envoyées aux modèles de vision). */
export function publicBaseUrl(): string {
  return (process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || MARKET_BRAND.url).replace(/\/+$/, '')
}

export function absoluteUrl(pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl
  return `${publicBaseUrl()}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`
}

/**
 * SMS avec lien de paiement direct — envoye quand le client ACCEPTE la proposition.
 * Filet de conversion : beaucoup ferment la page apres validation en se disant
 * « je paie ce soir » — le lien direct dans le SMS permet de payer plus tard,
 * quand l'argent est sur le wallet mobile money. Feature-flag sourcingPaymentSms.
 */
export async function sendSourcingPaymentSms(
  doc: { reference: string; contactPhone: string },
  paymentUrl: string,
  totalClientPrice?: number
): Promise<boolean> {
  const price = totalClientPrice ? Math.round(totalClientPrice).toLocaleString('fr-FR') + ' FCFA — ' : ''
  const sms =
    `${MARKET_BRAND.name} — ${doc.reference} : proposition acceptée, merci ! ${price}` +
    `réglez quand vous êtes prêt : ${paymentUrl}`
  try {
    const ok = await sendSms(doc.contactPhone, sms)
    if (!ok) console.warn('[sourcing] SMS lien paiement non envoye pour', doc.reference)
    return ok
  } catch (err) {
    console.warn('[sourcing] SMS lien paiement erreur:', err)
    return false
  }
}

/** SMS « proposition prête » envoyé au client — partagé par l'envoi admin et l'envoi automatique de l'agent. */
export async function sendSourcingProposalSms(
  doc: { reference: string; publicToken: string; contactPhone: string; contactEmail?: string },
  proposal: { productName: string; totalClientPrice: number; deliveryDays: number },
  baseUrl = publicBaseUrl()
): Promise<boolean> {
  const trackUrl = `${baseUrl}/market/sourcing/${doc.publicToken}`
  const price = Math.round(proposal.totalClientPrice).toLocaleString('fr-FR')
  const sms =
    `${MARKET_BRAND.name} — ${doc.reference} : votre proposition est prête. ` +
    `${proposal.productName.slice(0, 40)} — ${price} FCFA livré en ${proposal.deliveryDays}j. ` +
    `Valider : ${trackUrl}`
  let smsOk = false
  try {
    smsOk = await sendSms(doc.contactPhone, sms)
    if (!smsOk) console.warn('[sourcing] SMS proposition non envoyé pour', doc.reference)
  } catch (err) {
    console.warn('[sourcing] SMS proposition erreur:', err)
  }

  // Email en parallèle — les SMS ne partent pas toujours, la proposition est
  // le moment critique du funnel : le client doit être joint par au moins un canal.
  let emailOk = false
  if (doc.contactEmail) {
    try {
      const { emailService } = await import('@/lib/email-service')
      emailOk = await emailService.sendEmail({
        to: doc.contactEmail,
        fromName: MARKET_BRAND.name,
        subject: `${MARKET_BRAND.name} — ${doc.reference} : votre proposition est prête`,
        html: `
          <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#222">
            <h2 style="color:#6d28d9;margin-bottom:4px">Votre proposition est prête</h2>
            <p>bonne nouvelle — nous avons trouvé votre produit :</p>
            <div style="margin:16px 0;padding:16px;border-radius:8px;background:#f5f3ff;border:1px solid #ddd6fe">
              <strong>${proposal.productName}</strong><br>
              <span style="font-size:20px;color:#6d28d9;font-weight:bold">${price} FCFA</span>
              <span style="color:#555"> — livraison en ${proposal.deliveryDays} jours</span>
            </div>
            <p style="margin:24px 0">
              <a href="${trackUrl}" style="background:#6d28d9;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">
                Voir et valider ma proposition
              </a>
            </p>
            <p style="color:#777;font-size:12px">Référence ${doc.reference} — la proposition est valable
            pour une durée limitée, le lien de suivi vous permet d'accepter ou de refuser en un clic.</p>
          </div>`,
      })
      if (!emailOk) console.warn('[sourcing] email proposition non envoyé pour', doc.reference)
    } catch (err) {
      console.warn('[sourcing] email proposition erreur:', err)
    }
  }
  return smsOk || emailOk
}
