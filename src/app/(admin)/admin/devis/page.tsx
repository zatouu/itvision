'use client'

import AdminQuoteGenerator from '@/components/admin/AdminQuoteGenerator'
import AdminTabs from '@/components/admin/AdminTabs'

export default function AdminDevisPage() {
  return (
    <div className="min-h-screen bg-stone-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        <AdminTabs context="finance" />
      </div>
      <AdminQuoteGenerator />
    </div>
  )
}




