'use client'

import { useEffect, useState, useMemo } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft, Edit3, Save, Loader2, CheckCircle2, AlertCircle, Clock,
  FileText, Image as ImageIcon, TrendingDown, Wallet, Activity,
  FolderKanban, MessageSquare, Flag, Layers, BarChart3, Zap, Trash2,
  Plus, X, ExternalLink, Download, Lock, Unlock, Play, Check,
  ChevronRight, Calendar, MapPin, Phone, Mail, Building2, User,
  DollarSign, Package, Wrench, Eye, ClipboardCheck, NotebookPen, Stamp, ClipboardList
} from 'lucide-react'
import { useToastContext } from '@/components/ToastProvider'
import WorkflowMiniPanel from '@/components/WorkflowMiniPanel'
import MilestoneDetailView from '@/components/admin/MilestoneDetailView'
import ProjectPipeline from '@/components/admin/projects/ProjectPipeline'
import ProjectTaskBoard from '@/components/admin/projects/ProjectTaskBoard'
import ProjectFinancePanel from '@/components/admin/projects/ProjectFinancePanel'
import ProjectBudgetPanel from '@/components/admin/projects/ProjectBudgetPanel'
import ProjectTeamCard from '@/components/admin/projects/ProjectTeamCard'
import ProjectReceptionTab from '@/components/admin/projects/ProjectReceptionTab'
import ProjectInterventionsTab from '@/components/admin/projects/ProjectInterventionsTab'
import ProjectReportsTab from '@/components/admin/projects/ProjectReportsTab'
import ProjectJournal from '@/components/projects/ProjectJournal'
import FileDropZone from '@/components/ui/FileDropZone'
import NumInput from '@/components/ui/NumInput'
import { DOCUMENT_ACCEPT, uploadFile } from '@/lib/http/upload-file'
import { apiErrorMessage, readJsonResponse } from '@/lib/http/read-json'
import { allowedTransitions, normalizeProjectStatus, PROJECT_STATUSES, PROJECT_STATUS_META, type ProjectTask, type ProjectTeamMember } from '@/lib/projects/workflow'
import { ITV_DOMAINS, type ItvDomain } from '@/lib/portal/project-view'

interface Project {
  _id: string
  name: string
  description?: string
  address: string
  clientId: string
  clientCompanyId?: any
  status: string
  startDate: string
  endDate?: string
  currentPhase?: string
  progress: number
  serviceType?: string
  clientSnapshot?: { company: string; contact: string; phone: string; email: string }
  value?: number
  margin?: number
  milestones?: Array<{
    id: string; name: string; status: 'pending' | 'in_progress' | 'completed' | 'delayed'
    dueDate?: string; description?: string; completedDate?: string
  }>
  sharedNotes?: Array<{
    id: string; author: string; role: 'ADMIN' | 'TECHNICIAN' | 'CLIENT'
    createdAt: string; message: string; clientVisible?: boolean
  }>
  timeline?: Array<{
    id: string; date: string; type: string; title: string
    description?: string; author: string
  }>
  documents?: Array<{ id: string; name: string; url: string; type: string; uploadDate?: string; clientVisible?: boolean }>
  metrics?: { tasksTotal?: number; tasksCompleted?: number; budgetPlanned?: number; budgetUsed?: number; satisfactionScore?: number }
  clientAccess?: boolean
  reception?: {
    requestedAt?: string; warrantyMonths?: number; signedAt?: string; decision?: 'accepted' | 'reserves'; reserves?: string
    signature?: string; signatureName?: string; signatureTitle?: string; warrantyEnd?: string; reservesLiftedAt?: string
  }
  quote?: { id: string; totalHT: number; totalTTC: number; status: string } | null
  createdAt: string
  updatedAt: string
}

interface ExpenseItem {
  _id: string; numero: string; label: string; category: string
  amountTTC: number; netPayable: number; paymentStatus: string
  expenseDate: string; paidAmount: number
}

interface ProjectImage {
  _id: string; filename: string; url: string; title?: string; description?: string; isMain: boolean; order: number; createdAt: string; clientVisible?: boolean
}

type TabKey = 'overview' | 'tasks' | 'journal' | 'reception' | 'interventions' | 'reports' | 'finance' | 'edit' | 'milestones' | 'notes' | 'expenses' | 'documents' | 'photos' | 'timeline' | 'workflow' | 'cashflow'

const TABS: { key: TabKey; label: string; icon: any }[] = [
  { key: 'overview', label: 'Vue d\'ensemble', icon: FolderKanban },
  { key: 'tasks', label: 'Tâches', icon: Layers },
  { key: 'journal', label: 'Journal de chantier', icon: NotebookPen },
  { key: 'reception', label: 'Réception', icon: Stamp },
  { key: 'interventions', label: 'Interventions', icon: Wrench },
  { key: 'reports', label: 'Rapports', icon: ClipboardList },
  { key: 'finance', label: 'Devis & factures', icon: DollarSign },
  { key: 'edit', label: 'Édition', icon: Edit3 },
  { key: 'milestones', label: 'Jalons', icon: Flag },
  { key: 'notes', label: 'Notes', icon: MessageSquare },
  { key: 'expenses', label: 'Dépenses', icon: TrendingDown },
  { key: 'documents', label: 'Documents', icon: FileText },
  { key: 'photos', label: 'Photos', icon: ImageIcon },
  { key: 'timeline', label: 'Timeline', icon: Activity },
  { key: 'workflow', label: 'Workflow', icon: Zap },
  { key: 'cashflow', label: 'Cashflow', icon: Wallet },
]

const STATUS_COLORS: Record<string, string> = Object.fromEntries(PROJECT_STATUSES.map(s => [s, PROJECT_STATUS_META[s].color]))
const STATUS_LABELS: Record<string, string> = Object.fromEntries(PROJECT_STATUSES.map(s => [s, PROJECT_STATUS_META[s].label]))
const MSTATUS_LABELS: Record<string, string> = { pending: 'En attente', in_progress: 'En cours', completed: 'Terminé', delayed: 'Retard' }
const MSTATUS_COLORS: Record<string, string> = { pending: 'bg-stone-100 text-stone-600', in_progress: 'bg-blue-100 text-blue-700', completed: 'bg-emerald-100 text-emerald-800', delayed: 'bg-orange-100 text-orange-700' }

const fmt = (n?: number) => `${Math.round(Number(n) || 0).toLocaleString('fr-FR')} FCFA`
const fd = (d?: string) => d ? new Date(d).toLocaleDateString('fr-FR') : '-'

