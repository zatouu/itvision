import {
  AlertTriangle,
  CheckCircle,
  Clock,
  FileText,
  Shield,
  ShieldCheck,
} from 'lucide-react'
import { TONE, type StatusDef } from '@/components/portal-ui'

export interface ReserveStatsView {
  total: number
  open: number
  inProgress: number
  lifted: number
  pendingPosition: number
  outOfScope: number
  allLifted: boolean
  blockingTotal: number
  blockingLifted: number
  blockingAllLifted: boolean
}

export interface AcknowledgementView {
  status: 'pending' | 'acknowledged' | 'contested'
  at?: string
  comment?: string
}

export interface AcceptanceReportSummary {
  _id: string
  numero: string
  direction?: 'received' | 'issued'
  title?: string
  site: { name: string; address: string }
  meetingDate?: string
  decision?: 'provisional' | 'definitive' | 'refused'
  status?: 'draft' | 'responded' | 'lifting' | 'definitive' | 'archived'
  liftVisitDate?: string
  definitiveAt?: string
  publishedAt?: string
  clientAcknowledgement: AcknowledgementView
  stats: ReserveStatsView
}

export interface AcceptanceReserveView {
  _id: string
  system: string
  description: string
  perimeter: 'in_scope' | 'out_of_scope' | 'to_verify'
  position: 'pending' | 'accepted' | 'contested'
  positionNote?: string
  commitment?: string
  dueDate?: string
  status: 'open' | 'in_progress' | 'lifted' | 'dropped'
  liftedAt?: string
  liftNote?: string
}

export interface AcceptanceReportDetail extends AcceptanceReportSummary {
  client: { name: string; address: string; phone: string; email: string }
  attendees: Array<{ name: string; organization: string; role?: string }>
  systems: Array<{ label: string; inventory?: string }>
  responseSentAt?: string
  reserves: AcceptanceReserveView[]
  attachments: Array<{
    name: string
    url: string
    type?: string
    size?: number
    uploadedAt?: string
    category?: string
  }>
  createdAt?: string
  updatedAt?: string
}

export const acceptanceStatus: Record<string, StatusDef> = {
  draft: { label: 'Brouillon', color: TONE.neutral, icon: FileText },
  responded: { label: 'Réponse transmise', color: TONE.sky, icon: Clock },
  lifting: { label: 'Levée en cours', color: TONE.amber, icon: Clock },
  definitive: { label: 'Définitif', color: TONE.emerald, icon: CheckCircle },
  archived: { label: 'Archivé', color: TONE.neutral, icon: FileText },
}

export const acceptanceDecision: Record<string, StatusDef> = {
  provisional: { label: 'Réception provisoire', color: TONE.amber, icon: Clock },
  definitive: { label: 'Réception définitive', color: TONE.emerald, icon: CheckCircle },
  refused: { label: 'Réception refusée', color: TONE.red, icon: AlertTriangle },
}

export const acknowledgementStatus: Record<string, StatusDef> = {
  pending: { label: 'Votre avis attendu', color: TONE.amber, icon: Clock },
  acknowledged: { label: 'Accusé réception', color: TONE.emerald, icon: CheckCircle },
  contested: { label: 'Contesté par vous', color: TONE.red, icon: AlertTriangle },
}

export const reservePerimeter: Record<string, StatusDef> = {
  in_scope: { label: 'Dans le périmètre du marché', color: TONE.emerald, icon: ShieldCheck },
  out_of_scope: { label: 'Travaux complémentaires', color: TONE.sky, icon: Shield },
  to_verify: { label: 'En cours de vérification', color: TONE.amber, icon: Clock },
}

export const reservePosition: Record<string, StatusDef> = {
  pending: { label: 'Position en préparation', color: TONE.neutral, icon: Clock },
  accepted: { label: 'Acceptée par IT Vision', color: TONE.emerald, icon: CheckCircle },
  contested: { label: 'Contestée par IT Vision', color: TONE.orange, icon: AlertTriangle },
}

export const reserveStatus: Record<string, StatusDef> = {
  open: { label: 'Ouverte', color: TONE.orange, icon: Clock },
  in_progress: { label: 'En cours de levée', color: TONE.sky, icon: Clock },
  lifted: { label: 'Levée', color: TONE.emerald, icon: CheckCircle },
  dropped: { label: 'Abandonnée', color: TONE.neutral, icon: FileText },
}

export function directionLabel(direction?: string): string {
  return direction === 'issued' ? 'PV émis par IT Vision' : 'Réception de vos travaux'
}
