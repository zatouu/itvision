import { NextRequest, NextResponse } from 'next/server'
import { connectMongoose } from '@/lib/mongoose'
import AcceptanceReport from '@/lib/models/AcceptanceReport'
import { requireAdminApi } from '@/lib/api-auth'
import { generateAcceptancePdf, type AcceptancePdfKind, type AcceptancePdfReport } from '@/lib/pdf-acceptance'
import { sanitizeMongoId } from '@/lib/security-utils'

export const runtime = 'nodejs'

function pdfKind(value: string | null): AcceptancePdfKind | null {
  return value === 'response' || value === 'pv' ? value : null
}

// GET /api/admin/acceptance-reports/pdf?id=…&kind=response|pv
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdminApi(request)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const { searchParams } = new URL(request.url)
    const id = sanitizeMongoId(searchParams.get('id') || '')
    const kind = pdfKind(searchParams.get('kind'))
    if (!id) return NextResponse.json({ error: 'Identifiant manquant ou invalide' }, { status: 400 })
    if (!kind) return NextResponse.json({ error: 'Type de PDF invalide (response ou pv)' }, { status: 400 })

    await connectMongoose()
    const report = await AcceptanceReport.findById(id).lean() as unknown as (AcceptancePdfReport & { numero: string; publishedToClient?: boolean }) | null
    if (!report) return NextResponse.json({ error: 'PV de réception introuvable' }, { status: 404 })

    const pdf = generateAcceptancePdf(report, kind)
    const safeNumero = String(report.numero || id).replace(/[^a-zA-Z0-9_-]+/g, '-')
    const prefix = kind === 'response' ? 'Reponse-reserves' : 'PV-reception'

    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${prefix}-${safeNumero}.pdf"`,
        'Cache-Control': 'private, no-store',
      },
    })
  } catch (error) {
    console.error('Erreur GET /api/admin/acceptance-reports/pdf:', error)
    return NextResponse.json(
      { error: 'Erreur lors de la génération du PDF' },
      { status: 500 },
    )
  }
}
