import { NextRequest, NextResponse } from 'next/server'
import { connectMongoose } from '@/lib/mongoose'
import AdminQuote from '@/lib/models/AdminQuote'
import AdminInvoice from '@/lib/models/AdminInvoice'
import User from '@/lib/models/User'
import Client from '@/lib/models/Client'
import { requireAdminApi } from '@/lib/api-auth'
import { computeQuoteTotals, isQuoteLocked, nextQuoteNumero, syncProjectWithQuoteDecision } from '@/lib/finance/billing'
import { syncProjectFinance, syncProjectFinanceSafe } from '@/lib/finance/project-finance'
import Project from '@/lib/models/Project'

const QUOTE_STATUSES = ['draft', 'sent', 'accepted', 'rejected']

function asObjectIdString(value: any): string | null {
  const s = String(value || '').trim()
  if (!s) return null
  return /^[a-fA-F0-9]{24}$/.test(s) ? s : null
}

async function resolveClientLinks(body: any): Promise<{ clientUserId?: string; clientCompanyId?: string }> {
  const directUserId = asObjectIdString(body?.clientUserId)
  const directCompanyId = asObjectIdString(body?.clientCompanyId)
  if (directUserId || directCompanyId) {
    return {
      clientUserId: directUserId || undefined,
      clientCompanyId: directCompanyId || undefined
    }
  }

  const email = String(body?.client?.email || '').trim().toLowerCase()
  const nameOrCompany = String(body?.client?.name || '').trim()

  const links: { clientUserId?: string; clientCompanyId?: string } = {}

  if (email) {
    const user = await User.findOne({ email }).select({ _id: 1 }).lean() as any
    if (user?._id) links.clientUserId = String(user._id)

    const client = await Client.findOne({ email }).select({ _id: 1 }).lean() as any
    if (client?._id) links.clientCompanyId = String(client._id)
  }

  if (!links.clientCompanyId && nameOrCompany) {
    const client = await Client.findOne({ $or: [{ company: nameOrCompany }, { name: nameOrCompany }] })
      .select({ _id: 1 })
      .lean() as any
    if (client?._id) links.clientCompanyId = String(client._id)
  }

  return links
}

// GET: Récupérer tous les devis
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdminApi(request)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    await connectMongoose()
    
    // Récupérer tous les devis
    const quotes = await AdminQuote.find()
      .sort({ createdAt: -1 })
      .lean()

    return NextResponse.json({ quotes })
  } catch (error) {
    console.error('Erreur GET /api/admin/quotes:', error)
    return NextResponse.json(
      { error: 'Erreur lors de la récupération des devis' },
      { status: 500 }
    )
  }
}

