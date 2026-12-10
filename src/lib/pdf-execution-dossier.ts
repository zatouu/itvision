import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import type {
  IDossierAccessRow,
  IDossierCablingRow,
  IDossierImplantationRow,
  IDossierKeyValue,
  IDossierSystem,
} from '@/lib/models/ExecutionDossier'

type PdfDate = Date | string

/** Forme sérialisable d'un DOE (lean Mongo ou objet déjà converti en JSON). */
export interface ExecutionDossierPdfData {
  numero: string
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
  version?: string
  deliveredAt?: PdfDate
  systems?: IDossierSystem[]
  implantation?: IDossierImplantationRow[]
  cabling?: IDossierCablingRow[]
  network?: IDossierKeyValue[]
  recorderConfig?: IDossierKeyValue[]
  access?: IDossierAccessRow[]
  operationsGuide?: string
  maintenanceGuide?: string
  attachments?: Array<{
    name: string
    url?: string
    type?: string
    category?: string
  }>
}

/** Images de marque (data URI) — logo en-tête, cachet dans le bloc de remise. */
export interface ExecutionDossierPdfImages {
  logo?: string
  stamp?: string
}

const MARGIN = 40
const PAGE_WIDTH = 595
const PAGE_HEIGHT = 842
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2
const NEW_PAGE_Y = 72
const TABLE_MARGIN = { left: MARGIN, right: MARGIN, top: 62, bottom: 58 }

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

function dash(value: unknown): string {
  return clean(value) || '—'
}

function drawHeader(doc: jsPDF, dossier: ExecutionDossierPdfData, images?: ExecutionDossierPdfImages): number {
  const width = doc.internal.pageSize.getWidth()
  doc.setFillColor(48, 50, 107)
  doc.rect(0, 0, width, 82, 'F')

  doc.setTextColor(255, 200, 0)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(18)
  doc.text('IT VISION', MARGIN, 31)

  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.text('11 Cité Lonase, Nord Foire, Dakar', MARGIN, 49)
  doc.text('contact@itvisionplus.sn • +221 77 413 34 40', MARGIN, 63)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.text('DOSSIER D’EXÉCUTION', width - MARGIN, 32, { align: 'right' })
  doc.setFontSize(10)
  doc.text(dossier.numero, width - MARGIN, 50, { align: 'right' })
  doc.setFontSize(8)
  doc.text(`Version ${clean(dossier.version) || '1.0'} — document confidentiel`, width - MARGIN, 66, { align: 'right' })

  doc.setTextColor(33, 33, 33)
  return 100
}

function drawContinuationHeader(doc: jsPDF, dossier: ExecutionDossierPdfData) {
  const width = doc.internal.pageSize.getWidth()
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.setTextColor(48, 50, 107)
  doc.text(`DOSSIER D’EXÉCUTION — ${dossier.numero}`, MARGIN, 28)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(153, 27, 27)
  doc.text('CONFIDENTIEL', width - MARGIN, 28, { align: 'right' })
  doc.setDrawColor(229, 231, 235)
  doc.line(MARGIN, 40, width - MARGIN, 40)
  doc.setTextColor(33, 33, 33)
}

function drawFooter(doc: jsPDF, pageNumber: number, pageCount: number) {
  const pageHeight = doc.internal.pageSize.getHeight()
  const width = doc.internal.pageSize.getWidth()
  doc.setDrawColor(229, 231, 235)
  doc.line(MARGIN, pageHeight - 42, width - MARGIN, pageHeight - 42)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(100, 116, 139)
  doc.text('IT Vision • Sécurité électronique — 11 Cité Lonase, Nord Foire, Dakar', MARGIN, pageHeight - 27)
  doc.text(`CONFIDENTIEL — diffusion limitée • page ${pageNumber}/${pageCount}`, width - MARGIN, pageHeight - 27, { align: 'right' })
  doc.setTextColor(33, 33, 33)
}

function ensureSpace(doc: jsPDF, y: number, needed: number): number {
  if (y + needed <= PAGE_HEIGHT - 58) return y
  doc.addPage()
  return NEW_PAGE_Y
}

