import { isDenied, resolveGallery } from '@/galleries/access'
import { clearFavourites, createOrder, listOrders } from '@/galleries/store'
import { keyList, str } from '@/galleries/admin-input'
import { SITE_URL } from '@/lib/site'
import { portalEnv } from '@/portal/config'
import { notifyJosh, sendEmail } from '@/portal/email'
import { json, limited, sameOrigin } from '@/portal/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * JSON { ref, keys, note }: a portal client asks to buy these photos from a sale gallery.
 * Saves the request and tells Josh. Nothing is charged or invoiced, and the client isn't emailed:
 * Josh checks the request and asks for payment from the gallery's back-office page.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: 'bad-origin' }, 403)
  const body = (await req.json().catch(() => null)) as { ref?: unknown; keys?: unknown; note?: unknown } | null
  const asked = keyList(body?.keys, 500)
  if (!body || !asked) return json({ error: 'bad-request' }, 400)

  const r = await resolveGallery('portal', body.ref, req)
  if (isDenied(r)) return json({ error: r.denied }, 404)
  const g = r.gallery
  if (!g.sale?.on || !(g.sale.price > 0)) return json({ error: 'not-for-sale' }, 409)
  if (r.readOnly || !r.who || !r.client || !r.who.email) return json({ error: 'read-only' }, 403)
  if (limited(`gal-order:${g._id}:${r.who.id}`, 10, 60 * 60_000)) return json({ error: 'slow-down' }, 429)

  try {
    // Photos this client has already asked for (or bought) can't be asked for twice.
    const taken = new Set((await listOrders(g._id, [r.client._id])).filter((o) => o.status !== 'declined').flatMap((o) => o.keys))
    const photos = g.photos.filter((p) => asked.includes(p._key) && !taken.has(p._key))
    if (!photos.length) return json({ error: 'nothing-new' }, 409)
    const keys = photos.map((p) => p._key)
    const names = photos.map((p) => p.name)
    const note = str(body.note, 1000) || undefined
    // The price always comes from the gallery, never from the browser.
    const amount = Math.round(g.sale.price * photos.length * 100) / 100
    await createOrder({ gallery: g._id, clientId: r.client._id, viewerName: r.who.name, viewerEmail: r.who.email, keys, names, price: g.sale.price, amount, note })
    await clearFavourites(g._id, r.who, keys).catch((e) => console.error('[galleries] selection not cleared', e))

    const line = `${r.who.name} (${r.client.organizationName}) would like to buy ${photos.length} ${photos.length === 1 ? 'photo' : 'photos'} from ${g.title}: $${amount.toFixed(2)} before tax.`
    const admin = `${SITE_URL}/admin/galleries/${encodeURIComponent(g._id)}#requests`
    await notifyJosh(`🖼️ ${line} ${admin}`).catch((e) => console.error('[galleries] request note failed', e))
    await sendEmail({
      to: [portalEnv.replyTo],
      subject: `Photo request: ${photos.length} from ${g.title}`,
      text: `${line}\n\n${names.join('\n')}${note ? `\n\nTheir note:\n${note}` : ''}\n\nNothing has been invoiced. Check the photos, then ask for payment:\n${admin}`,
      html: `<p>${esc(line)}</p><p>${names.map(esc).join('<br>')}</p>${note ? `<p><strong>Their note:</strong><br>${esc(note).replace(/\n/g, '<br>')}</p>` : ''}<p>Nothing has been invoiced. Check the photos, then ask for payment.</p><p><a href="${admin}">Open the request</a></p>`,
    }).catch((e) => console.error('[galleries] request email to Josh failed', e))
    return json({ ok: true, count: photos.length })
  } catch (e) {
    console.error('[galleries] request not saved', e)
    return json({ error: 'not-saved' }, 500)
  }
}
