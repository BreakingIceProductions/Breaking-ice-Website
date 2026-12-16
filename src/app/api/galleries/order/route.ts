import { isDenied, resolveGallery } from '@/galleries/access'
import { clearFavourites, createOrder, listOrders, setInvoicedTo, updateOrder, useMemory } from '@/galleries/store'
import { keyList, str } from '@/galleries/admin-input'
import { canCheckout, type Gallery, type GalleryOrder } from '@/galleries/types'
import { SITE_URL } from '@/lib/site'
import { portalEnv } from '@/portal/config'
import { notifyJosh, sendEmail } from '@/portal/email'
import { json, limited, sameOrigin } from '@/portal/http'
import { createPhotoPayment, sendPhotoInvoice } from '@/portal/payments'
import { newCertificateId } from '@/portal/quotes'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
// Checking out waits for Zoho Books, so the client sees their invoice number straight away.
export const maxDuration = 60

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * Turns a saved checkout into a payment and an invoice emailed from Zoho Books. The order is already
 * saved, so whatever fails here is left for Josh to finish from the gallery's back-office page.
 */
async function bill(g: Gallery, order: GalleryOrder): Promise<'invoiced' | 'due' | 'saved'> {
  if (useMemory()) {
    await updateOrder(order._id, { status: 'billed', paymentId: 'memory' })
    await setInvoicedTo(order._id, order.viewerEmail)
    return 'invoiced'
  }
  let paymentId: string
  try {
    const { payment } = await createPhotoPayment({ orderId: order._id, clientId: order.clientId, galleryId: g._id, galleryTitle: g.title, count: order.keys.length, amount: order.amount })
    paymentId = payment._id
    await updateOrder(order._id, { status: 'billed', paymentId })
  } catch (e) {
    console.error('[galleries] checkout not billed', e)
    return 'saved'
  }
  try {
    await sendPhotoInvoice(paymentId, order.viewerEmail)
  } catch (e) {
    console.error('[galleries] invoice not emailed', e)
    return 'due'
  }
  await setInvoicedTo(order._id, order.viewerEmail).catch((e) => console.error('[galleries] invoice emailed but not noted', e))
  return 'invoiced'
}

const NEXT = {
  requested: 'Nothing has been invoiced. Check the photos, then ask for payment.',
  invoiced: 'They agreed to the license, and Zoho Books has emailed them the invoice. The full-size files open once it’s paid.',
  due: 'They agreed to the license and can pay in the portal, but Zoho Books didn’t email the invoice. Press “Email the invoice” on the gallery page, or send it from Zoho Books.',
  saved: 'They agreed to the license, but the payment couldn’t be set up. Press “Ask for payment” on the gallery page.',
} as const

/**
 * JSON { ref, keys, note, agreed? }: a portal client buys these photos from a sale gallery.
 * With self-checkout on, `agreed` is the { price, terms } they were shown: the license is kept with the
 * order, the payment opens in their portal, and Zoho Books emails the invoice.
 * Otherwise it's only a request: nothing is charged or invoiced until Josh asks for payment.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: 'bad-origin' }, 403)
  const body = (await req.json().catch(() => null)) as { ref?: unknown; keys?: unknown; note?: unknown; agreed?: { price?: unknown; terms?: unknown } } | null
  const asked = keyList(body?.keys, 500)
  if (!body || !asked) return json({ error: 'bad-request' }, 400)

  const r = await resolveGallery('portal', body.ref, req)
  if (isDenied(r)) return json({ error: r.denied }, 404)
  const g = r.gallery
  if (!g.sale?.on || !(g.sale.price > 0)) return json({ error: 'not-for-sale' }, 409)
  if (r.readOnly || !r.who || !r.client || !r.who.email) return json({ error: 'read-only' }, 403)
  const checkout = canCheckout(g.sale)
  // They only ever agree to the price and license they saw. If either has changed since, they look again.
  if (checkout !== Boolean(body.agreed) || (checkout && (body.agreed?.price !== g.sale.price || body.agreed?.terms !== g.sale.terms))) return json({ error: 'changed' }, 409)
  if (limited(`gal-order:${g._id}:${r.who.id}`, 10, 60 * 60_000)) return json({ error: 'slow-down' }, 429)

  try {
    // Photos this client has already asked for (or bought) can't be asked for twice.
    const before = await listOrders(g._id, [r.client._id])
    const taken = new Set(before.filter((o) => o.status !== 'declined').flatMap((o) => o.keys))
    const photos = g.photos.filter((p) => asked.includes(p._key) && !taken.has(p._key))
    if (!photos.length) return json({ error: 'nothing-new' }, 409)
    // At checkout the total was shown for exactly these photos, so it's all of them or none.
    if (checkout && photos.length !== asked.length) return json({ error: 'changed' }, 409)
    const keys = photos.map((p) => p._key)
    const names = photos.map((p) => p.name)
    const note = str(body.note, 1000) || undefined
    // The price always comes from the gallery, never from the browser.
    const amount = Math.round(g.sale.price * photos.length * 100) / 100
    const license = checkout ? { id: newCertificateId(), text: g.sale.terms!, agreedAt: new Date().toISOString(), org: r.client.organizationName } : undefined
    const order = await createOrder({ gallery: g._id, clientId: r.client._id, viewerName: r.who.name, viewerEmail: r.who.email, keys, names, price: g.sale.price, amount, note, ...(license ? { license } : {}) }, before.length)
    if (!order) return json({ error: 'nothing-new' }, 409)
    await clearFavourites(g._id, r.who, keys).catch((e) => console.error('[galleries] selection not cleared', e))
    const outcome = checkout ? await bill(g, order) : 'requested'

    const line = `${r.who.name} (${r.client.organizationName}) ${checkout ? 'checked out with' : 'would like to buy'} ${photos.length} ${photos.length === 1 ? 'photo' : 'photos'} from ${g.title}: $${amount.toFixed(2)} before tax.`
    const next = NEXT[outcome]
    const admin = `${SITE_URL}/admin/galleries/${encodeURIComponent(g._id)}#requests`
    await notifyJosh(`${outcome === 'due' || outcome === 'saved' ? '⚠️' : '🖼️'} ${line}${checkout ? ` ${next}` : ''} ${admin}`).catch((e) => console.error('[galleries] request note failed', e))
    await sendEmail({
      to: [portalEnv.replyTo],
      subject: `${checkout ? 'Photo checkout' : 'Photo request'}: ${photos.length} from ${g.title}`,
      text: `${line}\n\n${names.join('\n')}${note ? `\n\nTheir note:\n${note}` : ''}\n\n${next}\n${admin}`,
      html: `<p>${esc(line)}</p><p>${names.map(esc).join('<br>')}</p>${note ? `<p><strong>Their note:</strong><br>${esc(note).replace(/\n/g, '<br>')}</p>` : ''}<p>${esc(next)}</p><p><a href="${admin}">Open the ${checkout ? 'order' : 'request'}</a></p>`,
    }).catch((e) => console.error('[galleries] request email to Josh failed', e))
    return json({ ok: true, count: photos.length, outcome })
  } catch (e) {
    console.error('[galleries] request not saved', e)
    return json({ error: 'not-saved' }, 500)
  }
}
