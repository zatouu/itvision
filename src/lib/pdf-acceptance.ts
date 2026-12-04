import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import type {
  AcceptanceDecision,
  AcceptanceDirection,
  IAcceptanceAttendee,
  IAcceptanceReserve,
  IAcceptanceSystem,
  ReservePerimeter,
} from '@/lib/models/AcceptanceReport'

export type AcceptancePdfKind = 'response' | 'pv'

type PdfDate = Date | string
type PdfReserve = Omit<IAcceptanceReserve, '_id' | 'interventionId' | 'dueDate' | 'liftedAt'> & {
  dueDate?: PdfDate
  liftedAt?: PdfDate
}

/** Forme sérialisable d'un PV (lean Mongo ou objet déjà converti en JSON). */
export interface AcceptancePdfReport {
  numero: string
  direction: AcceptanceDirection
  title?: string
  client: {
    name: string
    address?: string
    phone?: string
    email?: string
  }
  site: {
    name?: string
    address?: string
  }
  meetingDate: PdfDate
  attendees?: IAcceptanceAttendee[]
  systems?: IAcceptanceSystem[]
  decision: AcceptanceDecision
  reserves?: PdfReserve[]
  responseSentAt?: PdfDate
  liftVisitDate?: PdfDate
  definitiveAt?: PdfDate
}

const MARGIN = 40
const PAGE_WIDTH = 595
const PAGE_HEIGHT = 842
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2

type DocWithTable = jsPDF & { lastAutoTable?: { finalY?: number } }

function finalTableY(doc: jsPDF, fallback: number): number {
  return (doc as DocWithTable).lastAutoTable?.finalY ?? fallback
}

function formatDate(value?: PdfDate): string {
  if (!value) return '—'
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('fr-FR')
}