export default function ProjectDetailPage() {
  const { id } = useParams() as { id: string }
  const router = useRouter()
  const toast = useToastContext()

  const [project, setProject] = useState<Project | null>(null)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<TabKey>('overview')
  const [saving, setSaving] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [receptionBusy, setReceptionBusy] = useState(false)
  const [warrantyMonths, setWarrantyMonths] = useState(12)

  // Edit state
  const [editing, setEditing] = useState<Partial<Project>>({})
  type ClientEdit = { mode: 'account' | 'external'; id: string; snapshot: { company: string; contact: string; phone: string; email: string }; dirty: boolean }
  const [clientEdit, setClientEdit] = useState<ClientEdit | null>(null)
  const [clientOptions, setClientOptions] = useState<Array<{ id: string; name: string }> | null>(null)

  useEffect(() => {
    if (activeTab !== 'edit' || !project) return
    const cid = project.clientId && typeof project.clientId === 'object' ? String((project.clientId as any)._id || '') : String(project.clientId || '')
    const snap = project.clientSnapshot || { company: '', contact: '', phone: '', email: '' }
    setClientEdit({ mode: cid ? 'account' : 'external', id: cid, snapshot: { company: snap.company || '', contact: snap.contact || '', phone: snap.phone || '', email: snap.email || '' }, dirty: false })
    if (!clientOptions) {
      fetch('/api/admin/clients?limit=300', { credentials: 'include' })
        .then(r => r.json())
        .then(d => setClientOptions((d.clients || []).map((c: any) => ({ id: String(c.id || c._id), name: [c.company, c.name].filter(Boolean).join(' — ') || c.email || 'Client' }))))
        .catch(() => setClientOptions([]))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, project?._id])

  // Associated data
  const [expenses, setExpenses] = useState<ExpenseItem[]>([])
  const [newExpense, setNewExpense] = useState({ label: '', amountTTC: '', category: 'achat_materiel', expenseDate: '', paymentStatus: 'unpaid' })
  const [savingExpense, setSavingExpense] = useState(false)
  const [editingExpense, setEditingExpense] = useState<ExpenseItem | null>(null)
  const emptyExpense = { label: '', amountTTC: '', category: 'achat_materiel', expenseDate: '', paymentStatus: 'unpaid' }

  const reloadExpenses = async () => {
    const eRes = await fetch(`/api/admin/expenses?projectId=${id}`, { credentials: 'include' })
    if (eRes.ok) { const ed = await eRes.json(); setExpenses(ed.expenses || []) }
  }

  const startEditExpense = (e: ExpenseItem) => {
    setEditingExpense(e)
    setNewExpense({
      label: e.label || '',
      amountTTC: String(e.amountTTC || ''),
      category: e.category || 'autre',
      expenseDate: e.expenseDate ? String(e.expenseDate).slice(0, 10) : '',
      paymentStatus: ['paid', 'partial'].includes(e.paymentStatus) ? e.paymentStatus : 'unpaid',
    })
  }

  const cancelEditExpense = () => { setEditingExpense(null); setNewExpense(emptyExpense) }

  const handleAddExpense = async () => {
    const amount = Number(String(newExpense.amountTTC).replace(/\s/g, ''))
    if (!newExpense.label.trim() || !Number.isFinite(amount) || amount <= 0) return
    setSavingExpense(true)
    try {
      const res = await fetch('/api/admin/expenses', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({
          ...(editingExpense ? { _id: editingExpense._id } : {}),
          projectId: id, label: newExpense.label.trim(), amountHT: amount, taxRate: 0, category: newExpense.category,
          expenseDate: newExpense.expenseDate || undefined, paymentStatus: newExpense.paymentStatus,
          // Un règlement partiel déjà saisi est conservé
          ...(editingExpense && newExpense.paymentStatus === 'partial' ? { paidAmount: editingExpense.paidAmount } : {}),
        }),
      })
      const d = await res.json().catch(() => null)
      if (!res.ok || !d?.success) throw new Error(d?.error || (editingExpense ? 'Modification impossible' : 'Ajout impossible'))
      await reloadExpenses()
      toast.success(editingExpense ? 'Dépense modifiée' : 'Dépense ajoutée')
      setEditingExpense(null)
      setNewExpense(emptyExpense)
    } catch (e: any) {
      toast.error(e?.message || 'Enregistrement de la dépense impossible')
    } finally {
      setSavingExpense(false)
    }
  }

  const handleDeleteExpense = async (e: ExpenseItem) => {
    if (!confirm(`Supprimer la dépense « ${e.label} » ?`)) return
    try {
      const res = await fetch(`/api/admin/expenses?id=${e._id}`, { method: 'DELETE', credentials: 'include' })
      const d = await res.json().catch(() => null)
      if (!res.ok || !d?.success) throw new Error(d?.error || 'Suppression impossible')
      if (editingExpense?._id === e._id) cancelEditExpense()
      await reloadExpenses()
      toast.success('Dépense supprimée')
    } catch (err: any) {
      toast.error(err?.message || 'Suppression impossible')
    }
  }
  const [images, setImages] = useState<ProjectImage[]>([])
  const [loadingAssoc, setLoadingAssoc] = useState(false)

  // Milestones
  const [newMilestone, setNewMilestone] = useState({ name: '', dueDate: '' })
  const [msSaving, setMsSaving] = useState(false)
  const [dragMilestoneId, setDragMilestoneId] = useState<string | null>(null)
  const [dragOverCol, setDragOverCol] = useState<string | null>(null)

  // Notes
  const [newNote, setNewNote] = useState('')

  // Document upload
  const [newDoc, setNewDoc] = useState({ name: '', url: '', type: 'technical', clientVisible: true })
  const [previewDoc, setPreviewDoc] = useState<{ id: string; name: string; url: string; type: string } | null>(null)

  // Milestone detail modal
  const [selectedMilestone, setSelectedMilestone] = useState<any | null>(null)

  // Rafraîchit le pipeline après une action financière ou une modification
  const [workflowKey, setWorkflowKey] = useState(0)
  const [uploadingDocs, setUploadingDocs] = useState(false)

  // Équipe terrain, tâches partagées entre le Kanban et le journal de chantier
  const [team, setTeam] = useState<ProjectTeamMember[]>([])
  const [tasks, setTasks] = useState<ProjectTask[]>([])
  const [tasksKey, setTasksKey] = useState(0)

  // Les jalons suivent leurs tâches côté serveur : on les relit pour que l'onglet Édition n'écrase pas l'état réel
  const syncMilestones = async () => {
    try {
      const res = await fetch(`/api/projects?id=${id}`, { credentials: 'include' })
      const fresh = ((await readJsonResponse(res)).projects || []).find((x: any) => String(x._id || x.id) === id)
      if (!fresh) return
      setProject(prev => prev ? { ...prev, milestones: fresh.milestones, progress: fresh.progress } : prev)
      setEditing(prev => ({ ...prev, milestones: fresh.milestones, progress: fresh.progress }))
    } catch { /* l'affichage reste celui du dernier chargement */ }
  }

  useEffect(() => {
    fetch(`/api/projects/${id}/team`, { credentials: 'include' })
      .then(readJsonResponse)
      .then(d => setTeam(d.team || []))
      .catch(() => {})
    fetch(`/api/projects/${id}/tasks`, { credentials: 'include' })
      .then(readJsonResponse)
      .then(d => setTasks(d.tasks || []))
      .catch(() => {})
  }, [id])

  const loadProject = async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/projects?id=${id}`, { credentials: 'include' })
      const data = await res.json()
      const p = (data.projects || []).find((x: any) => String(x._id || x.id) === id)
      if (p) {
        const normalized: Project = { ...p, _id: String(p._id || p.id) }
        setProject(normalized)
        setEditing({ ...normalized })
      }
    } catch (e) { console.error(e) }
    setLoading(false)
  }

  const loadAssoc = async () => {
    setLoadingAssoc(true)
    try {
      const [eRes, iRes] = await Promise.all([
        fetch(`/api/admin/expenses?projectId=${id}`, { credentials: 'include' }),
        fetch(`/api/projects/${id}/images`, { credentials: 'include' })
      ])
      if (eRes.ok) { const d = await eRes.json(); setExpenses(d.expenses || []) }
      if (iRes.ok) { const d = await iRes.json(); setImages(d.images || []) }
    } catch (e) { console.error(e) }
    setLoadingAssoc(false)
  }

  useEffect(() => { loadProject() }, [id])
  useEffect(() => { if (project) loadAssoc() }, [project])

  const handleSave = async () => {
    if (!editing._id) return
    setSaving(true)
    try {
      const res = await fetch('/api/projects', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          id: editing._id,
          name: editing.name,
          description: editing.description,
          address: editing.address,
          status: editing.status,
          progress: editing.progress,
          currentPhase: editing.currentPhase,
          startDate: (editing as any).startDate || undefined,
          endDate: editing.endDate || null,
          value: editing.value,
          serviceType: editing.serviceType,
          clientAccess: editing.clientAccess,
          ...(clientEdit?.dirty
            ? clientEdit.mode === 'external'
              ? { clientId: null, clientSnapshot: clientEdit.snapshot }
              : { clientId: clientEdit.id, clientSnapshot: clientEdit.snapshot }
            : {}),
        })
      })
      if (!res.ok) {
        const err = await readJsonResponse(res)
        throw new Error(apiErrorMessage(res, err, 'Erreur lors de la sauvegarde'))
      }
      const data = await res.json()
      const updated = data.project as Project
      setProject(updated)
      setEditing({ ...updated })
      setClientEdit(c => c && { ...c, dirty: false })
      setWorkflowKey(k => k + 1)
      toast.success('Projet mis à jour', { description: data.warning || updated.name })
    } catch (err: any) {
      toast.error(err?.message || 'Erreur lors de la sauvegarde')
    } finally { setSaving(false) }
  }

  const receptionAction = async (action: 'request' | 'lift' | 'cancel') => {
    if (!project?._id) return
    if (action === 'cancel' && !confirm('Annuler la demande de réception ?')) return
    setReceptionBusy(true)
    try {
      const res = await fetch(`/api/projects/${project._id}/reception`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({ action, warrantyMonths })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data?.error || 'Erreur')
      toast.success(action === 'request' ? 'Réception demandée : le client est notifié' : action === 'lift' ? 'Réserves levées, client notifié' : 'Demande annulée')
      await loadProject()
    } catch (e: any) { toast.error(e?.message || 'Erreur') } finally { setReceptionBusy(false) }
  }

  const toggleClientAccess = async () => {
    if (!project?._id) return
    setSharing(true)
    try {
      const next = !project.clientAccess
      const res = await fetch('/api/projects', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({ id: project._id, clientAccess: next })
      })
      if (!res.ok) throw new Error()
      setProject(prev => prev ? { ...prev, clientAccess: next } : prev)
      setEditing(prev => ({ ...prev, clientAccess: next }))
      toast.success(next ? 'Projet partagé avec le client' : 'Projet retiré du portail client')
    } catch { toast.error('Modification impossible') } finally { setSharing(false) }
  }

  const applyMilestones = (data: any) => {
    const ms = data?.project?.milestones || []
    setProject(prev => prev ? { ...prev, milestones: ms } : prev)
    setEditing(prev => ({ ...prev, milestones: ms }))
  }

  // Jalons persistés immédiatement (l'onglet n'a pas de bouton « Sauvegarder »)
  const handleAddMilestone = async () => {
    if (!newMilestone.name.trim() || !project?._id) return
    setMsSaving(true)
    try {
      const res = await fetch(`/api/projects/${project._id}/milestones`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({
          milestone: {
            id: `ms-${Date.now()}`,
            name: newMilestone.name.trim(),
            status: 'pending',
            ...(newMilestone.dueDate ? { dueDate: newMilestone.dueDate } : {}),
          },
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.success) throw new Error(data?.error || 'Ajout impossible')
      applyMilestones(data)
      setNewMilestone({ name: '', dueDate: '' })
      toast.success('Jalon ajouté', { description: 'Visible sur le portail client si le projet est partagé.' })
    } catch (e: any) {
      toast.error(e?.message || 'Ajout du jalon impossible')
    } finally { setMsSaving(false) }
  }

  const handleMilestoneStatus = async (mid: string, status: 'pending' | 'in_progress' | 'completed' | 'delayed') => {
    if (!project?._id) return
    setMsSaving(true)
    try {
      const res = await fetch(`/api/projects/${project._id}/milestones`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({ milestoneId: mid, updates: { status, ...(status === 'completed' ? { completedDate: new Date().toISOString() } : {}) } }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.success) throw new Error(data?.error || 'Mise à jour impossible')
      applyMilestones(data)
    } catch (e: any) {
      toast.error(e?.message || 'Mise à jour du jalon impossible')
    } finally { setMsSaving(false) }
  }

  const sharePlanning = async () => {
    if (!project?._id) return
    setMsSaving(true)
    try {
      const res = await fetch(`/api/projects/${project._id}/milestones`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({ action: 'share-planning' }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.success) throw new Error(data?.error || 'Envoi impossible')
      toast.success('Planning envoyé', {
        description: data.emailed
          ? `Mail envoyé à ${data.emailed} destinataire(s)${data.notified ? ' + notification portail' : ''}.`
          : 'Aucun email client trouvé — notification portail uniquement.',
      })
    } catch (e: any) {
      toast.error(e?.message || 'Envoi du planning impossible')
    } finally { setMsSaving(false) }
  }

  const handleRemoveMilestone = async (mid: string) => {
    if (!project?._id) return
    setMsSaving(true)
    try {
      const res = await fetch(`/api/projects/${project._id}/milestones?milestoneId=${encodeURIComponent(mid)}`, { method: 'DELETE', credentials: 'include' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.success) throw new Error(data?.error || 'Suppression impossible')
      applyMilestones(data)
    } catch (e: any) {
      toast.error(e?.message || 'Suppression du jalon impossible')
    } finally { setMsSaving(false) }
  }

  const handleAddNote = async () => {
    if (!newNote.trim() || !project?._id) return
    const note = { id: Date.now().toString(), author: 'Admin', role: 'ADMIN' as const, createdAt: new Date().toISOString(), message: newNote.trim(), clientVisible: false }
    const updatedNotes = [...(project.sharedNotes || []), note]
    try {
      const res = await fetch('/api/projects', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({ id: project._id, sharedNotes: updatedNotes })
      })
      if (!res.ok) throw new Error()
      const data = await res.json()
      setProject(prev => prev ? { ...prev, sharedNotes: data.project.sharedNotes || updatedNotes } : prev)
      setNewNote('')
      toast.success('Note ajoutée')
    } catch { toast.error('Erreur') }
  }

  const handleAddDoc = async () => {
    if (!newDoc.name.trim() || !newDoc.url.trim() || !project?._id) return
    const doc = { id: Date.now().toString(), name: newDoc.name.trim(), url: newDoc.url.trim(), type: newDoc.type || 'technical', uploadDate: new Date().toISOString(), clientVisible: newDoc.clientVisible }
    try {
      const res = await fetch(`/api/projects/${project._id}/documents`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({ document: doc })
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data?.error || 'Erreur')
      }
      setProject(prev => prev ? { ...prev, documents: [...(prev.documents || []), doc] } : prev)
      setNewDoc({ name: '', url: '', type: newDoc.type, clientVisible: newDoc.clientVisible })
      toast.success(doc.clientVisible ? 'Document ajouté et partagé avec le client' : 'Document ajouté (interne)')
    } catch (e: any) { toast.error(e?.message || 'Erreur') }
  }

  const handleUploadDocs = async (files: File[]) => {
    if (!project?._id) return
    setUploadingDocs(true)
    const added: NonNullable<Project['documents']> = []
    try {
      for (const file of files) {
        const uploaded = await uploadFile(file, { endpoint: '/api/admin/documents/upload', fields: { category: 'projet' } })
        const doc = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          name: file.name.replace(/\.[^.]+$/, '') || file.name,
          url: uploaded.url,
          type: file.type.startsWith('image/') && newDoc.type === 'technical' ? 'photo' : newDoc.type || 'technical',
          uploadDate: new Date().toISOString(),
          clientVisible: newDoc.clientVisible,
        }
        const res = await fetch(`/api/projects/${project._id}/documents`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
          body: JSON.stringify({ document: doc })
        })
        const data = await readJsonResponse(res)
        if (!res.ok) throw new Error(apiErrorMessage(res, data, `Ajout de ${file.name} impossible`))
        added.push(doc)
      }
      toast.success(added.length > 1 ? `${added.length} documents ajoutés` : 'Document ajouté', {
        description: newDoc.clientVisible ? 'Partagé avec le client sur son portail' : 'Interne (non visible du client)'
      })
    } catch (e: any) {
      toast.error(e?.message || 'Envoi impossible')
    } finally {
      if (added.length) setProject(prev => prev ? { ...prev, documents: [...(prev.documents || []), ...added] } : prev)
      setUploadingDocs(false)
    }
  }

  const toggleDocVisibility = async (docId: string, clientVisible: boolean) => {
    try {
      const res = await fetch(`/api/projects/${project!._id}/documents`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({ documentId: docId, clientVisible })
      })
      if (!res.ok) throw new Error()
      setProject(prev => prev ? { ...prev, documents: (prev.documents || []).map(d => d.id === docId ? { ...d, clientVisible } : d) } : prev)
      toast.success(clientVisible ? 'Document visible par le client' : 'Document masqué au client')
    } catch { toast.error('Modification impossible') }
  }

  const toggleImagesVisibility = async (imageIds: string[], clientVisible: boolean) => {
    if (!imageIds.length) return
    try {
      const res = await fetch(`/api/projects/${project!._id}/images`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({ imageIds, clientVisible })
      })
      if (!res.ok) throw new Error()
      setImages(prev => prev.map(i => imageIds.includes(i._id) ? { ...i, clientVisible } : i))
      toast.success(clientVisible
        ? `${imageIds.length > 1 ? `${imageIds.length} photos visibles` : 'Photo visible'} par le client`
        : `${imageIds.length > 1 ? `${imageIds.length} photos masquées` : 'Photo masquée'} au client`)
    } catch { toast.error('Modification impossible') }
  }

  const handleDeleteDoc = async (docId: string) => {
    if (!confirm('Supprimer ce document ?')) return
    try {
      const res = await fetch(`/api/projects/${project!._id}/documents?documentId=${docId}`, { method: 'DELETE', credentials: 'include' })
      if (!res.ok) throw new Error()
      setProject(prev => prev ? { ...prev, documents: (prev.documents || []).filter(d => d.id !== docId) } : prev)
      toast.success('Document supprimé')
    } catch { toast.error('Erreur') }
  }

  const cashflow = useMemo(() => {
    const totalExpenses = expenses.filter(e => e.paymentStatus !== 'cancelled').reduce((s, e) => s + (e.netPayable || e.amountTTC || 0), 0)
    const totalPaid = expenses.filter(e => e.paymentStatus === 'paid').reduce((s, e) => s + (e.paidAmount || 0), 0)
    const projectValue = project?.value || 0
    const margin = projectValue - totalExpenses
    return { totalExpenses, totalPaid, projectValue, margin, count: expenses.length }
  }, [expenses, project])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    )
  }

  if (!project) {
    return (
      <div className="p-6 text-center">
        <AlertCircle className="w-12 h-12 text-stone-300 mx-auto mb-3" />
        <p className="text-stone-500">Projet introuvable</p>
        <Link href="/admin/projects" className="text-blue-600 hover:underline mt-2 inline-block">Retour aux projets</Link>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-stone-50">
      {/* Header */}
      <div className="bg-white border-b border-stone-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4">
          <div className="flex items-center gap-3 mb-3">
            <button onClick={() => router.push('/admin/projects')} className="p-2 hover:bg-stone-100 rounded-lg text-stone-500">
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-bold text-stone-900 truncate">{project.name}</h1>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${STATUS_COLORS[project.status] || 'bg-stone-100 text-stone-600'}`}>
                  {STATUS_LABELS[project.status] || project.status}
                </span>
                {project.serviceType && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-stone-100 text-stone-600">
                    {ITV_DOMAINS[project.serviceType as ItvDomain]?.label || project.serviceType}
                  </span>
                )}
              </div>
              <p className="text-sm text-stone-500 mt-0.5 flex items-center gap-3 flex-wrap">
                <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{project.address}</span>
                <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" />{fd(project.startDate)} {project.endDate ? `→ ${fd(project.endDate)}` : ''}</span>
              </p>
            </div>
            <div className="flex items-center gap-2">
              {activeTab === 'edit' && (
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Sauvegarde...' : 'Sauvegarder'}
                </button>
              )}
            </div>
          </div>

          {/* Partage portail client */}
          {(() => {
            const visible = !!project.clientAccess || !['lead', 'pending', 'quoted', 'negotiation', 'cancelled'].includes(String(project.status))
            const linked = !!(project as any).clientCompanyId
            return (
              <div className={`mb-3 flex flex-wrap items-center gap-3 rounded-xl border px-3 py-2 text-sm ${visible ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-stone-200 bg-stone-50 text-stone-600'}`}>
                <span className="flex-1 min-w-0">
                  {!linked
                    ? 'Aucune entreprise cliente liée : le projet n’apparaît sur aucun portail.'
                    : visible
                      ? `Visible sur le portail du client${project.clientAccess ? ' (partagé)' : ' (travaux démarrés)'} : étapes, jalons, photos et documents partagés.`
                      : 'Non visible sur le portail du client (phase commerciale).'}
                </span>
                {linked && (
                  <button onClick={toggleClientAccess} disabled={sharing}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-60 ${project.clientAccess ? 'border border-stone-300 bg-white text-stone-700 hover:bg-stone-50' : 'bg-emerald-600 text-white hover:bg-emerald-700'}`}>
                    {sharing ? '…' : project.clientAccess ? 'Ne plus partager' : 'Partager avec le client'}
                  </button>
                )}
              </div>
            )
          })()}

          {/* Tabs */}
          <div className="mb-3">
            <ProjectPipeline
              projectId={project._id}
              refreshKey={workflowKey}
              onChanged={() => loadProject()}
              onNavigate={tab => setActiveTab(tab === 'overview' ? 'overview' : tab)}
            />
          </div>
          <div className="flex items-center gap-1 overflow-x-auto pb-1 -mb-px">
            {TABS.map(tab => {
              const Icon = tab.icon
              const active = activeTab === tab.key
              return (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-t-lg border-b-2 transition-colors whitespace-nowrap ${
                    active
                      ? 'border-blue-600 text-blue-700 bg-blue-50/50'
                      : 'border-transparent text-stone-500 hover:text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        {/* OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* Réception des travaux (PV signé par le client sur son portail) */}
            {(() => {
              const r = project.reception
              const linked = !!(project as any).clientCompanyId
              if (!r?.requestedAt && !linked) return null
              return (
                <div className="bg-white border border-stone-200 rounded-2xl p-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <ClipboardCheck className="w-5 h-5 text-emerald-600" />
                    <h3 className="font-semibold text-stone-900 flex-1">Réception des travaux</h3>
                    {!r?.requestedAt && (
                      <>
                        <label className="flex items-center gap-1.5 text-xs text-stone-600">Garantie
                          <NumInput integer min={0} max={120} value={warrantyMonths} emptyValue={0} onChange={v => setWarrantyMonths(v ?? 0)} className="w-16 rounded-lg border border-stone-200 px-2 py-1 text-sm" /> mois
                        </label>
                        <button onClick={() => receptionAction('request')} disabled={receptionBusy} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">Demander la réception au client</button>
                      </>
                    )}
                    {r?.requestedAt && !r.signedAt && (
                      <button onClick={() => receptionAction('cancel')} disabled={receptionBusy} className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-60">Annuler la demande</button>
                    )}
                    {r?.decision === 'reserves' && !r.reservesLiftedAt && (
                      <button onClick={() => receptionAction('lift')} disabled={receptionBusy} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">Réserves levées</button>
                    )}
                    {r?.signedAt && (
                      <>
                        <a href={`/api/projects/${project._id}/reception/pdf?inline=1`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"><Eye className="w-3.5 h-3.5" />Voir le PV</a>
                        <a href={`/api/projects/${project._id}/reception/pdf`} className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"><Download className="w-3.5 h-3.5" />PDF</a>
                      </>
                    )}
                  </div>
                  <p className="mt-2 text-sm text-stone-600">
                    {!r?.requestedAt ? 'Quand l’installation est terminée, le client signe le PV depuis son portail (mobile). La garantie démarre à la signature.'
                      : !r.signedAt ? `Demandée le ${fd(r.requestedAt)} : en attente de signature du client (garantie ${r.warrantyMonths || 12} mois).`
                      : `PV signé le ${fd(r.signedAt)} par ${r.signatureName}${r.signatureTitle ? ` (${r.signatureTitle})` : ''}, ${r.decision === 'accepted' ? 'sans réserve' : 'avec réserves'}${r.reservesLiftedAt ? `, réserves levées le ${fd(r.reservesLiftedAt)}` : ''}. Garantie jusqu’au ${fd(r.warrantyEnd)}.`}
                  </p>
                  {r?.decision === 'reserves' && r.reserves && <p className="mt-2 whitespace-pre-line rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{r.reserves}</p>}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {r?.signature && <img src={r.signature} alt="Signature du client" className="mt-2 h-16 w-auto rounded-lg border border-stone-100 bg-stone-50" />}
                </div>
              )
            })()}

            {/* KPIs */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <KpiCard label="Progression" value={`${project.progress || 0}%`} color="blue" icon={CheckCircle2} />
              <KpiCard label="Budget" value={fmt(project.value)} color="emerald" icon={DollarSign} />
              <KpiCard label="Dépenses" value={fmt(cashflow.totalExpenses)} color="orange" icon={TrendingDown} />
              <KpiCard label="Marge" value={fmt(cashflow.margin)} color={cashflow.margin >= 0 ? 'green' : 'red'} icon={Wallet} />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Infos */}
              <div className="lg:col-span-2 space-y-6">
                <SectionCard title="Informations du projet" icon={FolderKanban}>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                    <InfoRow label="Description" value={project.description || '—'} full />
                    <InfoRow label="Phase" value={project.currentPhase || '—'} />
                    <InfoRow label="Type de service" value={project.serviceType || '—'} />
                    <InfoRow label="Progression" value={`${project.progress || 0}%`} />
                    <InfoRow label="Accès client" value={project.clientAccess ? 'Activé' : 'Désactivé'} />
                    <InfoRow label="Date de création" value={fd(project.createdAt)} />
                    <InfoRow label="Dernière mise à jour" value={fd(project.updatedAt)} />
                  </div>
                </SectionCard>

                <SectionCard title="Client" icon={Building2}>
                  {project.clientSnapshot ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                      <InfoRow label="Entreprise" value={project.clientSnapshot.company} />
                      <InfoRow label="Contact" value={project.clientSnapshot.contact} />
                      <InfoRow label="Téléphone" value={project.clientSnapshot.phone} />
                      <InfoRow label="Email" value={project.clientSnapshot.email} />
                    </div>
                  ) : <p className="text-stone-500 text-sm">Aucune information client</p>}
                </SectionCard>

                {project.quote && (
                  <SectionCard title="Devis associé" icon={FileText}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-stone-600">Total TTC</span>
                      <span className="font-bold text-stone-900">{fmt(project.quote.totalTTC)}</span>
                    </div>
                    <div className="flex items-center justify-between text-sm mt-2">
                      <span className="text-stone-600">Statut</span>
                      <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-700">{project.quote.status}</span>
                    </div>
                  </SectionCard>
                )}

                {/* Milestones mini */}
                <SectionCard title="Jalons" icon={Flag} action={{ label: 'Voir tout', onClick: () => setActiveTab('milestones') }}>
                  {(project.milestones || []).length === 0 ? (
                    <p className="text-sm text-stone-500">Aucun jalon défini</p>
                  ) : (
                    <div className="space-y-2">
                      {(project.milestones || []).slice(0, 5).map(m => (
                        <button
                          key={m.id}
                          onClick={() => setSelectedMilestone(m)}
                          className="w-full flex items-center justify-between text-sm p-2 rounded-lg bg-stone-50 hover:bg-blue-50 transition-colors text-left"
                        >
                          <span className="font-medium text-stone-900">{m.name}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${MSTATUS_COLORS[m.status]}`}>{MSTATUS_LABELS[m.status]}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </SectionCard>
              </div>

              {/* Sidebar */}
              <div className="space-y-6">
                <ProjectTeamCard projectId={project._id} team={team} onChanged={t => { setTeam(t); setTasksKey(k => k + 1) }} />

                <SectionCard title="Métriques" icon={BarChart3}>
                  <div className="space-y-3 text-sm">
                    <MetricRow label="Tâches" value={`${project.metrics?.tasksCompleted || 0} / ${project.metrics?.tasksTotal || 0}`} />
                    <MetricRow label="Budget utilisé" value={`${project.metrics?.budgetUsed || 0} / ${project.metrics?.budgetPlanned || 0} FCFA`} />
                    <MetricRow label="Satisfaction" value={`${project.metrics?.satisfactionScore || 0}/10`} />
                  </div>
                </SectionCard>

                <SectionCard title="Workflow" icon={Zap} action={{ label: 'Gérer', onClick: () => setActiveTab('workflow') }}>
                  <WorkflowMiniPanel projectId={project._id} />
                </SectionCard>
              </div>
            </div>
          </div>
        )}

        {/* TÂCHES (Kanban) */}
        {activeTab === 'tasks' && (
          <ProjectTaskBoard
            projectId={project._id}
            milestones={(project.milestones || []).map(m => ({ id: m.id, name: m.name }))}
            team={team}
            onTasks={setTasks}
            refreshKey={tasksKey}
            onProgress={p => {
              if (p === null) return
              // L'onglet Édition renvoie la progression : la garder alignée sur les tâches
              setProject(prev => prev ? { ...prev, progress: p } : prev)
              setEditing(prev => ({ ...prev, progress: p }))
              void syncMilestones()
            }}
          />
        )}

        {/* JOURNAL DE CHANTIER */}
        {activeTab === 'journal' && (
          <div className="mx-auto max-w-3xl">
            <ProjectJournal
              projectId={project._id}
              mode="admin"
              tasks={tasks}
              team={team}
              canManage
              onMutated={m => {
                if (m.tasks) setTasks(m.tasks)
                setTasksKey(k => k + 1)
                void syncMilestones()
              }}
            />
          </div>
        )}

        {/* RÉCEPTION (PV) — chargé à l'activation de l'onglet */}
        {activeTab === 'reception' && (
          <ProjectReceptionTab projectId={project._id} projectStatus={normalizeProjectStatus(project.status)} />
        )}

        {/* INTERVENTIONS — chargé à l'activation de l'onglet */}
        {activeTab === 'interventions' && (
          <ProjectInterventionsTab projectId={project._id} />
        )}

        {/* RAPPORTS DE MAINTENANCE — chargé à l'activation de l'onglet */}
        {activeTab === 'reports' && (
          <ProjectReportsTab projectId={project._id} />
        )}

        {/* DEVIS & FACTURES */}
        {activeTab === 'finance' && (
          <ProjectFinancePanel projectId={project._id} onChanged={() => { setWorkflowKey(k => k + 1); loadProject() }} />
        )}

        {/* EDIT */}
        {activeTab === 'edit' && (
          <div className="bg-white border border-stone-200 rounded-2xl p-6 space-y-5">
            {clientEdit && (
              <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm font-semibold text-stone-900">Client du projet</p>
                  <div className="inline-flex rounded-lg border border-stone-200 bg-white p-0.5 text-xs">
                    {(['account', 'external'] as const).map(m => (
                      <button key={m} type="button" onClick={() => setClientEdit({ ...clientEdit, mode: m, dirty: true })}
                        className={`rounded-md px-3 py-1.5 font-medium ${clientEdit.mode === m ? 'bg-emerald-600 text-white' : 'text-stone-600 hover:bg-stone-50'}`}>
                        {m === 'account' ? 'Compte client / entreprise' : 'Particulier (hors annuaire)'}
                      </button>
                    ))}
                  </div>
                </div>
                {clientEdit.mode === 'account' ? (
                  <div className="mt-3">
                    {clientOptions === null ? <Loader2 className="h-4 w-4 animate-spin text-stone-400" /> : (
                      <select value={clientEdit.id} onChange={e => setClientEdit({ ...clientEdit, id: e.target.value, dirty: true })} className="input">
                        <option value="">Choisir un client…</option>
                        {clientEdit.id && !clientOptions.some(c => c.id === clientEdit.id) && <option value={clientEdit.id}>Compte actuel</option>}
                        {clientOptions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    )}
                    <p className="mt-1 text-xs text-stone-500">Le projet sera visible dans le portail de ce client selon les règles de partage.</p>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-stone-500">Pas de compte portail : le client est suivi par téléphone/email (coordonnées ci-dessous).</p>
                )}
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {([['company', 'Nom / entreprise'], ['contact', 'Contact'], ['phone', 'Téléphone'], ['email', 'Email']] as const).map(([k, label]) => (
                    <input key={k} placeholder={label} value={clientEdit.snapshot[k]}
                      onChange={e => setClientEdit({ ...clientEdit, snapshot: { ...clientEdit.snapshot, [k]: e.target.value }, dirty: true })}
                      className="input" />
                  ))}
                </div>
                {clientEdit.dirty && <p className="mt-2 text-xs font-medium text-amber-700">Client modifié : cliquez sur « Sauvegarder » pour appliquer.</p>}
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <Field label="Nom">
                <input value={editing.name || ''} onChange={e => setEditing({ ...editing, name: e.target.value })} className="input" />
              </Field>
              <Field label="Adresse">
                <input value={editing.address || ''} onChange={e => setEditing({ ...editing, address: e.target.value })} className="input" />
              </Field>
              <Field label="Domaine (portail client)">
                <select value={editing.serviceType || ''} onChange={e => setEditing({ ...editing, serviceType: e.target.value })} className="input">
                  <option value="">À choisir</option>
                  {editing.serviceType && !(editing.serviceType in ITV_DOMAINS) && <option value={editing.serviceType}>{editing.serviceType} (libre)</option>}
                  {(Object.keys(ITV_DOMAINS) as ItvDomain[]).map(d => <option key={d} value={d}>{ITV_DOMAINS[d].label}</option>)}
                </select>
              </Field>
              <Field label="Phase actuelle">
                <input value={editing.currentPhase || ''} onChange={e => setEditing({ ...editing, currentPhase: e.target.value })} className="input" />
              </Field>
              <Field label="Date de début">
                <input type="date" value={String((editing as any).startDate || '').slice(0, 10)} onChange={e => setEditing({ ...editing, startDate: e.target.value } as any)} className="input" />
              </Field>
              <Field label="Date de fin prévisionnelle">
                <input type="date" value={editing.endDate?.slice(0, 10) || ''} min={String((editing as any).startDate || '').slice(0, 10) || undefined} onChange={e => setEditing({ ...editing, endDate: e.target.value || undefined })} className="input" />
              </Field>
              <Field label="Montant (FCFA)">
                <NumInput integer value={editing.value || 0} emptyValue={0} onChange={v => setEditing({ ...editing, value: v ?? 0 })} className="input" />
                <span className="text-xs text-stone-500">Remplacé automatiquement par le total des devis acceptés dès qu’il y en a.</span>
              </Field>
              <Field label="Progression (%)">
                <input type="range" min={0} max={100} value={editing.progress || 0} onChange={e => setEditing({ ...editing, progress: Number(e.target.value) })} className="w-full" />
                <span className="text-sm text-stone-600">{editing.progress || 0}%</span>
              </Field>
              <Field label="Phase du workflow">
                <select value={normalizeProjectStatus(editing.status)} onChange={e => setEditing({ ...editing, status: e.target.value })} className="input">
                  {[normalizeProjectStatus(project.status), ...allowedTransitions(normalizeProjectStatus(project.status))].map(s => (
                    <option key={s} value={s}>{STATUS_LABELS[s]}</option>
                  ))}
                </select>
                <span className="text-xs text-stone-500">Seuls les passages prévus par le workflow sont proposés ; les garde-fous (devis accepté…) s’appliquent via le pipeline.</span>
              </Field>
            </div>
            <Field label="Description">
              <textarea value={editing.description || ''} onChange={e => setEditing({ ...editing, description: e.target.value })} className="input min-h-[100px]" />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={!!editing.clientAccess} onChange={e => setEditing({ ...editing, clientAccess: e.target.checked })} className="rounded" />
              Visible par le client sur son portail (même avant le démarrage des travaux)
            </label>
          </div>
        )}

        {/* MILESTONES */}
        {activeTab === 'milestones' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-stone-200 rounded-2xl px-4 py-3">
              <p className="text-xs text-stone-500 flex-1 min-w-[200px]">Chaque jalon est enregistré automatiquement. Le client le voit sur son portail dès que le projet est partagé.</p>
              <button onClick={sharePlanning} disabled={msSaving || !(editing.milestones || []).length}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                {msSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
                Envoyer le planning au client
              </button>
            </div>
            <div className="bg-white border border-stone-200 rounded-2xl p-4">
              <div className="flex items-end gap-3">
                <div className="flex-1">
                  <label className="block text-sm font-medium text-stone-700 mb-1">Nouveau jalon</label>
                  <input value={newMilestone.name} onChange={e => setNewMilestone({ ...newMilestone, name: e.target.value })} placeholder="Nom du jalon" className="input" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">Échéance</label>
                  <input type="date" value={newMilestone.dueDate} onChange={e => setNewMilestone({ ...newMilestone, dueDate: e.target.value })} className="input" />
                </div>
                <button onClick={handleAddMilestone} disabled={msSaving || !newMilestone.name.trim()} className="px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 disabled:opacity-50">
                  {msSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                </button>
              </div>
            </div>
            {/* Kanban des jalons — glisser-déposer entre colonnes (statut enregistré aussitôt) */}
            {(() => {
              const cols: Array<{ key: 'pending' | 'in_progress' | 'delayed' | 'completed'; dot: string; tint: string }> = [
                { key: 'pending', dot: 'bg-stone-400', tint: 'bg-stone-50' },
                { key: 'in_progress', dot: 'bg-blue-500', tint: 'bg-blue-50/60' },
                { key: 'delayed', dot: 'bg-orange-500', tint: 'bg-orange-50/60' },
                { key: 'completed', dot: 'bg-emerald-500', tint: 'bg-emerald-50/60' },
              ]
              const ms = editing.milestones || []
              const today = new Date(); today.setHours(0, 0, 0, 0)
              return (
                <div className="flex gap-3 overflow-x-auto pb-2">
                  {cols.map(col => {
                    const cards = ms.filter(m => m.status === col.key)
                    return (
                      <div key={col.key}
                        onDragOver={e => { e.preventDefault(); if (dragOverCol !== col.key) setDragOverCol(col.key) }}
                        onDragLeave={() => setDragOverCol(o => o === col.key ? null : o)}
                        onDrop={e => { e.preventDefault(); if (dragMilestoneId) handleMilestoneStatus(dragMilestoneId, col.key); setDragMilestoneId(null); setDragOverCol(null) }}
                        className={`flex-1 min-w-[240px] rounded-2xl border p-3 transition-colors ${dragOverCol === col.key ? 'border-blue-400 bg-blue-50/70' : `border-stone-200 ${col.tint}`}`}>
                        <div className="mb-3 flex items-center gap-2 px-1">
                          <span className={`h-2.5 w-2.5 rounded-full ${col.dot}`} />
                          <span className="text-xs font-semibold uppercase tracking-wider text-stone-600">{MSTATUS_LABELS[col.key]}</span>
                          <span className="ml-auto rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-stone-500 ring-1 ring-stone-200">{cards.length}</span>
                        </div>
                        <div className="space-y-2">
                          {cards.map(m => {
                            const late = m.status !== 'completed' && m.dueDate && new Date(m.dueDate) < today
                            return (
                              <div key={m.id} draggable
                                onDragStart={e => { setDragMilestoneId(m.id); e.dataTransfer.effectAllowed = 'move' }}
                                onDragEnd={() => { setDragMilestoneId(null); setDragOverCol(null) }}
                                onClick={() => setSelectedMilestone(m)}
                                className={`group cursor-grab rounded-xl border bg-white p-3 shadow-sm transition hover:shadow-md active:cursor-grabbing ${late ? 'border-red-200' : 'border-stone-200'} ${dragMilestoneId === m.id ? 'opacity-40' : ''}`}>
                                <div className="flex items-start justify-between gap-2">
                                  <p className={`min-w-0 flex-1 text-sm font-semibold ${m.status === 'completed' ? 'text-stone-400 line-through' : 'text-stone-900'}`}>{m.name}</p>
                                  <button onClick={e => { e.stopPropagation(); handleRemoveMilestone(m.id) }} disabled={msSaving}
                                    aria-label="Supprimer le jalon"
                                    className="flex-shrink-0 rounded p-1 text-stone-300 opacity-0 transition hover:bg-red-50 hover:text-red-500 group-hover:opacity-100 disabled:opacity-50">
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                                <div className="mt-2 flex flex-wrap items-center gap-1.5" onClick={e => e.stopPropagation()}>
                                  {m.dueDate && (
                                    <span className={`inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[11px] font-medium ${late ? 'bg-red-50 text-red-700' : m.status === 'completed' ? 'bg-emerald-50 text-emerald-700' : 'bg-stone-100 text-stone-500'}`}>
                                      <Calendar className="h-3 w-3" />{fd(m.dueDate)}{late ? ' · en retard' : ''}
                                    </span>
                                  )}
                                  <select value={m.status} disabled={msSaving}
                                    onChange={e => handleMilestoneStatus(m.id, e.target.value as any)}
                                    aria-label="Changer le statut"
                                    className="ml-auto cursor-pointer rounded-lg border border-stone-200 bg-white px-1.5 py-0.5 text-[11px] text-stone-500 disabled:opacity-50">
                                    {Object.keys(MSTATUS_LABELS).map(s => <option key={s} value={s}>{MSTATUS_LABELS[s]}</option>)}
                                  </select>
                                </div>
                              </div>
                            )
                          })}
                          {cards.length === 0 && (
                            <p className={`rounded-xl border border-dashed py-6 text-center text-xs ${dragOverCol === col.key ? 'border-blue-400 text-blue-500' : 'border-stone-200 text-stone-400'}`}>
                              {dragMilestoneId ? 'Déposer ici' : 'Aucun jalon'}
                            </p>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )
            })()}
          </div>
        )}

        {/* NOTES */}
        {activeTab === 'notes' && (
          <div className="space-y-4">
            <div className="bg-white border border-stone-200 rounded-2xl p-4">
              <label className="block text-sm font-medium text-stone-700 mb-2">Nouvelle note</label>
              <div className="flex gap-2">
                <textarea value={newNote} onChange={e => setNewNote(e.target.value)} placeholder="Ajouter une note..." className="input flex-1 min-h-[60px]" />
                <button onClick={handleAddNote} className="px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 self-end"><Plus className="w-4 h-4" /></button>
              </div>
            </div>
            <div className="space-y-3">
              {(project.sharedNotes || []).slice().reverse().map(note => (
                <div key={note.id} className="bg-white border border-stone-200 rounded-xl p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <div className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold ${note.role === 'CLIENT' ? 'bg-emerald-100 text-emerald-800' : 'bg-violet-100 text-violet-700'}`}>{note.role === 'CLIENT' ? 'C' : 'A'}</div>
                    <div><p className="text-xs font-medium text-stone-900">{note.author}</p><p className="text-[10px] text-stone-400">{note.role} · {fd(note.createdAt)}</p></div>
                  </div>
                  <p className="text-sm text-stone-700 whitespace-pre-line">{note.message}</p>
                </div>
              ))}
              {(project.sharedNotes || []).length === 0 && (
                <div className="text-center py-10 text-stone-500"><MessageSquare className="w-10 h-10 mx-auto mb-2 opacity-30" /><p className="text-sm">Aucune note</p></div>
              )}
            </div>
          </div>
        )}

        {/* EXPENSES */}
        {activeTab === 'expenses' && (
          <div className="space-y-4">
            <ProjectBudgetPanel projectId={project._id} onExpensesChanged={reloadExpenses} />
            <div className="bg-white border border-stone-200 rounded-2xl p-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <KpiCardMini label="Total dépenses" value={fmt(cashflow.totalExpenses)} color="orange" />
                <KpiCardMini label="Payé" value={fmt(cashflow.totalPaid)} color="emerald" />
                <KpiCardMini label="Reste" value={fmt(cashflow.totalExpenses - cashflow.totalPaid)} color="red" />
                <KpiCardMini label="Nombre" value={`${cashflow.count}`} color="blue" />
              </div>
            </div>
            <div className={`border rounded-2xl p-4 ${editingExpense ? 'bg-amber-50/50 border-amber-300' : 'bg-white border-stone-200'}`}>
              {editingExpense && (
                <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-amber-800">Modification de {editingExpense.numero}</span>
                  <button type="button" onClick={cancelEditExpense} className="text-stone-500 hover:text-stone-800">Annuler</button>
                </div>
              )}
              <div className="grid grid-cols-2 md:grid-cols-7 gap-2 items-end">
                <div className="col-span-2 md:col-span-2">
                  <label className="block text-xs font-medium text-stone-500 mb-1">Libellé</label>
                  <input value={newExpense.label} onChange={e => setNewExpense(v => ({ ...v, label: e.target.value }))} placeholder="Câble CAT6, main d'œuvre…" className="w-full border rounded-lg px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-500 mb-1">Montant (FCFA)</label>
                  <NumInput integer min={0} value={newExpense.amountTTC === '' ? undefined : Number(newExpense.amountTTC)} onChange={v => setNewExpense(prev => ({ ...prev, amountTTC: v == null ? '' : String(v) }))} placeholder="0" className="w-full border rounded-lg px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-500 mb-1">Catégorie</label>
                  <select value={newExpense.category} onChange={e => setNewExpense(v => ({ ...v, category: e.target.value }))} className="w-full border rounded-lg px-3 py-2 text-sm">
                    <option value="achat_materiel">Achat matériel</option>
                    <option value="transport">Transport / déplacement</option>
                    <option value="sous_traitance">Sous-traitance</option>
                    <option value="salaire">Main-d’œuvre</option>
                    <option value="logistique">Logistique</option>
                    <option value="services">Services</option>
                    <option value="autre">Autre</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-500 mb-1">Statut</label>
                  <select value={newExpense.paymentStatus} onChange={e => setNewExpense(v => ({ ...v, paymentStatus: e.target.value }))} className="w-full border rounded-lg px-3 py-2 text-sm">
                    <option value="unpaid">À payer</option>
                    <option value="paid">Payée</option>
                    <option value="partial">Partiel</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-500 mb-1">Date</label>
                  <input type="date" value={newExpense.expenseDate} onChange={e => setNewExpense(v => ({ ...v, expenseDate: e.target.value }))} className="w-full border rounded-lg px-3 py-2 text-sm" />
                </div>
                <button onClick={handleAddExpense} disabled={savingExpense || !newExpense.label.trim() || !Number(newExpense.amountTTC)}
                  className="col-span-2 md:col-span-1 inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                  {savingExpense ? <Loader2 className="w-4 h-4 animate-spin" /> : editingExpense ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />} {editingExpense ? 'Enregistrer' : 'Ajouter'}
                </button>
              </div>
            </div>
            {loadingAssoc ? (
              <div className="text-center py-10"><Loader2 className="w-6 h-6 animate-spin mx-auto text-stone-400" /></div>
            ) : expenses.length === 0 ? (
              <div className="text-center py-10 bg-white border border-stone-200 rounded-xl text-stone-500"><TrendingDown className="w-10 h-10 mx-auto mb-2 opacity-30" /><p className="text-sm">Aucune dépense liée</p></div>
            ) : (
              <div className="bg-white border border-stone-200 rounded-2xl overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-stone-50 border-b border-stone-200"><tr><th className="text-left px-4 py-3 font-semibold text-stone-700">N°</th><th className="text-left px-4 py-3 font-semibold text-stone-700">Libellé</th><th className="text-left px-4 py-3 font-semibold text-stone-700">Date</th><th className="text-right px-4 py-3 font-semibold text-stone-700">Montant</th><th className="text-center px-4 py-3 font-semibold text-stone-700">Statut</th><th className="px-2 py-3"><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody className="divide-y divide-stone-100">
                    {expenses.map(e => (
                      <tr key={e._id} className="hover:bg-stone-50">
                        <td className="px-4 py-3 font-mono text-xs text-stone-500">{e.numero}</td>
                        <td className="px-4 py-3 font-medium text-stone-900">{e.label}</td>
                        <td className="px-4 py-3 text-stone-600">{fd(e.expenseDate)}</td>
                        <td className="px-4 py-3 text-right font-bold text-stone-900">{fmt(e.amountTTC)}</td>
                        <td className="px-4 py-3 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${e.paymentStatus === 'paid' ? 'bg-emerald-100 text-emerald-700' : e.paymentStatus === 'partial' ? 'bg-yellow-100 text-yellow-700' : 'bg-orange-100 text-orange-700'}`}>
                            {e.paymentStatus === 'paid' ? 'Payée' : e.paymentStatus === 'partial' ? 'Partiel' : 'À payer'}
                          </span>
                        </td>
                        <td className="px-2 py-3 text-right whitespace-nowrap">
                          <button type="button" onClick={() => startEditExpense(e)} aria-label={`Modifier ${e.label}`} className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"><Edit3 className="h-4 w-4" /></button>
                          <button type="button" onClick={() => handleDeleteExpense(e)} aria-label={`Supprimer ${e.label}`} className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600"><X className="h-4 w-4" /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* DOCUMENTS */}
        {activeTab === 'documents' && (
          <div className="space-y-4">
            <div className="bg-white border border-stone-200 rounded-2xl p-4 space-y-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="sm:w-56"><label className="block text-sm font-medium text-stone-700 mb-1">Type</label>
                  <select value={newDoc.type} onChange={e => setNewDoc({ ...newDoc, type: e.target.value })} className="input">
                    <option value="technical">Technique</option><option value="photo">Photo</option><option value="manual">Manuel</option>
                    <option value="contract">Contrat</option><option value="quote">Devis / BC</option><option value="invoice">Facture</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 text-sm text-stone-600 sm:pb-2">
                  <input type="checkbox" checked={newDoc.clientVisible} onChange={e => setNewDoc({ ...newDoc, clientVisible: e.target.checked })} className="rounded" />
                  Visible par le client sur son portail (il est notifié)
                </label>
              </div>
              <FileDropZone
                multiple
                accept={DOCUMENT_ACCEPT}
                maxSizeMb={20}
                busy={uploadingDocs}
                onFiles={handleUploadDocs}
                onError={msg => toast.error(msg)}
                label="Glissez vos documents ici ou cliquez pour parcourir"
                hint="PDF, Word, Excel, images — 20 Mo max par fichier"
              />
              <details className="text-sm">
                <summary className="cursor-pointer text-stone-500 hover:text-stone-800">Ajouter plutôt un lien (document hébergé ailleurs)</summary>
                <div className="mt-3 flex flex-col sm:flex-row sm:items-end gap-3">
                  <div className="flex-1"><label className="block text-sm font-medium text-stone-700 mb-1">Nom</label><input value={newDoc.name} onChange={e => setNewDoc({ ...newDoc, name: e.target.value })} className="input" placeholder="Nom du document" /></div>
                  <div className="flex-1"><label className="block text-sm font-medium text-stone-700 mb-1">Lien</label><input value={newDoc.url} onChange={e => setNewDoc({ ...newDoc, url: e.target.value })} className="input" placeholder="https://..." /></div>
                  <button onClick={handleAddDoc} aria-label="Ajouter le lien" className="px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 sm:self-end"><Plus className="w-4 h-4 mx-auto" /></button>
                </div>
              </details>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {(project.documents || []).map(d => {
                const ext = (d.url || '').split('?')[0].toLowerCase()
                const isPdf = ext.endsWith('.pdf')
                const isImg = /\.(png|jpe?g|webp|gif)$/.test(ext)
                const previewable = isPdf || isImg
                const typeStyle: Record<string, string> = {
                  quote: 'bg-blue-50 text-blue-600', invoice: 'bg-amber-50 text-amber-600',
                  contract: 'bg-emerald-50 text-emerald-600', photo: 'bg-violet-50 text-violet-600',
                  technical: 'bg-cyan-50 text-cyan-600', manual: 'bg-stone-100 text-stone-600',
                }
                const typeLabel: Record<string, string> = {
                  quote: 'Devis / BC', invoice: 'Facture', contract: 'Contrat',
                  photo: 'Photo', technical: 'Technique', manual: 'Manuel',
                }
                const cls = typeStyle[d.type] || 'bg-stone-100 text-stone-600'
                return (
                  <div key={d.id} className="bg-white border border-stone-200 rounded-xl p-4 flex items-start gap-3 group">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${cls}`}><FileText className="w-5 h-5" /></div>
                    <div className="flex-1 min-w-0">
                      <button onClick={() => previewable ? setPreviewDoc(d) : window.open(d.url, '_blank')} className="text-sm font-medium text-stone-900 hover:text-blue-600 truncate block text-left w-full">{d.name}</button>
                      <p className="text-[10px] text-stone-400">{typeLabel[d.type] || d.type} · {fd(d.uploadDate)}</p>
                      <div className="flex items-center gap-2 mt-1.5">
                        {previewable && (
                          <button onClick={() => setPreviewDoc(d)} className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-800"><Eye className="w-3.5 h-3.5" />Aperçu</button>
                        )}
                        <a href={d.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 hover:text-stone-800"><ExternalLink className="w-3.5 h-3.5" />Ouvrir</a>
                        <a href={d.url} download className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 hover:text-stone-800"><Download className="w-3.5 h-3.5" /></a>
                        <button onClick={() => toggleDocVisibility(d.id, !d.clientVisible)} title="Basculer la visibilité sur le portail client"
                          className={`ml-auto rounded-full px-2 py-0.5 text-[10px] font-semibold ${d.clientVisible ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' : 'bg-stone-100 text-stone-500'}`}>
                          {d.clientVisible ? 'Visible client' : 'Interne'}
                        </button>
                      </div>
                    </div>
                    <button onClick={() => handleDeleteDoc(d.id)} aria-label={`Supprimer ${d.name}`} className="p-1 text-red-500 hover:bg-red-50 rounded sm:opacity-0 sm:group-hover:opacity-100 transition"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                )
              })}
              {(project.documents || []).length === 0 && (
                <div className="text-center py-10 text-stone-500 col-span-full bg-white border border-stone-200 rounded-xl"><FileText className="w-10 h-10 mx-auto mb-2 opacity-30" /><p className="text-sm">Aucun document</p></div>
              )}
            </div>

            {/* Preview modal */}
            {previewDoc && (
              <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-6" onClick={() => setPreviewDoc(null)}>
                <div className="bg-white rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
                  <div className="flex items-center gap-3 px-4 py-3 border-b border-stone-200">
                    <FileText className="w-5 h-5 text-blue-600 flex-shrink-0" />
                    <p className="flex-1 min-w-0 text-sm font-semibold text-stone-900 truncate">{previewDoc.name}</p>
                    <a href={previewDoc.url} target="_blank" rel="noopener noreferrer" className="p-2 text-stone-500 hover:bg-stone-100 rounded-lg" title="Ouvrir dans un nouvel onglet"><ExternalLink className="w-4 h-4" /></a>
                    <a href={previewDoc.url} download className="p-2 text-stone-500 hover:bg-stone-100 rounded-lg" title="Télécharger"><Download className="w-4 h-4" /></a>
                    <button onClick={() => setPreviewDoc(null)} className="p-2 text-stone-500 hover:bg-stone-100 rounded-lg" title="Fermer"><X className="w-4 h-4" /></button>
                  </div>
                  <div className="flex-1 min-h-0 bg-stone-100">
                    {previewDoc.url.split('?')[0].toLowerCase().endsWith('.pdf') ? (
                      <iframe src={`${previewDoc.url}#toolbar=1&view=FitH`} className="w-full h-full min-h-[70vh]" title={previewDoc.name} />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center p-4 overflow-auto">
                        <img src={previewDoc.url} alt={previewDoc.name} className="max-w-full max-h-[80vh] object-contain" />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* PHOTOS */}
        {activeTab === 'photos' && (
          <div className="space-y-4">
            {loadingAssoc ? (
              <div className="text-center py-10"><Loader2 className="w-6 h-6 animate-spin mx-auto text-stone-400" /></div>
            ) : images.length === 0 ? (
              <div className="text-center py-10 bg-white border border-stone-200 rounded-xl text-stone-500"><ImageIcon className="w-10 h-10 mx-auto mb-2 opacity-30" /><p className="text-sm">Aucune photo</p></div>
            ) : (
              <>
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm">
                <span className="flex-1 min-w-0 text-stone-600">
                  {images.filter(i => i.clientVisible).length} / {images.length} photo{images.length > 1 ? 's' : ''} visible{images.filter(i => i.clientVisible).length > 1 ? 's' : ''} sur le portail du client
                </span>
                {images.some(i => !i.clientVisible) && (
                  <button onClick={() => toggleImagesVisibility(images.filter(i => !i.clientVisible).map(i => i._id), true)}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700">Tout partager</button>
                )}
                {images.some(i => i.clientVisible) && (
                  <button onClick={() => toggleImagesVisibility(images.filter(i => i.clientVisible).map(i => i._id), false)}
                    className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50">Tout masquer</button>
                )}
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {images.map(img => (
                  <div key={img._id} className="bg-white border border-stone-200 rounded-xl overflow-hidden group">
                    <a href={img.url} target="_blank" rel="noopener noreferrer" className="block aspect-square bg-stone-100 relative">
                      <img src={img.url} alt={img.title || img.filename} className="w-full h-full object-cover" />
                    </a>
                    <div className="p-3">
                      <p className="text-sm font-medium text-stone-900 truncate">{img.title || img.filename}</p>
                      {img.description && <p className="text-xs text-stone-500 truncate">{img.description}</p>}
                      <button onClick={() => toggleImagesVisibility([img._id], !img.clientVisible)} title="Basculer la visibilité sur le portail client"
                        className={`mt-2 rounded-full px-2 py-0.5 text-[10px] font-semibold ${img.clientVisible ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' : 'bg-stone-100 text-stone-500'}`}>
                        {img.clientVisible ? 'Visible client' : 'Interne'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              </>
            )}
          </div>
        )}

        {/* TIMELINE */}
        {activeTab === 'timeline' && (
          <div className="space-y-0 relative pl-6 border-l-2 border-stone-200">
            {(project.timeline || []).length === 0 ? (
              <div className="text-center py-10 text-stone-500 bg-white border border-stone-200 rounded-xl"><Activity className="w-10 h-10 mx-auto mb-2 opacity-30" /><p className="text-sm">Aucun événement</p></div>
            ) : (
              (project.timeline || []).map((t, i) => (
                <div key={t.id || i} className="mb-6 relative">
                  <div className="absolute -left-[31px] top-0 w-7 h-7 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center"><Calendar className="w-3.5 h-3.5" /></div>
                  <div className="bg-white border border-stone-200 rounded-xl p-4 shadow-sm">
                    <p className="text-sm font-semibold text-stone-900">{t.title}</p>
                    {t.description && <p className="text-xs text-stone-500 mt-1">{t.description}</p>}
                    <p className="text-[10px] text-stone-400 mt-2 flex items-center gap-1"><Calendar className="w-3 h-3" />{fd(t.date)}{t.author && <span>· {t.author}</span>}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* WORKFLOW */}
        {activeTab === 'workflow' && (
          <div className="bg-white border border-stone-200 rounded-2xl p-6">
            <WorkflowMiniPanel projectId={project._id} />
          </div>
        )}

        {/* CASHFLOW */}
        {activeTab === 'cashflow' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <KpiCard label="Valeur projet" value={fmt(project.value)} color="blue" icon={DollarSign} />
              <KpiCard label="Dépenses" value={fmt(cashflow.totalExpenses)} color="orange" icon={TrendingDown} />
              <KpiCard label="Payé" value={fmt(cashflow.totalPaid)} color="emerald" icon={CheckCircle2} />
              <KpiCard label="Marge" value={fmt(cashflow.margin)} color={cashflow.margin >= 0 ? 'green' : 'red'} icon={Wallet} />
            </div>
            <div className="bg-white border border-stone-200 rounded-2xl p-6">
              <h3 className="text-base font-semibold text-stone-900 mb-4">Répartition</h3>
              <div className="space-y-4">
                <CashflowBar label="Valeur du projet" amount={project.value || 0} total={Math.max(project.value || 0, cashflow.totalExpenses)} color="bg-blue-500" />
                <CashflowBar label="Dépenses totales" amount={cashflow.totalExpenses} total={Math.max(project.value || 0, cashflow.totalExpenses)} color="bg-orange-500" />
                <CashflowBar label="Payé" amount={cashflow.totalPaid} total={Math.max(project.value || 0, cashflow.totalExpenses)} color="bg-emerald-500" />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Milestone Detail Modal */}
      {selectedMilestone && project && (
        <MilestoneDetailView
          milestone={selectedMilestone}
          projectId={project._id}
          projectServiceType={project.serviceType}
          onClose={() => setSelectedMilestone(null)}
          onUpdate={(updated) => {
            setProject(prev => prev ? { ...prev, milestones: (prev.milestones || []).map((m: any) => m.id === updated.id ? updated : m) } : prev)
            setEditing(prev => ({ ...prev, milestones: (prev.milestones || []).map((m: any) => m.id === updated.id ? updated : m) }))
            setSelectedMilestone(null)
          }}
        />
      )}
    </div>
  )
}

/* ---------- UI Helpers ---------- */

function KpiCard({ label, value, color, icon: Icon }: { label: string; value: string; color: string; icon: any }) {
  const map: Record<string, string> = { blue: 'bg-blue-50 border-blue-100', emerald: 'bg-emerald-50 border-emerald-100', orange: 'bg-orange-50 border-orange-100', green: 'bg-emerald-50 border-emerald-100', red: 'bg-red-50 border-red-100' }
  const textMap: Record<string, string> = { blue: 'text-blue-700', emerald: 'text-emerald-700', orange: 'text-orange-700', green: 'text-emerald-800', red: 'text-red-700' }
  return (
    <div className={`p-4 rounded-xl border ${map[color] || map.blue}`}>
      <div className="flex items-center gap-2 mb-2">
        <Icon className={`w-4 h-4 ${textMap[color] || textMap.blue}`} />
        <span className="text-xs font-medium text-stone-500">{label}</span>
      </div>
      <p className={`text-xl font-bold ${textMap[color] || textMap.blue}`}>{value}</p>
    </div>
  )
}

function KpiCardMini({ label, value, color }: { label: string; value: string; color: string }) {
  const map: Record<string, string> = { blue: 'bg-blue-50 border-blue-100 text-blue-700', emerald: 'bg-emerald-50 border-emerald-100 text-emerald-700', orange: 'bg-orange-50 border-orange-100 text-orange-700', red: 'bg-red-50 border-red-100 text-red-700' }
  return (
    <div className={`p-3 rounded-xl border ${map[color] || map.blue}`}>
      <p className="text-[11px] text-stone-500 font-medium">{label}</p>
      <p className="text-lg font-bold">{value}</p>
    </div>
  )
}

function SectionCard({ title, icon: Icon, children, action }: { title: string; icon: any; children: React.ReactNode; action?: { label: string; onClick: () => void } }) {
  return (
    <div className="bg-white border border-stone-200 rounded-2xl p-5 shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Icon className="w-5 h-5 text-stone-400" />
          <h3 className="text-sm font-semibold text-stone-900">{title}</h3>
        </div>
        {action && <button onClick={action.onClick} className="text-xs text-blue-600 hover:underline font-medium">{action.label}</button>}
      </div>
      {children}
    </div>
  )
}

function InfoRow({ label, value, full }: { label: string; value: string; full?: boolean }) {
  return (
    <div className={full ? 'col-span-full' : ''}>
      <p className="text-xs text-stone-500 mb-0.5">{label}</p>
      <p className="font-medium text-stone-900">{value}</p>
    </div>
  )
}

function MetricRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-stone-600">{label}</span>
      <span className="font-semibold text-stone-900">{value}</span>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-sm font-medium text-stone-700 mb-1">{label}</label>
      {children}
    </div>
  )
}

function CashflowBar({ label, amount, total, color }: { label: string; amount: number; total: number; color: string }) {
  const pct = total > 0 ? Math.min(100, (amount / total) * 100) : 0
  return (
    <div>
      <div className="flex items-center justify-between text-sm mb-1">
        <span className="text-stone-700">{label}</span>
        <span className="font-bold text-stone-900">{fmt(amount)}</span>
      </div>
      <div className="h-3 bg-stone-100 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}
