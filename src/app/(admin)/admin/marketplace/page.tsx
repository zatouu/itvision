import AdminMarketplaceManager from '@/components/AdminMarketplaceManager'
import EspaceActionStrip from '@/components/admin/EspaceActionStrip'
import { cookies } from 'next/headers'
import { verifyAuthToken } from '@/lib/jwt'

export default async function AdminMarketplacePage() {
  const cookieStore = await cookies()
  const token = cookieStore.get('auth-token')?.value
  let allowed = false
  try {
    if (token) {
      const decoded = await verifyAuthToken(token)
      const role = String(decoded.role || '').toUpperCase()
      allowed = ['ADMIN', 'SUPER_ADMIN'].includes(role)
    }
  } catch {}

  if (!allowed) {
    return (
      <div className="pt-2 pb-6">
        <div className="max-w-3xl mx-auto text-center bg-white p-8 rounded-xl border">
          <h2 className="text-xl font-bold mb-2">Accès refusé</h2>
          <p className="text-stone-600">Cette section est réservée aux administrateurs.</p>
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="p-6 max-w-7xl mx-auto">
        <EspaceActionStrip espace="marketplace" />
        <AdminMarketplaceManager />
      </div>
    </div>
  )
}

