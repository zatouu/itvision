import { NextRequest, NextResponse } from 'next/server'
import { verifyAuthServer } from '@/lib/auth-server'
import { applyRateLimit, apiRateLimiter } from '@/lib/rate-limiter'
import {
  fetchProtectedResource,
  parsePublicUrl,
  assertPublicHostname,
  ExternalFetchError,
  EXTERNAL_IMAGE_MAX_BYTES,
} from '@/lib/market/external-product'

export const dynamic = 'force-dynamic'
export const maxDuration = 20

/**
 * GET /api/admin/image-proxy?url=<image externe> — proxy admin pour les images
 * hotlink-protégées (alicdn/1688 bloque l'affichage direct depuis un domaine
 * tiers). Réservé au staff : ne pas en faire un proxy public ouvert.
 * Le fetch passe par la même protection SSRF que compare-external.
 */
export async function GET(request: NextRequest) {
  const limited = await applyRateLimit(request, apiRateLimiter)
  if (limited) return limited
  const auth = await verifyAuthServer(request)
  if (!auth.isAuthenticated || !auth.user) {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
  }
  const role = String(auth.user.role || '').toUpperCase()
  if (!['ADMIN', 'SUPER_ADMIN', 'PRODUCT_MANAGER', 'ACCOUNTANT'].includes(role)) {
    return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  }

  const raw = request.nextUrl.searchParams.get('url') || ''
  if (!raw || raw.length > 2000) return NextResponse.json({ error: 'url invalide' }, { status: 400 })
  try {
    const parsed = parsePublicUrl(raw)
    await assertPublicHostname(parsed.hostname)
    // Pas de Referer côté serveur : l'anti-leech alicdn bloque les referers
    // étrangers (ddm.sn) mais sert l'image quand le referer est absent.
    const res = await fetchProtectedResource(parsed.toString(), {
      maxBytes: EXTERNAL_IMAGE_MAX_BYTES,
      accept: 'image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.5',
    })
    const type = res.contentType.startsWith('image/') ? res.contentType : 'image/jpeg'
    return new NextResponse(new Uint8Array(res.buffer), {
      headers: {
        'Content-Type': type,
        'Cache-Control': 'private, max-age=86400',
      },
    })
  } catch (error) {
    if (error instanceof ExternalFetchError && (error.kind === 'invalid_url' || error.kind === 'blocked_host')) {
      return NextResponse.json({ error: 'url invalide' }, { status: 400 })
    }
    return NextResponse.json({ error: 'image inaccessible' }, { status: 502 })
  }
}