// POST: Créer ou mettre à jour un devis
export async function POST(request: NextRequest) {
  try {
    const auth = await requireAdminApi(request)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const body = await request.json()

    await connectMongoose()
    
    const id = asObjectIdString(body?._id) || asObjectIdString(body?.id)
    const projectId = asObjectIdString(body?.projectId)
    const unlinkProject = body?.projectId === null || body?.projectId === ''

    const existing = id ? await AdminQuote.findById(id).select('numero status projectId').lean() as any : null
    if (id && !existing) return NextResponse.json({ error: 'Devis introuvable' }, { status: 404 })
    if (existing && isQuoteLocked(existing.status)) {
      return NextResponse.json(
        { error: 'Ce devis a été accepté par le client : il ne peut plus être modifié. Créez une nouvelle version.' },
        { status: 409 }
      )
    }
    if (projectId && !(await Project.exists({ _id: projectId }))) {
      return NextResponse.json({ error: 'Projet lié introuvable' }, { status: 404 })
    }
    const status = body.status || existing?.status || 'draft'
    if (!QUOTE_STATUSES.includes(status)) {
      return NextResponse.json({ error: `Statut invalide : ${status}` }, { status: 400 })
    }

    const links = await resolveClientLinks(body)

    // Montants recalculés côté serveur : le navigateur ne fait foi que pour les lignes saisies.
    // Garde anti double-majoration BRS : à la réécriture d'un devis existant, une ligne de
    // main-d'œuvre renvoyée sans netUnitPrice (client incomplet, script, ancien enregistrement)
    // reprend le net stocké — sinon le prix déjà majoré serait majoré une seconde fois.
    const bodyProducts = Array.isArray(body.products) ? body.products : []
    if (existing && Array.isArray(existing.products)) {
      bodyProducts.forEach((p: any, i: number) => {
        const prev: any = (existing!.products as any[])[i]
        if (p && p.isLabor && !(Number(p.netUnitPrice) > 0) && prev && Number(prev.netUnitPrice) > 0) {
          p.netUnitPrice = prev.netUnitPrice
        }
      })
    }
    const totals = computeQuoteTotals(bodyProducts, {
      applyBRS: Boolean(body.applyBRS),
      brsThreshold: Number(body.brsThreshold ?? 25000),
      taxAmount: body.taxAmount,
      other: body.other,
    })

    // Numéro : auto à la création, surchargeable manuellement — avec garde anti-doublon
    // car il est référencé par les factures, emails et PDF.
    const requestedNumero = String(body.numero || '').trim()
    let numero = existing?.numero || ''
    if (requestedNumero && requestedNumero !== existing?.numero) {
      const dup = await AdminQuote.exists({
        numero: requestedNumero,
        ...(existing?._id ? { _id: { $ne: existing._id } } : {}),
      })
      if (dup) {
        return NextResponse.json({ error: `Le numéro ${requestedNumero} est déjà utilisé par un autre devis` }, { status: 409 })
      }
      numero = requestedNumero
    }
    if (!numero) numero = await nextQuoteNumero()

    const quoteData: any = {
      numero,
      title: body.title,
      date: body.date ? new Date(body.date) : new Date(),
      client: body.client,
      products: totals.products.map((p, i) => {
        const cost = Number((body.products || [])[i]?.unitCost)
        return {
          productId: asObjectIdString(p.productId) || undefined,
          description: p.description,
          quantity: p.quantity,
          unitPrice: p.unitPrice,
          netUnitPrice: p.netUnitPrice,
          taxable: p.taxable,
          isLabor: p.isLabor,
          unitCost: Number.isFinite(cost) && cost > 0 ? cost : undefined,
          total: p.total,
        }
      }),
      depositPercent: Number.isFinite(Number(body.depositPercent)) && body.depositPercent !== '' && body.depositPercent !== null
        ? Math.min(100, Math.max(0, Math.round(Number(body.depositPercent))))
        : undefined,
      subtotal: totals.subtotal,
      applyBRS: Boolean(body.applyBRS),
      brsThreshold: Number(body.brsThreshold ?? 25000),
      brsAmount: totals.brsAmount,
      taxAmount: totals.taxAmount,
      other: totals.other,
      total: totals.total,
      status,
      notes: body.notes,
      bonCommande: body.bonCommande,
      dateLivraison: body.dateLivraison,
      conditions: body.conditions,
      createdBy: auth.user.id,
      projectId: projectId || undefined,
      clientUserId: links.clientUserId,
      clientCompanyId: links.clientCompanyId,
      attachments: Array.isArray(body.attachments) ? body.attachments : undefined
    }

    let quote: any
    if (id) {
      quote = await AdminQuote.findByIdAndUpdate(id, {
        $set: quoteData,
        ...(unlinkProject ? { $unset: { projectId: 1 } } : {}),
      }, { new: true, runValidators: true }).lean()
      if (!quote) return NextResponse.json({ error: 'Devis introuvable' }, { status: 404 })
    } else {
      const created = new AdminQuote(quoteData)
      await created.save()
      quote = created.toObject()
    }

    // Décision enregistrée par l'admin (accord téléphonique, bon de commande papier...) : même effet que côté portail
    if ((status === 'accepted' || status === 'rejected') && existing?.status !== status) {
      if (status === 'accepted' && !quote.acceptedAt) {
        await AdminQuote.updateOne({ _id: quote._id }, { $set: { acceptedAt: new Date() } })
      }
      await syncProjectWithQuoteDecision(quote, status, auth.user.email || 'Admin').catch((err) =>
        console.error('Synchro projet après décision devis:', err)
      )
    }

    // Montants du projet = devis liés : resynchroniser l'ancien et le nouveau projet
    const previousProjectId = existing?.projectId ? String(existing.projectId) : ''
    const currentProjectId = quote.projectId ? String(quote.projectId) : ''
    if (currentProjectId) await syncProjectFinance(currentProjectId).catch(err => console.error('Synchro montants projet:', err))
    if (previousProjectId && previousProjectId !== currentProjectId) syncProjectFinanceSafe(previousProjectId)

    return NextResponse.json({ success: true, quote })
  } catch (error: any) {
    console.error('Erreur POST /api/admin/quotes:', error)
    return NextResponse.json(
      { error: error?.code === 11000 ? 'Numéro de devis déjà utilisé' : 'Erreur lors de la sauvegarde du devis' },
      { status: error?.code === 11000 ? 409 : 500 }
    )
  }
}

// DELETE: Supprimer un devis
export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireAdminApi(request)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const { searchParams } = new URL(request.url)
    const quoteId = searchParams.get('id')

    if (!quoteId) {
      return NextResponse.json({ error: 'ID manquant' }, { status: 400 })
    }

    await connectMongoose()

    const quote = await AdminQuote.findById(quoteId).select('status projectId').lean() as any
    if (!quote) return NextResponse.json({ error: 'Devis introuvable' }, { status: 404 })
    if (isQuoteLocked(quote.status)) {
      return NextResponse.json({ error: 'Un devis accepté ne peut pas être supprimé' }, { status: 409 })
    }
    const invoiced = await AdminInvoice.exists({ quoteId: String(quoteId), status: { $ne: 'cancelled' } })
    if (invoiced) {
      return NextResponse.json({ error: 'Ce devis est lié à une facture : il ne peut pas être supprimé' }, { status: 409 })
    }

    await AdminQuote.findByIdAndDelete(quoteId)
    syncProjectFinanceSafe(quote.projectId)

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Erreur DELETE /api/admin/quotes:', error)
    return NextResponse.json(
      { error: 'Erreur lors de la suppression du devis' },
      { status: 500 }
    )
  }
}

