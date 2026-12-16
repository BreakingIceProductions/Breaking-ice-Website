'use client'

/* eslint-disable @next/next/no-img-element -- photos are short-lived signed R2 addresses, not next/image material */

import { useState } from 'react'
import type { GalleryView, OrderStatus, PhotoView, SaleView } from '../types'
import { plural } from './format'

/**
 * Buying photos from a gallery in the client portal. The client ticks photos, checks the total and
 * sends a request; nothing is charged. Josh checks it and asks for payment, which they pay on this
 * same page, and the full-size files open once it's paid.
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

/** Requests this client has already sent, with full-size downloads once they're paid. */
export function Orders({ sale, byKey, href }: { sale: SaleView; byKey: Map<string, PhotoView>; href: (key: string) => string }) {
  if (!sale.orders.length) return null
  return (
    <section className="gv-orders" aria-label="Your photo requests">
      {sale.orders.map((o) => {
        const photos = o.keys.map((k) => byKey.get(k)).filter((p): p is PhotoView => Boolean(p))
        return (
          <div key={o.id} className="gv-order">
            <div className="gv-order-head">
              <h2 className="gv-order-h">{plural(o.keys.length, 'photo')} · {cad(o.amount)}{sale.gst ? ' + GST' : ''}</h2>
              <span className={`pill ${o.status === 'paid' ? 'pill-approved' : o.status === 'due' ? 'pill-awaiting-feedback' : 'pill-in-progress'}`}>{MARK[o.status] === 'Yours' ? 'Paid' : MARK[o.status]}</span>
            </div>
            <p className="gv-order-p">{LINE[o.status]}</p>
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

/** The bar that follows the client down the page while they pick. */
export function PickBar({ count, sale, onReview }: { count: number; sale: SaleView; onReview: () => void }) {
  return (
    <div className="gv-pickbar" role="region" aria-label="Your selection">
      <p className="gv-pickbar-text" aria-live="polite">
        <strong>{plural(count, 'photo')} selected</strong>
        <span>{cad(count * sale.price)}{sale.gst ? ' + GST' : ''}</span>
      </p>
      <button type="button" className="btn btn-primary btn-sm" onClick={onReview}>Review request</button>
    </div>
  )
}

const ERRORS: Record<string, string> = {
  'slow-down': 'That’s a lot of requests in a short time. Please try again in an hour.',
  'nothing-new': 'Those photos have already been requested. Refresh the page to see where they’re at.',
  'not-for-sale': 'These photos aren’t available to buy just now. Reply to any of our emails and we’ll sort it out.',
}

/** The request itself: what they picked, the total, an optional note, and Josh's terms if he's written any. Goes inside the gallery's dialog. */
export function RequestForm({ view, sale, photos, onRemove, onCancel, onSent }: { view: GalleryView; sale: SaleView; photos: PhotoView[]; onRemove: (key: string) => void; onCancel: () => void; onSent: (keys: string[]) => void }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!photos.length) return
    setBusy(true)
    setError('')
    const keys = photos.map((p) => p.key)
    try {
      const res = await fetch('/api/galleries/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: view.ref, keys, note }) })
      if (res.ok) return onSent(keys)
      const data = (await res.json().catch(() => ({}))) as { error?: string }
      setError(ERRORS[data.error ?? ''] ?? 'Your request didn’t send. Please try again in a moment.')
    } catch {
      setError('Your request didn’t send. Check your connection and try again.')
    }
    setBusy(false)
  }

  return (
    <form className="gv-form" onSubmit={submit}>
      <h2 className="gv-modal-h">Request these photos</h2>
      <p className="gv-modal-p">Nothing is charged yet. We’ll confirm the photos with you, then you can pay here and download the full-size files.</p>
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
      {sale.terms && <p className="gv-hint gv-terms">{sale.terms}</p>}
      {error && <p className="gv-error" role="alert">{error}</p>}
      <div className="gv-modal-actions">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onCancel}>Keep looking</button>
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !photos.length}>{busy ? 'Sending…' : 'Send request'}</button>
      </div>
    </form>
  )
}
