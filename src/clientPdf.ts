import { jsPDF } from 'jspdf'
import { fitLogo } from './logo'

export type ClientEstimatePdf = {
  businessName: string
  logoDataUrl: string
  logoWidth: number
  logoHeight: number
  projectName: string
  clientName: string
  clientLocation: string
  summary: string
  estimatedCost: string
  deposit: string
  depositPercentLabel: string
  balance: string
  startLabel: string
  completionLabel: string
}

function asLines(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String)
  return [String(value)]
}

function drawStudioLogo(doc: jsPDF, input: ClientEstimatePdf, x: number, maxWidth: number): number | null {
  if (!input.logoDataUrl.startsWith('data:image/png')) return null
  const fitted = fitLogo(input.logoWidth, input.logoHeight, maxWidth, 46)
  if (!fitted) return null
  try {
    doc.addImage(input.logoDataUrl, 'PNG', x, 34, fitted.width, fitted.height)
    return 34 + fitted.height
  } catch {
    return null
  }
}

function writeLines(doc: jsPDF, lines: string[], x: number, y: number, leading: number): number {
  doc.text(lines, x, y)
  return y + lines.length * leading
}

export function clientEstimatePdf(input: ClientEstimatePdf): jsPDF {
  const doc = new jsPDF({ unit: 'pt', format: 'letter', compress: false })
  const pageWidth = doc.internal.pageSize.getWidth()
  const margin = 54
  const right = pageWidth - margin
  const width = right - margin

  doc.setFillColor(23, 32, 51)
  doc.rect(0, 0, pageWidth, 10, 'F')

  const logoBottom = drawStudioLogo(doc, input, margin, width - 190)
  const studio = input.businessName.trim() || 'Estimate'
  const studioLines = logoBottom ? [] : asLines(doc.splitTextToSize(studio, width - 180))
  if (!logoBottom) {
    doc.setFont('times', 'normal')
    doc.setFontSize(26)
    doc.setTextColor(23, 32, 51)
    doc.text(studioLines, margin, 52)
  }

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.setTextColor(165, 107, 50)
  doc.text('DUE NOW', right, 40, { align: 'right' })
  doc.setFont('times', 'normal')
  doc.setFontSize(22)
  doc.setTextColor(23, 32, 51)
  doc.text(input.deposit, right, 64, { align: 'right' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(111, 103, 94)
  doc.text(input.depositPercentLabel, right, 80, { align: 'right' })

  let y = Math.max(96, logoBottom ? logoBottom + 18 : 40 + studioLines.length * 28)
  doc.setDrawColor(23, 32, 51)
  doc.setLineWidth(1.25)
  doc.line(margin, y, right, y)
  y += 28

  const columnGap = 28
  const columnWidth = (width - columnGap) / 2
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(165, 107, 50)
  doc.text('BILL TO', margin, y)
  doc.text('PROJECT', margin + columnWidth + columnGap, y)
  y += 18

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.setTextColor(23, 32, 51)
  const clientLines = asLines(doc.splitTextToSize(input.clientName, columnWidth))
  const projectLines = asLines(doc.splitTextToSize(input.projectName, columnWidth))
  const clientBottom = writeLines(doc, clientLines, margin, y, 16)
  const projectBottom = writeLines(doc, projectLines, margin + columnWidth + columnGap, y, 16)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(11)
  doc.setTextColor(60, 70, 86)
  let leftY = clientBottom + 4
  if (input.clientLocation.trim()) {
    const locationLines = asLines(doc.splitTextToSize(input.clientLocation, columnWidth))
    leftY = writeLines(doc, locationLines, margin, leftY, 14)
  }
  const startText = input.startLabel === 'Not set' ? 'Start date not set' : `Starts ${input.startLabel}`
  const finishText =
    input.completionLabel === 'Set a start date' ? 'Completion date not set' : `Completes ${input.completionLabel}`
  let rightY = projectBottom + 4
  rightY = writeLines(doc, asLines(doc.splitTextToSize(startText, columnWidth)), margin + columnWidth + columnGap, rightY, 14)
  rightY = writeLines(doc, asLines(doc.splitTextToSize(finishText, columnWidth)), margin + columnWidth + columnGap, rightY, 14)

  y = Math.max(leftY, rightY) + 26

  doc.setFillColor(23, 32, 51)
  doc.rect(margin, y, width, 24, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(244, 239, 230)
  doc.text('DESCRIPTION', margin + 12, y + 16)
  doc.text('AMOUNT', right - 12, y + 16, { align: 'right' })
  y += 24

  const summary = input.summary.trim() || 'Project as discussed.'
  const descriptionWidth = width - 150
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.setTextColor(23, 32, 51)
  const descriptionTitle = asLines(doc.splitTextToSize(input.projectName, descriptionWidth))
  const titleBottom = writeLines(doc, descriptionTitle, margin + 12, y + 22, 15)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(11)
  doc.setTextColor(60, 70, 86)
  const summaryLines = asLines(doc.splitTextToSize(summary, descriptionWidth))
  const summaryBottom = writeLines(doc, summaryLines, margin + 12, titleBottom + 4, 14)
  const rowHeight = Math.max(64, summaryBottom - y + 16)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(12)
  doc.setTextColor(23, 32, 51)
  doc.text(input.estimatedCost, right - 12, y + 24, { align: 'right' })
  doc.setDrawColor(221, 212, 200)
  doc.setLineWidth(0.75)
  doc.line(margin, y + rowHeight, right, y + rowHeight)
  y += rowHeight + 18

  const remainderLabel =
    input.completionLabel === 'Set a start date'
      ? 'Remainder due at completion'
      : `Remainder due ${input.completionLabel}`
  const totals: { label: string; value: string; emphasize?: boolean }[] = [
    { label: 'Total', value: input.estimatedCost },
    { label: 'Due now', value: input.deposit, emphasize: true },
    { label: remainderLabel, value: input.balance },
  ]

  for (const row of totals) {
    if (row.emphasize) {
      doc.setFillColor(23, 32, 51)
      doc.roundedRect(margin, y - 16, width, 32, 4, 4, 'F')
      doc.setTextColor(244, 239, 230)
    } else {
      doc.setTextColor(23, 32, 51)
    }
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11)
    doc.text(row.label, margin + 12, y)
    doc.setFont('times', 'normal')
    doc.setFontSize(14)
    doc.text(row.value, right - 12, y, { align: 'right' })
    y += row.emphasize ? 36 : 26
  }

  y += 10
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(111, 103, 94)
  const note = 'All prices before applicable sales taxes. The deposit is due now. The remainder is due when the work is complete.'
  doc.text(asLines(doc.splitTextToSize(note, width)), margin, y)

  return doc
}

export function downloadClientEstimate(input: ClientEstimatePdf): void {
  const safe = input.projectName.replace(/[^\w\s-]+/g, '').trim().replace(/\s+/g, ' ') || 'Project'
  clientEstimatePdf(input).save(`${safe} estimate.pdf`)
}
