'use client'

import { ReactNode } from 'react'
import ToastProvider from '@/components/ToastProvider'
import AdminShell from '@/components/admin/shell/AdminShell'

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <AdminShell>{children}</AdminShell>
    </ToastProvider>
  )
}
