export const dynamic = 'force-dynamic'

import { getEnterpriseSession, sessionCan } from '@/lib/enterprise-auth'
import ReceptionsList from './ReceptionsList'

export default async function ReceptionsPage() {
  const session = await getEnterpriseSession('/portail-entreprise/receptions')
  const canRead = sessionCan(session, 'reports:view') || sessionCan(session, 'interventions:ack')

  return <ReceptionsList canRead={canRead} />
}
