import 'server-only'
import fontkit from '@pdf-lib/fontkit'
import { PDFDocument, type PDFFont, type PDFPage, type rgb } from 'pdf-lib'
import { COPPER, font, fmtMoment, MUTED, NAVY, RULE, safeText, wrap } from '@/portal/quotes'
import type { GalleryOrder, OrderLicense } from './types'

const W = 612
const H = 792
const M = 56

/**
 * The client's copy of a photo license: who, which photos, whether it's paid, and Josh's wording exactly
 * as it was agreed to at checkout. Made fresh each time, so it always shows the payment as it stands.
 */
export async function buildLicensePdf(p: { order: GalleryOrder; license: OrderLicense; gallery: string; invoiceNumber?: string; paidAt?: string }) {
  const { order, license } = p
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  pdf.setTitle(`Photo license ${license.id}`)
  pdf.setAuthor('Breaking Ice Productions')
  const [reg, bold] = await Promise.all(['Archivo-Regular.ttf', 'Archivo-SemiBold.ttf'].map((f) => font(f).then((b) => pdf.embedFont(b, { subset: true }))))

  let page: PDFPage = pdf.addPage([W, H])
  let y = H - M
  const room = (h: number) => {
    if (y - h >= M) return
    page = pdf.addPage([W, H])
    y = H - M
  }
  const text = (s: string, o: { f?: PDFFont; size?: number; color?: ReturnType<typeof rgb>; x?: number; gap?: number } = {}) => {
    const f = o.f ?? reg
    const size = o.size ?? 10
    // Line by line: safeText drops line breaks, and the license keeps the ones Josh typed.
    const lines = s.split(/\r?\n/).flatMap((l) => wrap(f, size, safeText(f, l), W - M * 2 - (o.x ?? 0)))
    for (const line of lines) {
      room(size * 1.45)
      page.drawText(line, { x: M + (o.x ?? 0), y: y - size, size, font: f, color: o.color ?? NAVY })
      y -= size * 1.45
    }
    y -= o.gap ?? 0
  }
  const row = (label: string, value: string) => {
    room(15)
    page.drawText(label, { x: M, y: y - 9, size: 9, font: reg, color: MUTED })
    text(value, { x: 140, gap: 4 })
  }
  const rule = () => {
    room(24)
    y -= 8
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.75, color: RULE })
    y -= 16
  }

  text('BREAKING ICE PRODUCTIONS', { f: bold, size: 8, color: COPPER, gap: 6 })
  text('Photo license', { f: bold, size: 20, gap: 4 })
  text(`License ${license.id}`, { size: 9, color: MUTED, gap: 6 })
  rule()
  row('Client', license.org)
  row('Agreed to by', `${order.viewerName} (${order.viewerEmail})`)
  row('Agreed on', fmtMoment(license.agreedAt))
  row('Payment', order.status === 'paid' ? `Paid${p.paidAt ? ` ${fmtMoment(p.paidAt)}` : ''}` : 'Not paid yet')
  if (p.invoiceNumber) row('Invoice', p.invoiceNumber)
  rule()
  text(`${order.keys.length === 1 ? 'Photo' : `Photos (${order.keys.length})`}`, { f: bold, size: 11, gap: 4 })
  text(`From ${p.gallery}`, { size: 9, color: MUTED, gap: 4 })
  for (const n of order.names) text(n, { gap: 1 })
  rule()
  text('License', { f: bold, size: 11, gap: 6 })
  text(license.text)

  const pages = pdf.getPages()
  pages.forEach((pg, i) => pg.drawText(`License ${license.id} · Page ${i + 1} of ${pages.length}`, { x: M, y: 28, size: 8, font: reg, color: MUTED }))
  return pdf.save()
}
