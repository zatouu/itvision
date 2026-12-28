import { NextRequest, NextResponse } from 'next/server'
import { connectMongoose } from '@/lib/mongoose'
import { requireAdminApi } from '@/lib/api-auth'
import AdminQuote from '@/lib/models/AdminQuote'
import { generateITVisionQuotePdf } from '@/lib/pdf'
import { emailService } from '@/lib/email-service'
import { getClientEmailRecipients } from '@/lib/client-contacts'
import { notifyQuoteWorkflowEvent } from '@/lib/quote-notifications'
import { syncProjectFinanceSafe } from '@/lib/finance/project-finance'
import { getBrandFromHost } from '@/lib/branding'
import fs from 'fs'
import path from 'path'

// Helper to load image — versions « print » JPEG optimisées pour jsPDF
// (jsPDF embarque les PNG décompressés en RAW : un PNG 1600px = 8 Mo dans le PDF)
const loadImageDataUri = (printPath: string, fallbackPath: string): string | undefined => {
  for (const [rel, mime] of [[printPath, 'image/jpeg'], [fallbackPath, 'image/png']] as const) {
    try {
      const fullPath = path.join(process.cwd(), rel)
      if (fs.existsSync(fullPath)) {
        return `data:${mime};base64,${fs.readFileSync(fullPath).toString('base64')}`
      }
    } catch (e) {
      console.error(`Failed to load image ${rel}`, e)
    }
  }
  return undefined
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export async function POST(request: NextRequest) {
  try {
    const brand = getBrandFromHost(request.nextUrl.host)
    const auth = await requireAdminApi(request)
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })

    const body = await request.json().catch(() => null) as any
    const rawIds: string[] = Array.isArray(body?.ids) && body.ids.length > 0
      ? body.ids.map((x: any) => String(x))
      : [String(body?.id || body?._id || '').trim()].filter(Boolean)
    const ids = [...new Set(rawIds)].slice(0, 10)
    const to = String(body?.to || '').trim()
    const customMessage = String(body?.message || '').trim().slice(0, 4000)
    const customSubject = String(body?.subject || '').trim().slice(0, 200)
    const recipients = Array.isArray(body?.recipients)
      ? body.recipients.filter((r: string) => r && r.includes('@'))
      : []

    if (ids.length === 0) return NextResponse.json({ error: 'ID requis' }, { status: 400 })

    await connectMongoose()

    const quotes: any[] = []
    for (const id of ids) {
      const q = await AdminQuote.findById(id).lean() as any
      if (!q) return NextResponse.json({ error: `Devis introuvable (${id})` }, { status: 404 })
      if (q.status === 'superseded') {
        return NextResponse.json({ error: `Le devis ${q.numero} a été remplacé par une nouvelle version : envoyez la dernière version` }, { status: 409 })
      }
      quotes.push(q)
    }
    const quote = quotes[0]

    // Résoudre les emails contacts du client
    let recipient = to
    if (recipients.length > 0) {
      recipient = recipients.join(', ')
    } else if (!recipient && quote.clientCompanyId) {
      recipient = await getClientEmailRecipients(String(quote.clientCompanyId), String(quote?.client?.email || ''))
    }
    if (!recipient) {
      recipient = String(quote?.client?.email || '').trim()
    }
    if (!recipient) return NextResponse.json({ error: 'Email destinataire manquant' }, { status: 400 })

    const logo = loadImageDataUri('public/images/logo-it-vision-print.jpg', 'public/images/logo-it-vision.png')
    const stamp = loadImageDataUri('public/images/cachetitv-print.jpg', 'public/images/cachetitv.png')

    const attachments: { filename: string; content: Buffer; contentType: string }[] = []
    for (const q of quotes) {
      const pdfArrayBuffer = generateITVisionQuotePdf({
        numero: String(q.numero || ''),
        title: q.title ? String(q.title) : undefined,
        date: q.date ? new Date(q.date).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10),
        client: {
          name: String(q.client?.name || ''),
          address: String(q.client?.address || ''),
          phone: String(q.client?.phone || ''),
          email: String(q.client?.email || ''),
          rcn: q.client?.rcn,
          ninea: q.client?.ninea
        },
        products: Array.isArray(q.products)
          ? q.products.map((p: any) => ({
              description: String(p.description || ''),
              quantity: Number(p.quantity || 0),
              unitPrice: Number(p.unitPrice || 0),
              taxable: Boolean(p.taxable),
              total: Number(p.total || 0)
            }))
          : [],
        subtotal: Number(q.subtotal || 0),
        brsAmount: Number(q.brsAmount || 0),
        taxAmount: Number(q.taxAmount || 0),
        other: Number(q.other || 0),
        total: Number(q.total || 0),
        notes: q.notes,
        bonCommande: q.bonCommande,
        dateLivraison: q.dateLivraison,
        images: { logo, stamp }
      })
      attachments.push({
        filename: `Devis-${q.numero}.pdf`,
        content: Buffer.from(new Uint8Array(pdfArrayBuffer)),
        contentType: 'application/pdf'
      })
    }

    const siteUrl = brand.url
    const numeros = quotes.map(q => String(q.numero))
    const subject = customSubject || (numeros.length === 1
      ? `Devis ${numeros[0]} - ${brand.name}`
      : `Devis ${numeros.join(', ')} - ${brand.name}`)

    const fmtAmount = (n: number) => new Intl.NumberFormat('fr-FR').format(Math.round(n))
    const quoteListHtml = quotes.length > 1
      ? `<ul>${quotes.map(q => `<li><strong>${escapeHtml(String(q.numero))}</strong> — ${escapeHtml(String(q.title || ''))} : ${fmtAmount(Number(q.total || 0))} FCFA</li>`).join('')}</ul>`
      : ''
    const messageHtml = customMessage
      ? `<p>${escapeHtml(customMessage).replace(/\n/g, '<br>')}</p>`
      : numeros.length === 1
        ? `<p>Bonjour,</p><p>Veuillez trouver ci-joint votre devis <strong>${escapeHtml(numeros[0])}</strong>.</p><p>Merci de votre confiance.</p>`
        : `<p>Bonjour,</p><p>Veuillez trouver ci-joints vos devis :</p>${quoteListHtml}<p>Merci de votre confiance.</p>`

    const delivery = await emailService.sendEmailDetailed({
      to: recipient,
      fromName: brand.name,
      brand,
      subject,
      html: `
        ${messageHtml}
        ${customMessage && quotes.length > 1 ? quoteListHtml : ''}
        <p><a href="${siteUrl}">${siteUrl}</a></p>
      `,
      attachments
    })
    const ok = delivery.ok

    if (ok) {
      for (const q of quotes) {
        await AdminQuote.updateOne(
          { _id: q._id },
          {
            $set: {
              status: q.status === 'draft' ? 'sent' : q.status,
              sentAt: new Date()
            }
          }
        )
        await notifyQuoteWorkflowEvent({
          eventType: 'quote_sent',
          quote: q,
          actorName: auth.user.name || auth.user.email || 'Administrateur',
          clientUserId: q.clientUserId ? String(q.clientUserId) : undefined,
          clientCompanyId: q.clientCompanyId ? String(q.clientCompanyId) : undefined
        })
        // Projet lié : passe de « prospect » à « devis envoyé »
        syncProjectFinanceSafe(q.projectId)
      }
    }

    // delivery 'simulated' = publié au portail mais aucun email parti (SMTP absent) ; copyTo = copie de contrôle ITV
    return NextResponse.json({ success: ok, delivery: delivery.status, to: recipient, copyTo: delivery.bcc, count: quotes.length })
  } catch (error) {
    console.error('Erreur envoi devis:', error)
    return NextResponse.json({ error: 'Erreur lors de l\'envoi du devis' }, { status: 500 })
  }
}
