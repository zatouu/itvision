import { NextRequest, NextResponse } from 'next/server'
import { connectMongoose } from '@/lib/mongoose'
import { requireAdminApi } from '@/lib/api-auth'
import AgentDecision from '@/lib/models/AgentDecision'
import AdminQuote from '@/lib/models/AdminQuote'
import AcceptanceReport from '@/lib/models/AcceptanceReport'
import { Order } from '@/lib/models/Order'
import PriceMatchRequest from '@/lib/models/PriceMatchRequest'
import ReconcileRun from '@/lib/models/ReconcileRun'
import Review from '@/lib/models/Review'
import Shop from '@/lib/models/Shop'
import KycRequest from '@/lib/models/KycRequest'
import Ticket from '@/lib/models/Ticket'
import MaintenanceContract from '@/lib/models/MaintenanceContract'
import VendorPayout from '@/lib/models/VendorPayout'
import type { ActionQueueItem } from '@/lib/admin/action-queue'

/**
 * GET /api/admin/action-queue
 * File d'actions en attente agrégée pour le hub admin (« Pour vous »).
 * Route admin transversale : elle peut compter dans tous les domaines
 * (règle dépôt — les routes /api/admin/* sont transversales).
 * Chaque file est isolée : si un comptage échoue, il vaut 0 sans casser les autres.
 */

type QueueDef = {
  id: string
  espace: 'pilotage' | 'corporate' | 'marketplace' | 'xeuybi' | 'comptes' | 'systeme'
  label: string
  href: string
  tone: ActionQueueItem['tone']
  /** Rôles staff autorisés à voir cette file (miroir des accès des pages cibles). */
  roles: string[]
  count: () => Promise<number>
}

const ADMIN = ['ADMIN', 'SUPER_ADMIN']
const FINANCE = [...ADMIN, 'ACCOUNTANT']
const CATALOG = [...ADMIN, 'PRODUCT_MANAGER']

async function safeCount(fn: () => Promise<number>): Promise<number> {
  try {
    const value = await fn()
    return Number.isFinite(value) ? value : 0
  } catch (error) {
    console.error('action-queue: comptage en échec', error)
    return 0
  }
}

const in60days = () => new Date(Date.now() + 60 * 24 * 3600 * 1000)

function buildQueues(): QueueDef[] {
  return [
    {
      id: 'copilot-decisions',
      espace: 'pilotage',
      label: 'décisions du copilote IA à trancher',
      href: '/admin/copilot',
      tone: 'info',
      roles: ADMIN,
      count: () => AgentDecision.countDocuments({ status: 'pending' })
    },
    {
      id: 'tickets-open',
      espace: 'pilotage',
      label: 'tickets support ouverts',
      href: '/admin/tickets',
      tone: 'default',
      roles: ADMIN,
      count: () => Ticket.countDocuments({ status: 'open' })
    },
    {
      id: 'quotes-draft',
      espace: 'corporate',
      label: 'devis en brouillon à finaliser',
      href: '/admin/devis',
      tone: 'default',
      roles: FINANCE,
      count: () => AdminQuote.countDocuments({ status: 'draft' })
    },
    {
      id: 'acceptance-responded',
      espace: 'corporate',
      label: 'PV de réception ayant reçu une réponse client',
      href: '/admin/receptions',
      tone: 'warning',
      roles: ADMIN,
      count: () => AcceptanceReport.countDocuments({ status: 'responded' })
    },
    {
      id: 'maintenance-expiring',
      espace: 'corporate',
      label: 'contrats de maintenance expirant sous 60 jours',
      href: '/admin/maintenance',
      tone: 'warning',
      roles: FINANCE,
      count: () => MaintenanceContract.countDocuments({ status: 'active', endDate: { $lte: in60days(), $gte: new Date() } })
    },
    {
      id: 'orders-to-process',
      espace: 'marketplace',
      label: 'commandes payées à traiter',
      href: '/admin/commandes',
      tone: 'urgent',
      roles: ADMIN,
      count: () => Order.countDocuments({ paymentStatus: 'completed', status: { $in: ['pending', 'confirmed'] } })
    },
    {
      id: 'price-match',
      espace: 'marketplace',
      label: 'demandes de garantie meilleur prix',
      href: '/admin/prix-alignes',
      tone: 'default',
      roles: CATALOG,
      count: () => PriceMatchRequest.countDocuments({ status: 'pending' })
    },
    {
      id: 'reconcile-1688',
      espace: 'marketplace',
      label: 'fiches de réconciliation 1688 à valider',
      href: '/admin/reconciliation',
      tone: 'info',
      roles: CATALOG,
      count: async () => {
        const rows = await ReconcileRun.aggregate([
          { $match: { status: 'open' } },
          {
            $project: {
              pendingCount: {
                $size: {
                  $filter: {
                    input: '$entries',
                    as: 'entry',
                    cond: { $eq: ['$$entry.status', 'pending'] }
                  }
                }
              }
            }
          },
          { $group: { _id: null, total: { $sum: '$pendingCount' } } }
        ])
        return rows?.[0]?.total || 0
      }
    },
    {
      id: 'reviews-pending',
      espace: 'marketplace',
      label: 'avis produits à modérer',
      href: '/admin/marketplace/avis',
      tone: 'default',
      roles: CATALOG,
      count: () => Review.countDocuments({ status: 'pending' })
    },
    {
      id: 'shops-review',
      espace: 'marketplace',
      label: 'boutiques en attente de validation',
      href: '/admin/marketplace/shops',
      tone: 'warning',
      roles: ADMIN,
      count: () => Shop.countDocuments({ status: 'pending_review' })
    },
    {
      id: 'vendor-payouts',
      espace: 'marketplace',
      label: 'versements vendeurs à honorer',
      href: '/admin/marketplace/shops',
      tone: 'warning',
      roles: FINANCE,
      count: () => VendorPayout.countDocuments({ status: 'pending' })
    },
    {
      id: 'kyc-pending',
      espace: 'xeuybi',
      label: 'dossiers KYC prestataires à examiner',
      href: '/admin/platform/kyc',
      tone: 'default',
      roles: ADMIN,
      count: () => KycRequest.countDocuments({ status: 'pending' })
    }
  ]
}

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, [...ADMIN, 'ACCOUNTANT', 'PRODUCT_MANAGER'])
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status })
  }

  try {
    await connectMongoose()
    const role = String(auth.user.role || '').toUpperCase()
    const visible = buildQueues().filter(queue => queue.roles.includes(role))

    const counts = await Promise.all(visible.map(queue => safeCount(queue.count)))

    const queues: ActionQueueItem[] = visible
      .map((queue, index) => ({
        id: queue.id,
        espace: queue.espace,
        label: queue.label,
        count: counts[index],
        href: queue.href,
        tone: queue.tone
      }))
      .filter(queue => queue.count > 0)
      .sort((a, b) => b.count - a.count)

    return NextResponse.json({
      success: true,
      generatedAt: new Date().toISOString(),
      total: queues.reduce((sum, queue) => sum + queue.count, 0),
      queues
    })
  } catch (error) {
    console.error('GET /api/admin/action-queue error:', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
