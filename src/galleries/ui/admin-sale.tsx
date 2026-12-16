'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useConfirm } from '@/admin/ui/confirm'
import { HelpTip } from '@/admin/ui/viz'
import type { GalleryOrder, GallerySale } from '../types'
import { errorText, galleryAction } from './admin-api'
import type { AdminPhoto } from './admin-grid'
import { mailto } from './admin-share'
import { cad, licenseHref } from './sale'

/** Sell the photos: the client previews small copies, picks and asks to buy. */
export function SalePanel({ id, sale, ro }: { id: string; sale?: GallerySale; ro: boolean }) {
  const router = useRouter()
  const [on, setOn] = useState(Boolean(sale?.on))
  const [price, setPrice] = useState(sale?.price ? String(sale.price) : '')
  const [terms, setTerms] = useState(sale?.terms ?? '')
  const [checkout, setCheckout] = useState(Boolean(sale?.checkout))
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  return (
    <section className="p-card ga-panel" aria-labelledby="ga-sale-h">
      <div className="a-card-head">
        <h2 id="ga-sale-h" className="a-h2">Sell photos</h2>
        <HelpTip label="selling photos">The client picks photos in their portal and sends you a request, or checks out on their own if you allow it. Downloads are off; full-size files open once they’ve paid. Turn this on before adding photos, so only small previews are made.</HelpTip>
      </div>
      <form
        className="stack gap-3"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          const r = await galleryAction(id, { action: 'sale', on, price, terms, checkout })
          setBusy(false)
          setMsg(r.ok ? 'Saved.' : errorText(r))
          if (r.ok) router.refresh()
        }}
      >
        <label className="a-check">
          <input type="checkbox" checked={on} disabled={ro || busy} onChange={(e) => setOn(e.target.checked)} />
          <span>Photos are for sale</span>
        </label>
        <div className="field">
          <label htmlFor="ga-price">Price per photo, before tax</label>
          <input id="ga-price" className="input" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} disabled={ro || busy} placeholder="$" />
        </div>
        <div className="field">
          <label htmlFor="ga-terms">License, in your own words</label>
          <textarea id="ga-terms" className="input ga-textarea" rows={6} maxLength={10000} value={terms} onChange={(e) => setTerms(e.target.value)} disabled={ro || busy} />
        </div>
        <label className="a-check">
          <input type="checkbox" checked={checkout} disabled={ro || busy} onChange={(e) => setCheckout(e.target.checked)} />
          <span>Let clients check out on their own</span>
        </label>
        <p className="small muted m0">{checkout ? 'They agree to the license, and Zoho Books emails them the invoice right away. You don’t check the photos first.' : 'You check each request, then ask for payment.'}</p>
        {!ro && <div><button type="submit" className="btn btn-secondary btn-sm" disabled={busy}>Save</button></div>}
      </form>
      {msg && <p className="small muted m0" role="status">{msg}</p>}
    </section>
  )
}

const STATUS: Record<GalleryOrder['status'], { tone: string; text: string }> = {
  requested: { tone: 'awaiting-feedback', text: 'New request' },
  due: { tone: 'in-progress', text: 'Waiting for payment' },
  sent: { tone: 'in-progress', text: 'Client says it’s sent' },
  paid: { tone: 'approved', text: 'Paid' },
  declined: { tone: 'in-progress', text: 'Declined' },
}

