import AdminTabs from '@/components/admin/AdminTabs'
import AccountingDashboard from '@/components/AccountingDashboard'
import AccountingExport from '@/components/admin/AccountingExport'
import { cookies } from 'next/headers'
import { verifyAuthToken } from '@/lib/jwt'

export default async function AdminComptabilitePage() {
  const cookieStore = await cookies()
  const token = cookieStore.get('auth-token')?.value
  let allowed = false
  try {
    if (token) {
      const decoded = await verifyAuthToken(token)
      const role = String(decoded.role || '').toUpperCase()
      allowed = ['ADMIN', 'SUPER_ADMIN', 'ACCOUNTANT'].includes(role)
    }
  } catch {}

  if (!allowed) {
    return (
      <div className="pt-2 pb-6">
        <div className="max-w-3xl mx-auto text-center bg-white p-8 rounded-xl border">
          <h2 className="text-xl font-bold mb-2">Accès refusé</h2>
          <p className="text-stone-600">Cette section est réservée aux administrateurs et comptables.</p>
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        <AdminTabs context="finance" />
      </div>
      <div className="mt-4 space-y-6">
        <AccountingExport />
        <AccountingDashboard />
      </div>
    </div>
  )
}

