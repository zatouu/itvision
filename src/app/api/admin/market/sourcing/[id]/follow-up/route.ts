/**
 * POST /api/admin/market/sourcing/[id]/follow-up
 * Relance email du client — les SMS ne partant pas, c'est le canal fiable pour
 * demander de préciser/compléter une demande (photo manquante, détails).
 * Body optionnel : { note?: string } — mot personnalisé inséré dans l'email.
 */
import { NextRequest, NextResponse } from 'next/server'
import mongoose from 'mongoose'
import { connectMongoose } from '@/lib/mongoose'
import { requireAdminApi } from '@/lib/api-auth'
import SourcingRequest from '@/lib/models/SourcingRequest'
import { emailService } from '@/lib/email-service'
import { MARKET_BRAND } from '@/lib/branding'
import { publicBaseUrl } from '@/lib/market/sourcing-proposal'

export const dynamic = 'force-dynamic'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const adm = await requireAdminApi(request)
  if (!adm.ok) return NextResponse.json({ error: adm.error }, { status: adm.status })

  const { id } = await params
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: 'ID invalide' }, { status: 400 })
  }

  const body = await request.json().catch(() => ({} as any))
  const note = String(body?.note || '').trim().slice(0, 500)

  await connectMongoose()
  const doc = await SourcingRequest.findById(id)
  if (!doc) return NextResponse.json({ error: 'Demande introuvable' }, { status: 404 })
  if (!doc.contactEmail) {
    return NextResponse.json({ error: 'Cette demande n\'a pas d\'email client' }, { status: 400 })
  }

  const trackUrl = `${publicBaseUrl()}/market/sourcing/${doc.publicToken}`
  const label = (doc.title || doc.description).slice(0, 80)
  const photoHint = doc.imageUrl
    ? ''
    : `<div style="margin:16px 0;padding:12px;border-radius:8px;background:#f5f3ff;border:1px solid #ddd6fe">
         <strong style="color:#6d28d9">Important —</strong>
         <span style="color:#444"> la recherche fonctionne d'abord par image. Depuis votre page de suivi,
         ajoutez une photo du produit souhaité : c'est ce qui nous permet de trouver exactement
         votre article et au meilleur prix.</span>
       </div>`

  const ok = await emailService.sendEmail({
    to: doc.contactEmail,
    fromName: MARKET_BRAND.name,
    subject: `${MARKET_BRAND.name} — ${doc.reference} : un complément nous aiderait`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#222">
        <h2 style="color:#6d28d9;margin-bottom:4px">Nous travaillons sur votre demande</h2>
        <p>Bonjour${doc.contactName ? ` ${doc.contactName}` : ''},</p>
        <p>votre demande <strong>${doc.reference}</strong> — <em>« ${label} »</em> — est en cours de traitement
        auprès de nos fournisseurs en Chine.</p>
        ${note ? `<p style="padding:12px;border-left:3px solid #6d28d9;background:#fafafa">${note.replace(/</g, '&lt;')}</p>` : ''}
        <p>Pour vous faire la meilleure proposition, vous pouvez compléter votre demande depuis votre page de suivi :
        photo du produit, précisions sur le modèle, la couleur, les dimensions…</p>
        ${photoHint}
        <p style="margin:24px 0">
          <a href="${trackUrl}" style="background:#6d28d9;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">
            Compléter ma demande
          </a>
        </p>
        <p style="color:#777;font-size:12px">Référence ${doc.reference} — vous pouvez aussi répondre directement à cet email.</p>
      </div>`,
  })

  if (!ok) return NextResponse.json({ error: 'Envoi email échoué (SMTP)' }, { status: 502 })
  return NextResponse.json({ ok: true, sentTo: doc.contactEmail })
}
