import { isDenied, resolveGallery } from '@/galleries/access'
import { buildLicensePdf } from '@/galleries/license-pdf'
import { listOrders, useMemory } from '@/galleries/store'
import { json } from '@/portal/http'
import { getPayment } from '@/portal/payments'
import { pdfResponse } from '@/portal/quotes'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** ?via=portal|admin&ref&order: the license PDF for one checkout. Clients only get their own. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams
  const via = q.get('via')
  if (via !== 'portal' && via !== 'admin') return json({ error: 'bad-request' }, 400)
  const r = await resolveGallery(via, q.get('ref'), req)
  if (isDenied(r)) return json({ error: r.denied }, 404)
  if (via === 'portal' && !r.client) return json({ error: 'not-found' }, 404)
  const order = (await listOrders(r.gallery._id, r.client && via === 'portal' ? [r.client._id] : undefined)).find((o) => o._id === q.get('order'))
  if (!order?.license || order.status === 'declined') return json({ error: 'not-found' }, 404)
  try {
    const pay = order.paymentId && !useMemory() ? await getPayment(order.paymentId) : null
    const pdf = await buildLicensePdf({ order, license: order.license, gallery: r.gallery.title, invoiceNumber: pay?.zohoInvoiceNumber, paidAt: pay?.paidAt })
    return pdfResponse(pdf, `Photo license ${order.license.id}.pdf`, false)
  } catch (e) {
    console.error('[galleries] license not made', e)
    return json({ error: 'failed' }, 500)
  }
}
