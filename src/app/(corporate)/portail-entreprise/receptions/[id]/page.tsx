export const dynamic = 'force-dynamic'

import { getEnterpriseSession, sessionCan } from '@/lib/enterprise-auth'
import ReceptionDetail from './ReceptionDetail'

export default async function ReceptionDetailPage() {
  const session = await getEnterpriseSession('/portail-entreprise/receptions')
  const canRead = sessionCan(session, 'reports:view') || sessionCan(session, 'interventions:ack')
  const canAck = sessionCan(session, 'interventions:ack')

  return <ReceptionDetail canRead={canRead} canAck={canAck} />
}
