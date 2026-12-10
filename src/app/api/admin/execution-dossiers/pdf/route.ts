import { NextRequest, NextResponse } from 'next/server'
import { connectMongoose } from '@/lib/mongoose'
import ExecutionDossier from '@/lib/models/ExecutionDossier'
import { requireAdminApi } from '@/lib/api-auth'
import { generateExecutionDossierPdf, type ExecutionDossierPdfData } from '@/lib/pdf-execution-dossier'
import { brandingImages } from '@/lib/pdf-documents'
import { sanitizeMongoId } from '@/lib/security-utils'

export const runtime = 'nodejs'

// GET /api/admin/execution-dossiers/pdf?id=…
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdminApi(request)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const { searchParams } = new URL(request.url)
    const id = sanitizeMongoId(searchParams.get('id') || '')
    if (!id) return NextResponse.json({ error: 'Identifiant manquant ou invalide' }, { status: 400 })

    await connectMongoose()
    const dossier = await ExecutionDossier.findById(id).lean() as unknown as (ExecutionDossierPdfData & { numero: string }) | null
    if (!dossier) return NextResponse.json({ error: 'Dossier d’exécution introuvable' }, { status: 404 })

    const pdf = generateExecutionDossierPdf(dossier, brandingImages())
    const safeNumero = String(dossier.numero || id).replace(/[^a-zA-Z0-9_-]+/g, '-')

    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="Dossier-execution-${safeNumero}.pdf"`,
        'Cache-Control': 'private, no-store',
      },
    })
  } catch (error) {
    console.error('Erreur GET /api/admin/execution-dossiers/pdf:', error)
    return NextResponse.json(
      { error: 'Erreur lors de la génération du PDF du dossier d’exécution' },
      { status: 500 },
    )
  }
}