/** Requests to buy, and orders from clients who checked out on their own. */
export function RequestsPanel({ id, title, portalUrl, orders, photos, ro }: { id: string; title: string; portalUrl: string; orders: (GalleryOrder & { /** Already formatted: times read differently in Node and the browser. */ when: string })[]; photos: AdminPhoto[]; ro: boolean }) {
  const router = useRouter()
  const confirm = useConfirm()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const byKey = new Map(photos.map((p) => [p.key, p]))

  async function act(o: GalleryOrder, what: 'bill' | 'send-invoice' | 'decline' | 'cancel' | 'mark-paid') {
    const who = o.viewerName
    const ok = await confirm(
      what === 'bill'
        ? { title: `Ask ${who} for ${cad(o.amount)}?`, body: 'The payment shows in their portal, with tax added if this client pays it. A draft invoice is made in Zoho Books if it’s connected. Nothing is emailed.', confirmLabel: 'Ask for payment' }
        : what === 'send-invoice'
          ? { title: `Email the invoice to ${who}?`, body: `Zoho Books sends it to ${o.viewerEmail}.`, confirmLabel: 'Email the invoice' }
        : what === 'cancel'
          ? { title: 'Cancel this order?', body: 'The payment leaves their portal and the photos go back to being available. The invoice stays in Zoho Books, so void it there. Nothing is emailed, so let them know yourself.', confirmLabel: 'Yes, cancel it' }
        : what === 'decline'
          ? { title: 'Decline this request?', body: 'The photos go back to being available. Nothing is emailed, so let them know yourself.', confirmLabel: 'Decline' }
          : { title: 'Mark this as paid?', body: `${who} can download the full-size files right away.`, confirmLabel: 'Mark paid' },
    )
    if (!ok) return
    setBusy(true)
    const r = await galleryAction(id, { action: 'order', orderId: o._id, do: what })
    setBusy(false)
    setMsg(!r.ok ? errorText(r) : what === 'bill' ? (r.sample ? 'Sample mode: marked as waiting for payment.' : r.invoiced ? 'It’s in their portal, and the draft invoice is in Zoho Books.' : 'It’s in their portal. No Zoho Books invoice was made, so add one by hand.') : what === 'send-invoice' ? 'Invoice emailed.' : what === 'cancel' ? 'Canceled. Void the invoice in Zoho Books.' : what === 'decline' ? 'Declined.' : 'Marked paid.')
    if (r.ok) router.refresh()
  }

  return (
    <section id="requests" className="p-card ga-panel" aria-labelledby="ga-req-h">
      <h2 id="ga-req-h" className="a-h2">Requests to buy</h2>
      {msg && <p className="small muted m0" role="status">{msg}</p>}
      {orders.length ? (
        <ul className="ga-people">
          {orders.map((o) => (
            <li key={o._id} className="ga-person">
              <div className="ga-person-head">
                <div>
                  <strong>{o.viewerName}</strong> <span className="muted small">· {o.when}</span>
                  <div className="muted small ga-mono">{o.viewerEmail}</div>
                </div>
                <span className={`pill pill-${STATUS[o.status].tone}`}>{STATUS[o.status].text}</span>
              </div>
              <p className="m0"><strong>{o.keys.length} {o.keys.length === 1 ? 'photo' : 'photos'} · {cad(o.amount)}</strong> <span className="muted small">before tax</span></p>
              <ul className="ga-strip" aria-label="Photos asked for">
                {o.keys.map((k, i) => {
                  const p = byKey.get(k)
                  return <li key={k} title={o.names[i]}>{p?.thumb ? <img src={p.thumb} alt={o.names[i]} loading="lazy" decoding="async" /> : <span className="ga-thumb-missing">{o.names[i]}</span>}</li>
                })}
              </ul>
              {o.license && <p className="small m0">Agreed to the license. <a className="text-link" href={licenseHref('admin', id, o._id)} target="_blank" rel="noopener">Open it (PDF)</a></p>}
              {o.invoicedTo ? <p className="small m0">Invoice emailed to {o.invoicedTo}</p> : o.license && o.status === 'due' && <p className="small m0">The invoice hasn’t been emailed.</p>}
              {o.note && <p className="small m0">“{o.note}”</p>}
              {!ro && (
                <div className="btn-row">
                  {o.status === 'requested' && <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => act(o, 'bill')}>Ask for payment</button>}
                  {o.status === 'requested' && <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => act(o, 'decline')}>Decline</button>}
                  {o.status === 'due' && !o.invoicedTo && <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => act(o, 'send-invoice')}>Email the invoice</button>}
                  {o.status === 'due' && <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => act(o, 'cancel')}>Cancel order</button>}
                  {(o.status === 'due' || o.status === 'sent') && <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => act(o, 'mark-paid')}>Mark paid</button>}
                  {o.status === 'due' && (
                    <a className="btn btn-secondary btn-sm" href={mailto([{ name: o.viewerName, email: o.viewerEmail }], `Your photos from ${title}`, [`Hi ${o.viewerName.split(/\s+/)[0]},`, '', `The photos you picked are confirmed. You can pay for them here, and the full-size files open once that’s done:`, portalUrl, '', 'Thanks,', 'Josh'].join('\n'))}>Draft an email</a>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small a-empty">None yet</p>
      )}
    </section>
  )
}
