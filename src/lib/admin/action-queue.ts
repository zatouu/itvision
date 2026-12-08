/**
 * Types partagés de la file d'actions du hub admin (« Pour vous »).
 * Consommés par /api/admin/action-queue et les composants du hub.
 */
export type ActionQueueItem = {
  id: string
  espace: string
  label: string
  count: number
  href: string
  tone: 'default' | 'warning' | 'urgent' | 'info'
}