function clean(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function perimeterLabel(perimeter: ReservePerimeter): string {
  if (perimeter === 'in_scope') return 'Dans le périmètre'
  if (perimeter === 'out_of_scope') return 'Hors périmètre'
  return 'À vérifier'
}

function positionLabel(reserve: PdfReserve): string {
  const base = reserve.position === 'accepted'
    ? 'Acceptée'
    : reserve.position === 'contested'
      ? 'Contestée'
      : 'En attente'
  const note = clean(reserve.positionNote)
  return note ? `${base}\n${note}` : base
}

function engagementLabel(reserve: PdfReserve): string {
  const parts: string[] = []
  const commitment = clean(reserve.commitment)
  if (commitment) parts.push(commitment)
  if (reserve.dueDate) parts.push(`Échéance : ${formatDate(reserve.dueDate)}`)
  if (reserve.status === 'lifted') {
    const liftNote = clean(reserve.liftNote)
    parts.push(`Levée le ${formatDate(reserve.liftedAt)}${liftNote ? ` — ${liftNote}` : ''}`)
  }
  return parts.join('\n') || '—'
}

function decisionLabel(decision: AcceptanceDecision): string {
  if (decision === 'definitive') return 'Réception définitive'
  if (decision === 'refused') return 'Réception refusée'
  return 'Réception provisoire'
}

function drawHeader(doc: jsPDF, documentTitle: string, numero: string): number {
  const width = doc.internal.pageSize.getWidth()
  doc.setFillColor(48, 50, 107)
  doc.rect(0, 0, width, 78, 'F')

  doc.setTextColor(255, 200, 0)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(18)
  doc.text('IT VISION', MARGIN, 31)

  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.text('11 Cité Lessine, Nord Foire, Dakar', MARGIN, 48)
  doc.text('contact@itvisionplus.sn • +221 77 413 34 40', MARGIN, 61)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.text(documentTitle, width - MARGIN, 34, { align: 'right' })
  doc.setFontSize(10)
  doc.text(numero, width - MARGIN, 52, { align: 'right' })

  doc.setTextColor(33, 33, 33)
  return 96
}

function drawFooter(doc: jsPDF) {
  const pageHeight = doc.internal.pageSize.getHeight()
  const width = doc.internal.pageSize.getWidth()
  doc.setDrawColor(229, 231, 235)
  doc.line(MARGIN, pageHeight - 42, width - MARGIN, pageHeight - 42)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(100, 116, 139)
  doc.text('IT Vision • Sécurité électronique — 11 Cité Lessine, Nord Foire, Dakar', MARGIN, pageHeight - 27)
  doc.setTextColor(33, 33, 33)
}

function ensureSpace(doc: jsPDF, y: number, needed: number): number {
  if (y + needed <= PAGE_HEIGHT - 58) return y
  doc.addPage()
  return 48
}

function writeWrapped(doc: jsPDF, text: string, x: number, y: number, maxWidth: number, lineHeight = 13): number {
  const lines = doc.splitTextToSize(text, maxWidth) as string[]
  let cursor = y
  for (const line of lines) {
    cursor = ensureSpace(doc, cursor, lineHeight)
    doc.text(line, x, cursor)
    cursor += lineHeight
  }
  return cursor
}

function sectionTitle(doc: jsPDF, title: string, y: number): number {
  const cursor = ensureSpace(doc, y, 34)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(48, 50, 107)
  doc.text(title, MARGIN, cursor)
  doc.setTextColor(33, 33, 33)
  doc.setFont('helvetica', 'normal')
  return cursor + 8
}

function generateResponsePdf(report: AcceptancePdfReport): ArrayBuffer {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  let y = drawHeader(doc, 'RÉPONSE AUX RÉSERVES', report.numero)

  doc.setFontSize(10)
  doc.setFont('helvetica', 'bold')
  doc.text(`Référence : ${report.numero}`, MARGIN, y)
  doc.text(`Date : ${formatDate(report.responseSentAt || new Date())}`, PAGE_WIDTH - MARGIN, y, { align: 'right' })
  y += 18

  doc.setFont('helvetica', 'normal')
  doc.text(`Destinataire : ${report.client.name}`, MARGIN, y)
  y += 13
  if (clean(report.client.address)) {
    doc.text(clean(report.client.address), MARGIN, y)
    y += 13
  }
  const contact = [clean(report.client.phone), clean(report.client.email)].filter(Boolean).join(' • ')
  if (contact) {
    doc.text(contact, MARGIN, y)
    y += 13
  }

  y += 10
  doc.setFont('helvetica', 'bold')
  const object = report.title || `Réponse point par point aux réserves — ${report.site.name || report.client.name}`
  y = writeWrapped(doc, `Objet : ${object}`, MARGIN, y, CONTENT_WIDTH, 14)
  doc.setFont('helvetica', 'normal')
  y += 8

  y = writeWrapped(
    doc,
    'Madame, Monsieur,\n\nSuite au procès-verbal de réception émis à l’issue de la visite du site, nous vous adressons ci-dessous notre position détaillée sur chaque réserve, ainsi que les engagements de traitement retenus par IT Vision.',
    MARGIN,
    y,
    CONTENT_WIDTH,
    13,
  )
  y += 8

  const reserves = report.reserves || []
  if (reserves.length === 0) {
    y = sectionTitle(doc, 'Analyse des réserves', y)
    doc.setFontSize(10)
    y = writeWrapped(doc, 'Aucune réserve n’est enregistrée sur ce procès-verbal.', MARGIN, y + 4, CONTENT_WIDTH)
  } else {
    const groups = new Map<string, PdfReserve[]>()
    for (const reserve of reserves) {
      const key = clean(reserve.system) || 'Réserves générales'
      groups.set(key, [...(groups.get(key) || []), reserve])
    }

    for (const [system, rows] of groups.entries()) {
      y = sectionTitle(doc, `Système : ${system}`, y)
      autoTable(doc, {
        margin: { left: MARGIN, right: MARGIN },
        startY: y,
        head: [['Réserve', 'Périmètre', 'Position', 'Engagement / échéance']],
        body: rows.map(reserve => [
          reserve.description,
          perimeterLabel(reserve.perimeter),
          positionLabel(reserve),
          engagementLabel(reserve),
        ]),
        theme: 'grid',
        styles: {
          fontSize: 8.5,
          cellPadding: 6,
          lineColor: [214, 211, 209],
          lineWidth: 0.4,
          textColor: [33, 33, 33],
          valign: 'top',
        },
        headStyles: {
          fillColor: [54, 69, 79],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 8.5,
        },
        columnStyles: {
          0: { cellWidth: 'auto' },
          1: { cellWidth: 82 },
          2: { cellWidth: 108 },
          3: { cellWidth: 135 },
        },
      })
      y = finalTableY(doc, y) + 18
    }
  }

  y = ensureSpace(doc, y + 8, 112)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.text('Prochaine étape', MARGIN, y)
  y += 14
  doc.setFont('helvetica', 'normal')
  const nextStep = report.liftVisitDate
    ? `Une contre-visite de levée des réserves est prévue le ${formatDate(report.liftVisitDate)}.`
    : 'Les réserves acceptées seront traitées selon les engagements ci-dessus, puis une contre-visite de levée sera planifiée avec votre équipe.'
  y = writeWrapped(doc, nextStep, MARGIN, y, CONTENT_WIDTH)
  y += 24

  y = ensureSpace(doc, y, 96)
  doc.setFont('helvetica', 'bold')
  doc.text('Pour IT Vision', MARGIN, y)
  doc.setFont('helvetica', 'normal')
  doc.text('Nom : __________________________________', MARGIN, y + 22)
  doc.text('Date : _________________________________', MARGIN, y + 42)
  doc.text('Signature : ____________________________', MARGIN, y + 62)

  drawFooter(doc)
  return doc.output('arraybuffer') as ArrayBuffer
}

function generatePvPdf(report: AcceptancePdfReport): ArrayBuffer {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  let y = drawHeader(doc, 'PROCÈS-VERBAL DE RÉCEPTION', report.numero)

  y = sectionTitle(doc, 'Identification de la réception', y)
  const attendees = (report.attendees || [])
    .map(a => [a.name, a.organization, a.role].filter(Boolean).join(' — '))
    .filter(Boolean)
    .join('\n') || '—'

  autoTable(doc, {
    margin: { left: MARGIN, right: MARGIN },
    startY: y,
    body: [
      ['Client', report.client.name || '—'],
      ['Adresse client', clean(report.client.address) || '—'],
      ['Site', [clean(report.site.name), clean(report.site.address)].filter(Boolean).join(' — ') || '—'],
      ['Date de réunion', formatDate(report.meetingDate)],
      ['Personnes présentes', attendees],
    ],
    theme: 'grid',
    styles: {
      fontSize: 9,
      cellPadding: 6,
      lineColor: [214, 211, 209],
      lineWidth: 0.4,
      textColor: [33, 33, 33],
      valign: 'top',
    },
    columnStyles: {
      0: { cellWidth: 120, fontStyle: 'bold', fillColor: [245, 245, 244] },
      1: { cellWidth: 'auto' },
    },
  })
  y = finalTableY(doc, y) + 18

  y = sectionTitle(doc, 'Systèmes réceptionnés et inventaires', y)
  const systems = report.systems || []
  autoTable(doc, {
    margin: { left: MARGIN, right: MARGIN },
    startY: y,
    head: [['Système', 'Inventaire constaté']],
    body: systems.length
      ? systems.map(system => [system.label || '—', system.inventory || '—'])
      : [['—', 'Aucun inventaire renseigné']],
    theme: 'grid',
    styles: {
      fontSize: 9,
      cellPadding: 6,
      lineColor: [214, 211, 209],
      lineWidth: 0.4,
      textColor: [33, 33, 33],
      valign: 'top',
    },
    headStyles: {
      fillColor: [54, 69, 79],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 175 },
      1: { cellWidth: 'auto' },
    },
  })
  y = finalTableY(doc, y) + 18

  y = sectionTitle(doc, 'Réserves émises lors de la réception', y)
  const reserves = report.reserves || []
  autoTable(doc, {
    margin: { left: MARGIN, right: MARGIN },
    startY: y,
    head: [['Description des réserves', 'Observations client']],
    body: reserves.length
      ? reserves.map(reserve => [
          `${clean(reserve.system) ? `[${clean(reserve.system)}] ` : ''}${reserve.description}`,
          '',
        ])
      : [['Aucune réserve émise', '']],
    theme: 'grid',
    styles: {
      fontSize: 9,
      cellPadding: 7,
      minCellHeight: 28,
      lineColor: [214, 211, 209],
      lineWidth: 0.4,
      textColor: [33, 33, 33],
      valign: 'top',
    },
    headStyles: {
      fillColor: [54, 69, 79],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 330 },
      1: { cellWidth: 'auto' },
    },
  })
  y = finalTableY(doc, y) + 18

  y = ensureSpace(doc, y, 70)
  autoTable(doc, {
    margin: { left: MARGIN, right: MARGIN },
    startY: y,
    body: [['Décision de réception', decisionLabel(report.decision)]],
    theme: 'grid',
    styles: {
      fontSize: 10,
      cellPadding: 8,
      lineColor: [214, 211, 209],
      lineWidth: 0.4,
      textColor: [33, 33, 33],
    },
    columnStyles: {
      0: { cellWidth: 160, fontStyle: 'bold', fillColor: [245, 245, 244] },
      1: { cellWidth: 'auto', fontStyle: 'bold' },
    },
  })
  y = finalTableY(doc, y) + 16

  y = ensureSpace(doc, y + 8, 150)
  doc.setFontSize(10)
  doc.setFont('helvetica', 'normal')
  doc.text(`Fait à Dakar, le ${formatDate(report.meetingDate)}`, MARGIN, y)
  y += 18

  const blockWidth = (CONTENT_WIDTH - 18) / 2
  const leftX = MARGIN
  const rightX = MARGIN + blockWidth + 18
  const blockHeight = 112

  doc.setDrawColor(120, 113, 108)
  doc.setLineWidth(0.7)
  doc.rect(leftX, y, blockWidth, blockHeight)
  doc.rect(rightX, y, blockWidth, blockHeight)

  doc.setFont('helvetica', 'bold')
  doc.text('Pour IT Vision', leftX + blockWidth / 2, y + 18, { align: 'center' })
  doc.text('Pour le client', rightX + blockWidth / 2, y + 18, { align: 'center' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  for (const x of [leftX, rightX]) {
    doc.text('Nom : ______________________________', x + 14, y + 42)
    doc.text('Date : ______________________________', x + 14, y + 62)
    doc.text('Signature : _________________________', x + 14, y + 88)
  }

  drawFooter(doc)
  return doc.output('arraybuffer') as ArrayBuffer
}

/** Génère le courrier de réponse aux réserves ou le PV type à faire signer. */
export function generateAcceptancePdf(report: AcceptancePdfReport, kind: AcceptancePdfKind): ArrayBuffer {
  return kind === 'response' ? generateResponsePdf(report) : generatePvPdf(report)
}
