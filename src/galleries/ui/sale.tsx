'use client'

/* eslint-disable @next/next/no-img-element -- photos are short-lived signed R2 addresses, not next/image material */

import { useState } from 'react'
import type { GalleryView, OrderStatus, PhotoView, SaleView } from '../types'
import { plural } from './format'

/**
 * Buying photos from a gallery in the client portal. The client ticks photos and checks the total.
 * With self-checkout on they agree to the license and check out: the invoice comes by email and the
 * license is here to keep. Otherwise they send a request, and Josh checks it and asks for payment.
 * Either way they pay on this same page, and the full-size files open once it's paid.
 */

export const cad = (n: number) => `$${n.toLocaleString('en-CA', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`

export const Tick = ({ on }: { on?: boolean }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
    <circle cx="12" cy="12" r="9.5" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" />
    {on && <path d="M7.5 12.4l3 3 6-6.4" fill="none" stroke="#0e131c" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />}
  </svg>
)

/** The word on a photo that's already been asked for. */
export const MARK: Partial<Record<OrderStatus, string>> = { requested: 'Requested', due: 'Ready to pay', sent: 'Payment on its way', paid: 'Yours' }

const LINE: Partial<Record<OrderStatus, string>> = {
  requested: 'We have your request. Once we’ve confirmed the photos, you’ll be able to pay for them here.',
  due: 'Your photos are confirmed. Pay above, and the full-size files open here.',
  sent: 'Thanks, we’re watching for your payment. The full-size files open here once it arrives.',
  paid: 'Paid, thank you. Your full-size files are ready to download.',
}

/** After checking out there's nothing to confirm, only an invoice to pay. */
const lineFor = (o: SaleView['orders'][number]) =>
  o.licensed && o.status === 'due'
    ? `Thanks for your order. ${o.invoicedTo ? `Your invoice has been emailed to ${o.invoicedTo}.` : 'Your invoice will follow by email.'} You can pay above, and the full-size files open here once it’s paid.`
    : o.licensed && o.status === 'requested'
      ? 'Thanks, we have your order. We’ll send your invoice shortly, and you’ll be able to pay for it here.'
      : LINE[o.status]

