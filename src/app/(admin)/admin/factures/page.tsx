import InvoiceGenerator from '@/components/InvoiceGenerator'
import AdminTabs from '@/components/admin/AdminTabs'

export default function AdminFacturesPage() {
  return (
    <div className="bg-stone-50 min-h-screen">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        <AdminTabs context="finance" />
      </div>
      <InvoiceGenerator />
    </div>
  )
}