function writeWrapped(doc: jsPDF, text: string, x: number, y: number, maxWidth: number, lineHeight = 13): number {
  const paragraphs = String(text || '').split(/\r?\n/)
  let cursor = y
  for (const paragraph of paragraphs) {
    if (!paragraph.trim()) {
      cursor += lineHeight * 0.55
      continue
    }
    const lines = doc.splitTextToSize(paragraph, maxWidth) as string[]
    for (const line of lines) {
      cursor = ensureSpace(doc, cursor, lineHeight)
      doc.text(line, x, cursor)
      cursor += lineHeight
    }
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

function tableStyles(fontSize = 8.5) {
  return {
    fontSize,
    cellPadding: 5,
    lineColor: [214, 211, 209] as [number, number, number],
    lineWidth: 0.4,
    textColor: [33, 33, 33] as [number, number, number],
    valign: 'top' as const,
  }
}

function headStyles(fontSize = 8.3) {
  return {
    fillColor: [54, 69, 79] as [number, number, number],
    textColor: [255, 255, 255] as [number, number, number],
    fontStyle: 'bold' as const,
    fontSize,
  }
}

function keyValueTable(doc: jsPDF, rows: IDossierKeyValue[] | undefined, emptyLabel: string, y: number): number {
  autoTable(doc, {
    margin: TABLE_MARGIN,
    startY: y,
    head: [['Paramètre', 'Valeur']],
    body: rows?.length
      ? rows.map(row => [dash(row.param), dash(row.value)])
      : [[emptyLabel, '—']],
    theme: 'grid',
    styles: tableStyles(8.8),
    headStyles: headStyles(),
    columnStyles: {
      0: { cellWidth: 175, fontStyle: 'bold' },
      1: { cellWidth: 'auto' },
    },
  })
  return finalTableY(doc, y) + 18
}

/** Génère le dossier d'exécution complet à remettre contre accusé. */
export function generateExecutionDossierPdf(dossier: ExecutionDossierPdfData, images?: ExecutionDossierPdfImages): ArrayBuffer {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  let y = drawHeader(doc, dossier, images)

  // 1. Identification et objet
  y = sectionTitle(doc, '1. Objet et identification', y)
  const contact = [clean(dossier.client.phone), clean(dossier.client.email)].filter(Boolean).join(' • ')
  autoTable(doc, {
    margin: TABLE_MARGIN,
    startY: y,
    body: [
      ...(clean(dossier.title) ? [['Titre du dossier', clean(dossier.title)]] : []),
      ['Client', dossier.client.name || '—'],
      ['Adresse client', clean(dossier.client.address) || '—'],
      ['Contact client', contact || '—'],
      ['Site', [clean(dossier.site.name), clean(dossier.site.address)].filter(Boolean).join(' — ') || '—'],
      ['Référence', dossier.numero],
      ['Version', clean(dossier.version) || '1.0'],
      ['Date de remise', dossier.deliveredAt ? formatDate(dossier.deliveredAt) : 'À compléter lors de la remise'],
    ],
    theme: 'grid',
    styles: tableStyles(8.8),
    columnStyles: {
      0: { cellWidth: 120, fontStyle: 'bold', fillColor: [245, 245, 244] },
      1: { cellWidth: 'auto' },
    },
  })
  y = finalTableY(doc, y) + 14

  doc.setFontSize(9.5)
  const objectText = `Le présent dossier d’exécution décrit l’installation réalisée par IT Vision pour ${dossier.client.name || 'le client'} : inventaire des équipements, implantation, câblage, configuration réseau et logicielle, accès d’exploitation, consignes et maintenance. Il doit permettre à tout technicien habilité d’exploiter, maintenir et faire évoluer l’installation sans dépendre d’informations détenues par une seule personne.\n\nRemise contre accusé écrit de réception. Ce document contient des identifiants et mots de passe : sa diffusion doit être strictement limitée aux personnes habilitées par ${dossier.client.name || 'le client'}.`
  y = writeWrapped(doc, objectText, MARGIN, y, CONTENT_WIDTH, 13)
  y += 8

  // 2. Inventaire par système
  y = sectionTitle(doc, '2. Inventaire des équipements installés', y)
  const systems = dossier.systems || []
  if (systems.length === 0) {
    autoTable(doc, {
      margin: TABLE_MARGIN,
      startY: y,
      head: [['Équipement', 'Référence', 'Qté', 'N° de série']],
      body: [['Aucun inventaire renseigné', '—', '—', '—']],
      theme: 'grid',
      styles: tableStyles(),
      headStyles: headStyles(),
      columnStyles: {
        0: { cellWidth: 190 },
        1: { cellWidth: 150 },
        2: { cellWidth: 45, halign: 'right' },
        3: { cellWidth: 'auto' },
      },
    })
    y = finalTableY(doc, y) + 18
  } else {
    systems.forEach((system, systemIndex) => {
      y = sectionTitle(doc, `2.${systemIndex + 1} ${system.label || 'Système'}`, y)
      const items = system.items || []
      autoTable(doc, {
        margin: TABLE_MARGIN,
        startY: y,
        head: [['Équipement', 'Référence', 'Qté', 'N° de série']],
        body: items.length
          ? items.map(item => [dash(item.designation), dash(item.reference), String(item.quantity ?? '—'), dash(item.serialNumber)])
          : [['Aucun équipement renseigné', '—', '—', '—']],
        theme: 'grid',
        styles: tableStyles(),
        headStyles: headStyles(),
        columnStyles: {
          0: { cellWidth: 190 },
          1: { cellWidth: 150 },
          2: { cellWidth: 45, halign: 'right' },
          3: { cellWidth: 'auto' },
        },
      })
      y = finalTableY(doc, y) + 16
    })
  }

  // 3. Implantation
  y = sectionTitle(doc, '3. Implantation des points', y)
  const implantation = dossier.implantation || []
  autoTable(doc, {
    margin: TABLE_MARGIN,
    startY: y,
    head: [['Repère', 'Emplacement', 'Niveau', 'Modèle', 'Adresse IP', 'N° de série']],
    body: implantation.length
      ? implantation.map(row => [dash(row.ref), dash(row.location), dash(row.level), dash(row.model), dash(row.ip), dash(row.serialNumber)])
      : [['—', 'Aucune implantation renseignée', '—', '—', '—', '—']],
    theme: 'grid',
    styles: tableStyles(7.8),
    headStyles: headStyles(7.8),
    columnStyles: {
      0: { cellWidth: 55 },
      1: { cellWidth: 130 },
      2: { cellWidth: 60 },
      3: { cellWidth: 105 },
      4: { cellWidth: 75 },
      5: { cellWidth: 'auto' },
    },
  })
  y = finalTableY(doc, y) + 18

  // 4. Câblage
  y = sectionTitle(doc, '4. Nomenclature du câblage', y)
  const cabling = dossier.cabling || []
  autoTable(doc, {
    margin: TABLE_MARGIN,
    startY: y,
    head: [['Repère câble', 'Port switch', 'Canal / entrée', 'Équipement desservi']],
    body: cabling.length
      ? cabling.map(row => [dash(row.cableRef), dash(row.switchPort), dash(row.channel), dash(row.equipment)])
      : [['—', '—', '—', 'Aucune nomenclature renseignée']],
    theme: 'grid',
    styles: tableStyles(),
    headStyles: headStyles(),
    columnStyles: {
      0: { cellWidth: 82 },
      1: { cellWidth: 100 },
      2: { cellWidth: 100 },
      3: { cellWidth: 'auto' },
    },
  })
  y = finalTableY(doc, y) + 18

  // 5-6. Configurations
  y = sectionTitle(doc, '5. Configuration réseau', y)
  y = keyValueTable(doc, dossier.network, 'Aucun paramètre réseau renseigné', y)

  y = sectionTitle(doc, '6. Configuration enregistreur / centrale', y)
  y = keyValueTable(doc, dossier.recorderConfig, 'Aucun paramètre renseigné', y)

  // 7. Accès — bloc volontairement très visible
  y = ensureSpace(doc, y, 62)
  doc.setFillColor(254, 242, 242)
  doc.setDrawColor(248, 113, 113)
  doc.rect(MARGIN, y - 12, CONTENT_WIDTH, 42, 'FD')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.setTextColor(153, 27, 27)
  doc.text('7. ACCÈS ET MOTS DE PASSE — CONFIDENTIEL', MARGIN + 10, y + 5)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.text('Diffusion strictement limitée aux personnes habilitées. Tout changement doit être consigné par écrit.', MARGIN + 10, y + 20)
  doc.setTextColor(33, 33, 33)
  y += 48

  const access = dossier.access || []
  autoTable(doc, {
    margin: TABLE_MARGIN,
    startY: y,
    head: [['Système', 'Équipement', 'Identifiant', 'Mot de passe', 'Accès', 'Notes']],
    body: access.length
      ? access.map(row => [dash(row.system), dash(row.equipment), dash(row.username), dash(row.password), dash(row.accessType), dash(row.notes)])
      : [['—', 'Aucun accès renseigné', '—', '—', '—', '—']],
    theme: 'grid',
    styles: tableStyles(7.3),
    headStyles: {
      ...headStyles(7.5),
      fillColor: [153, 27, 27],
    },
    columnStyles: {
      0: { cellWidth: 65 },
      1: { cellWidth: 105 },
      2: { cellWidth: 75 },
      3: { cellWidth: 90 },
      4: { cellWidth: 65 },
      5: { cellWidth: 'auto' },
    },
  })
  y = finalTableY(doc, y) + 18

  // 8-9. Guides
  y = sectionTitle(doc, '8. Exploitation quotidienne', y)
  doc.setFontSize(9)
  y = writeWrapped(doc, dossier.operationsGuide || 'Consignes d’exploitation non renseignées.', MARGIN, y, CONTENT_WIDTH, 12.5)
  y += 12

  y = sectionTitle(doc, '9. Maintenance', y)
  doc.setFontSize(9)
  y = writeWrapped(doc, dossier.maintenanceGuide || 'Préconisations de maintenance non renseignées.', MARGIN, y, CONTENT_WIDTH, 12.5)
  y += 12

  // 10. Documents de référence : les notes internes ne sont volontairement jamais imprimées.
  y = sectionTitle(doc, '10. Documents de référence', y)
  const attachments = dossier.attachments || []
  autoTable(doc, {
    margin: TABLE_MARGIN,
    startY: y,
    head: [['Document', 'Type / catégorie']],
    body: attachments.length
      ? attachments.map(attachment => [dash(attachment.name), dash([attachment.type, attachment.category].filter(Boolean).join(' • '))])
      : [['Aucun document de référence joint', '—']],
    theme: 'grid',
    styles: tableStyles(),
    headStyles: headStyles(),
    columnStyles: {
      0: { cellWidth: 'auto' },
      1: { cellWidth: 160 },
    },
  })
  y = finalTableY(doc, y) + 20

  // Bloc de remise — opposable une fois signé.
  y = ensureSpace(doc, y, 210)
  y = sectionTitle(doc, 'Remise contre accusé écrit de réception', y)
  doc.setFontSize(9)
  y = writeWrapped(
    doc,
    'Le soussigné, agissant pour le compte du client, reconnaît avoir reçu le présent dossier d’exécution, y compris la section confidentielle relative aux accès. Il s’engage à en limiter la diffusion aux personnes habilitées et à consigner tout changement ultérieur d’identifiant ou de mot de passe.',
    MARGIN,
    y,
    CONTENT_WIDTH,
    12.5,
  )
  y += 12

  const blockWidth = (CONTENT_WIDTH - 18) / 2
  const leftX = MARGIN
  const rightX = MARGIN + blockWidth + 18
  const blockHeight = 124

  doc.setDrawColor(120, 113, 108)
  doc.setLineWidth(0.7)
  doc.rect(leftX, y, blockWidth, blockHeight)
  doc.rect(rightX, y, blockWidth, blockHeight)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9.5)
  doc.text('Pour IT Vision', leftX + blockWidth / 2, y + 18, { align: 'center' })
  doc.text('Pour le client — accusé de réception', rightX + blockWidth / 2, y + 18, { align: 'center' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.8)
  doc.text('Nom : ______________________________', leftX + 14, y + 43)
  doc.text('Fonction : __________________________', leftX + 14, y + 63)
  doc.text('Date : ______________________________', leftX + 14, y + 83)
  doc.text('Signature : _________________________', leftX + 14, y + 106)

  if (typeof images?.stamp === 'string' && images.stamp.startsWith('data:image/')) {
    try { doc.addImage(images.stamp, 'PNG', leftX + blockWidth - 110, y + 34, 96, 64) } catch { /* cachet illisible */ }
  }

  doc.text('Nom : ______________________________', rightX + 14, y + 43)
  doc.text('Fonction : __________________________', rightX + 14, y + 63)
  doc.text('Date : ______________________________', rightX + 14, y + 83)
  doc.text('Signature et cachet : ________________', rightX + 14, y + 106)

  const pageCount = doc.getNumberOfPages()
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page)
    if (page > 1) drawContinuationHeader(doc, dossier)
    drawFooter(doc, page, pageCount)
  }

  return doc.output('arraybuffer') as ArrayBuffer
}
