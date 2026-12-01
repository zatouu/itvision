/**
 * POST /api/market/sourcing/track/[token]/photo
 * Le client ajoute (ou remplace) la photo de sa demande depuis sa page de suivi —
 * « Trouvez-moi » fonctionne d'abord par image, une demande sans photo est moins
 * bien servie. Autorisé tant que la recherche est en cours (pas après proposition).
 */
import { NextRequest, NextResponse } from 'next/server'
import { writeFile, mkdir } from 'fs/promises'
import { existsSync } from 'fs'
import path from 'path'
import crypto from 'crypto'
import { connectMongoose } from '@/lib/mongoose'
import SourcingRequest from '@/lib/models/SourcingRequest'
import { applyRateLimit, RateLimiter } from '@/lib/rate-limiter'
import { notifyAdmins } from '@/lib/notify'

export const dynamic = 'force-dynamic'

const photoLimiter = new RateLimiter(60 * 60 * 1000, 10)
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const MAX_IMAGE_SIZE = 8 * 1024 * 1024

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const limited = await applyRateLimit(request, photoLimiter)
  if (limited) return limited

  const resolved = await params
  const token = (resolved?.token || '').trim()
  if (!token || token.length < 16) {
    return NextResponse.json({ error: 'Lien invalide' }, { status: 400 })
  }

  let file: File | null = null
  try {
    const form = await request.formData()
    const raw = form.get('photo')
    if (raw instanceof File) file = raw
  } catch {
    return NextResponse.json({ error: 'Formulaire invalide' }, { status: 400 })
  }
  if (!file) return NextResponse.json({ error: 'Photo manquante' }, { status: 400 })
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return NextResponse.json({ error: 'Format non supporté (jpeg, png, webp)' }, { status: 400 })
  }
  if (file.size > MAX_IMAGE_SIZE) {
    return NextResponse.json({ error: 'Image trop volumineuse (max 8 Mo)' }, { status: 400 })
  }

  await connectMongoose()
  const doc = await SourcingRequest.findOne({ publicToken: token })
  if (!doc) return NextResponse.json({ error: 'Demande introuvable' }, { status: 404 })

  if (!['new', 'in_research'].includes(doc.status)) {
    return NextResponse.json(
      { error: 'La recherche est déjà aboutie — la photo ne peut plus être modifiée' },
      { status: 409 }
    )
  }

  const buf = Buffer.from(await file.arrayBuffer())
  const hash = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 32)
  const ext = (path.extname(file.name) || `.${(file.type.split('/')[1] || 'jpg')}`).toLowerCase()
  const safeExt = /^\.(jpg|jpeg|png|webp|gif)$/i.test(ext) ? ext : '.jpg'
  const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safeExt}`
  const uploadDir = path.join(process.cwd(), 'public', 'uploads', 'sourcing')
  if (!existsSync(uploadDir)) await mkdir(uploadDir, { recursive: true })
  await writeFile(path.join(uploadDir, filename), buf)

  const hadImage = Boolean(doc.imageUrl)
  doc.imageUrl = `/api/uploads/sourcing/${filename}`
  doc.imageHash = hash
  await doc.save()

  // L'équipe est prévenue : la recherche par image peut démarrer/reprendre
  void notifyAdmins({
    type: 'info',
    title: `Photo ${hadImage ? 'remplacée' : 'ajoutée'} — ${doc.reference}`,
    message: `Le client a ${hadImage ? 'remplacé' : 'ajouté'} la photo de sa demande « ${(doc.title || doc.description).slice(0, 60)} ».`,
    actionUrl: '/admin/market/sourcing-requests',
    metadata: { sourcingRequestId: String(doc._id), reference: doc.reference },
  })

  return NextResponse.json({ ok: true, imageUrl: doc.imageUrl })
}