/** Requests this client has already sent, with full-size downloads once they're paid. */
export function Orders({ sale, galleryRef, byKey, href }: { sale: SaleView; galleryRef: string; byKey: Map<string, PhotoView>; href: (key: string) => string }) {
  if (!sale.orders.length) return null
  return (
    <section className="gv-orders" aria-label="Your photo orders">
      {sale.orders.map((o) => {
        const photos = o.keys.map((k) => byKey.get(k)).filter((p): p is PhotoView => Boolean(p))
        return (
          <div key={o.id} className="gv-order">
            <div className="gv-order-head">
              <h2 className="gv-order-h">{plural(o.keys.length, 'photo')} · {cad(o.amount)}{sale.gst ? ' + GST' : ''}</h2>
              <span className={`pill ${o.status === 'paid' ? 'pill-approved' : o.status === 'due' ? 'pill-awaiting-feedback' : 'pill-in-progress'}`}>{MARK[o.status] === 'Yours' ? 'Paid' : MARK[o.status]}</span>
            </div>
            <p className="gv-order-p">{lineFor(o)}</p>
            {o.licensed && <p className="gv-order-p"><a className="text-link" href={licenseHref('portal', galleryRef, o.id)} target="_blank" rel="noopener">Your license (PDF)</a></p>}
            <ul className="gv-picks">
              {photos.map((p) => (
                <li key={p.key}>
                  <img src={p.thumb} alt={p.name} loading="lazy" decoding="async" />
                  {o.status === 'paid' && <a className="text-link small" href={href(p.key)} download>Download<span className="sr-only"> {p.name}, full size</span></a>}
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </section>
  )
}

export const licenseHref = (via: 'portal' | 'admin', ref: string, order: string) => `/api/galleries/license?${new URLSearchParams({ via, ref, order })}`

/** The bar that follows the client down the page while they pick. */
export function PickBar({ count, sale, onReview }: { count: number; sale: SaleView; onReview: () => void }) {
  return (
    <div className="gv-pickbar" role="region" aria-label="Your selection">
      <p className="gv-pickbar-text" aria-live="polite">
        <strong>{plural(count, 'photo')} selected</strong>
        <span>{cad(count * sale.price)}{sale.gst ? ' + GST' : ''}</span>
      </p>
      <button type="button" className="btn btn-primary btn-sm" onClick={onReview}>{sale.checkout ? 'Check out' : 'Review request'}</button>
    </div>
  )
}

const ERRORS: Record<string, string> = {
  'slow-down': 'That’s a lot of requests in a short time. Please try again in an hour.',
  'nothing-new': 'Those photos have already been requested. Refresh the page to see where they’re at.',
  changed: 'The price, license or photos have changed since you opened this page. Refresh it and take another look.',
  'not-for-sale': 'These photos aren’t available to buy just now. Reply to any of our emails and we’ll sort it out.',
}

/** Checkout, or the request: what they picked, the total, an optional note, and Josh's license. Goes inside the gallery's dialog. */
export function RequestForm({ view, sale, photos, onRemove, onCancel, onSent }: { view: GalleryView; sale: SaleView; photos: PhotoView[]; onRemove: (key: string) => void; onCancel: () => void; onSent: (keys: string[]) => void }) {
  const [note, setNote] = useState('')
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const what = sale.checkout ? 'order' : 'request'

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!photos.length || (sale.checkout && !agree)) return
    setBusy(true)
    setError('')
    const keys = photos.map((p) => p.key)
    try {
      const res = await fetch('/api/galleries/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: view.ref, keys, note, ...(sale.checkout ? { agreed: { price: sale.price, terms: sale.terms } } : {}) }) })
      if (res.ok) return onSent(keys)
      const data = (await res.json().catch(() => ({}))) as { error?: string }
      setError(ERRORS[data.error ?? ''] ?? `Your ${what} didn’t go through. Please try again in a moment.`)
    } catch {
      setError(`We couldn’t tell if your ${what} went through. Check your connection, then refresh the page to see.`)
    }
    setBusy(false)
  }

  return (
    <form className="gv-form" onSubmit={submit}>
      <h2 className="gv-modal-h">{sale.checkout ? 'Check out' : 'Request these photos'}</h2>
      <p className="gv-modal-p">{sale.checkout ? `We’ll email your invoice to ${view.viewer.email ?? 'you'}. Once it’s paid, you can download the full-size files here.` : 'Nothing is charged yet. We’ll confirm the photos with you, then you can pay here and download the full-size files.'}</p>
      {photos.length ? (
        <ul className="gv-picks">
          {photos.map((p) => (
            <li key={p.key}>
              <img src={p.thumb} alt={p.name} />
              <button type="button" className="linklike small" disabled={busy} onClick={() => onRemove(p.key)}>Remove<span className="sr-only"> {p.name}</span></button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="gv-modal-p">No photos selected.</p>
      )}
      <p className="gv-total">
        <span>{plural(photos.length, 'photo')} × {cad(sale.price)}</span>
        <strong>{cad(photos.length * sale.price)}{sale.gst ? ' + GST' : ''}</strong>
      </p>
      <div className="field">
        <label htmlFor="gv-note">Note <span className="muted">(optional)</span></label>
        <textarea id="gv-note" className="input" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      {sale.terms && !sale.checkout && <p className="gv-hint gv-terms">{sale.terms}</p>}
      {sale.checkout && (
        <div className="gv-license">
          <h3 id="gv-license-h" className="gv-license-h">Photo license</h3>
          <div className="gv-license-text gv-terms" role="region" aria-labelledby="gv-license-h" tabIndex={0}>{sale.terms}</div>
          <label className="gv-agree">
            <input type="checkbox" checked={agree} disabled={busy} onChange={(e) => setAgree(e.target.checked)} />
            <span>I agree to this license</span>
          </label>
        </div>
      )}
      {error && <p className="gv-error" role="alert">{error}</p>}
      <div className="gv-modal-actions">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onCancel}>Keep looking</button>
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !photos.length || (sale.checkout && !agree)}>{sale.checkout ? (busy ? 'Placing your order…' : 'Place order') : busy ? 'Sending…' : 'Send request'}</button>
      </div>
    </form>
  )
}
