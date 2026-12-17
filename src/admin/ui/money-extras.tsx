'use client'

import { useEffect, useState } from 'react'
import type { CostItem, TimeEntry } from '../types'
import { InlineError, saveFailed } from './confirm'
import { Donut, MiniCols, Ring, SplitBar, type Part, type Tone } from './graphics'

const cad = (n: number) => `$${n.toLocaleString('en-CA', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`
const hm = (min: number) => (min < 60 ? `${min}m` : `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ''}`)
const KINDS = [
  { value: 'crew', title: 'Crew' },
  { value: 'rentals', title: 'Rentals' },
  { value: 'travel', title: 'Travel' },
  { value: 'music', title: 'Music and stock' },
  { value: 'other', title: 'Other' },
]

const KIND_TONE: Record<string, Tone> = { crew: 'strong', rentals: 'text', travel: 'soft', music: 'alt', other: 'dashed' }

/** Minutes logged in each of the last 8 weeks (Monday start), oldest first. */
function weeks(time: TimeEntry[], now: number) {
  const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  const starts = Array.from({ length: 8 }, (_, i) => d.getTime() - (7 - i) * 7 * 86_400_000)
  return starts.map((s, i) => {
    const m = time.filter((t) => { const at = Date.parse(t.at); return at >= s && at < s + 7 * 86_400_000 }).reduce((n, t) => n + t.minutes, 0)
    return { label: new Date(s).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' }), value: m, text: m ? hm(m) : '0', current: i === 7 }
  })
}

async function post(url: string, body: Record<string, unknown>) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
  const data = r?.ok ? await r.json().catch(() => null) : null
  return data?.ok ? data : { error: saveFailed(r?.status) }
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="mx-tile">
      <span className="small muted">{label}</span>
      <strong className="mx-value">{value}</strong>
      {sub && <span className="small muted">{sub}</span>}
    </div>
  )
}

/** Money tab, under the invoices: what the project cost and what it kept, and the time on it. */
export function MoneyExtras({ projectId, price, initialCosts, initialTime, initialTimer, readOnly }: { projectId: string; /** The quote total (or monthly fee), before GST. */ price?: number; initialCosts: CostItem[]; initialTime: TimeEntry[]; initialTimer?: string | null; readOnly?: boolean }) {
  const [costs, setCosts] = useState(initialCosts)
  const [time, setTime] = useState(initialTime)
  const [timer, setTimer] = useState(initialTimer ?? null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [label, setLabel] = useState('')
  const [kind, setKind] = useState('crew')
  const [amount, setAmount] = useState('')
  const [mins, setMins] = useState('')
  const [note, setNote] = useState('')
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!timer) return
    const t = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(t)
  }, [timer])

  const spent = costs.reduce((n, c) => n + c.amount, 0)
  const kept = price ? price - spent : undefined
  const margin = price && kept != null ? Math.round((kept / price) * 100) : undefined
  const minutes = time.reduce((n, t) => n + t.minutes, 0)
  const perHour = kept != null && minutes > 0 ? kept / (minutes / 60) : undefined
  const byKind: Part[] = KINDS.map((k) => { const v = costs.filter((c) => (c.kind ?? 'other') === k.value).reduce((n, c) => n + c.amount, 0); return { label: k.title, value: v, text: cad(v), tone: KIND_TONE[k.value] } }).filter((k) => k.value > 0)
  const wk = weeks(time, now)
  const running = timer ? Math.max(0, Math.round((now - Date.parse(timer)) / 60_000)) : 0

  async function costOp(body: Record<string, unknown>) {
    setBusy(true); setError('')
    const d = await post('/api/admin/costs', { projectId, ...body })
    setBusy(false)
    if (d.error) return setError(d.error), false
    setCosts(d.costs)
    return true
  }
  async function timeOp(body: Record<string, unknown>) {
    setBusy(true); setError('')
    const d = await post('/api/admin/time', { projectId, ...body })
    setBusy(false)
    if (d.error) return setError(d.error), false
    setTime(d.time); setTimer(d.timerStart)
    return true
  }

  return (
    <div className="stack ap-gap-4">
      {error && <InlineError>{error}</InlineError>}
      <section className="p-card" aria-labelledby="h-costs">
        <div className="a-card-head"><h2 id="h-costs" className="a-h2">Costs and profit</h2></div>
        <div className="mx-viz">
          {price ? (
            <Donut
              total={kept != null && kept < 0 ? `-${cad(-kept)}` : cad(kept ?? 0)}
              totalLabel={kept != null && kept < 0 ? 'over budget' : 'kept'}
              parts={[
                ...byKind.map((k) => ({ ...k, note: `${Math.round((k.value / price) * 100)}% of the price` })),
                { label: 'Kept', value: Math.max(0, kept ?? 0), text: cad(Math.max(0, kept ?? 0)), tone: 'good' as Tone, note: margin != null ? `${margin}% margin` : undefined },
              ]}
            />
          ) : spent > 0 ? (
            <Donut total={cad(spent)} totalLabel="spent" parts={byKind} />
          ) : null}
          <div className="mx-margin">
            <Ring value={margin != null ? Math.max(0, margin) : null} tone={margin == null ? undefined : margin >= 40 ? 'good' : margin < 15 ? 'bad' : 'accent'}><strong className={margin == null ? undefined : margin >= 40 ? 'mx-good' : margin < 15 ? 'mx-bad' : undefined}>{margin != null ? `${margin}%` : '—'}</strong><span className="small muted">margin</span></Ring>
            <div className="mx-tiles mx-tiles-2">
              <Tile label="Price" value={price ? cad(price) : 'Not set'} sub={price ? 'Quote total, before GST' : 'Set the quote total on Documents'} />
              <Tile label="Costs" value={cad(spent)} sub={`${costs.length} ${costs.length === 1 ? 'item' : 'items'}`} />
            </div>
          </div>
        </div>
        {price ? <SplitBar parts={[{ label: 'Costs', value: spent, text: cad(spent), tone: 'strong' }, { label: kept != null && kept < 0 ? 'Over budget' : 'Kept', value: Math.max(0, kept ?? 0) || (kept != null && kept < 0 ? -kept : 0), text: cad(Math.abs(kept ?? 0)), tone: kept != null && kept < 0 ? 'bad' : 'good' }]} /> : null}
        {costs.length ? (
          <ul className="mx-list">
            {costs.map((c) => (
              <li key={c._key}>
                <span><strong>{c.label}</strong> <span className="muted small">· {KINDS.find((k) => k.value === c.kind)?.title ?? 'Other'}</span></span>
                <span className="mx-amt">{cad(c.amount)}</span>
                {!readOnly && <button type="button" className="linklike small" disabled={busy} onClick={() => costOp({ op: 'remove', key: c._key })}>Remove<span className="sr-only"> {c.label}</span></button>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="small muted m0">No costs logged on this project. Add crew, rentals, travel and music to see what it kept.</p>
        )}
        {!readOnly && (
          <form className="mx-add" onSubmit={async (e) => { e.preventDefault(); if (await costOp({ op: 'add', label, kind, amount })) { setLabel(''); setAmount('') } }}>
            <label className="sr-only" htmlFor="mx-label">What it was</label>
            <input id="mx-label" className="input" placeholder="What it was, like “Second shooter, 1 day”" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={160} />
            <label className="sr-only" htmlFor="mx-kind">Kind</label>
            <select id="mx-kind" className="input" value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map((k) => <option key={k.value} value={k.value}>{k.title}</option>)}</select>
            <label className="sr-only" htmlFor="mx-amount">Amount before GST</label>
            <input id="mx-amount" className="input mx-num" inputMode="decimal" placeholder="$ before GST" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} />
            <button type="submit" className="btn btn-secondary btn-sm" disabled={busy || !label.trim() || !Number(amount)}>Add cost</button>
          </form>
        )}
      </section>

      <section className="p-card" aria-labelledby="h-time">
        <div className="a-card-head"><h2 id="h-time" className="a-h2">Time</h2></div>
        {!readOnly && (
          <div className="mx-timer">
            {timer ? (
              <>
                <span className="mx-live" aria-live="polite"><span className="mx-dot" aria-hidden="true" />Running · {hm(running)}</span>
                <input className="input" aria-label="What you worked on (optional)" placeholder="What you worked on (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
                <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={async () => { if (await timeOp({ op: 'stop', note })) setNote('') }}>Stop and log it</button>
              </>
            ) : (
              <>
                <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => timeOp({ op: 'start' })}>Start a timer</button>
                <span className="small muted">It keeps running if you leave this page or close the browser. Come back here to stop it.</span>
              </>
            )}
          </div>
        )}
        <div className="mx-tiles mx-tiles-2">
          <Tile label="Hours" value={hm(minutes)} sub={time.length ? `${time.length} ${time.length === 1 ? 'entry' : 'entries'}` : 'None logged'} />
          <Tile label="Kept per hour" value={perHour != null ? cad(Math.round(perHour)) : '—'} sub={kept == null ? 'Needs a price' : minutes ? 'What it kept, over the hours' : 'Needs hours'} />
        </div>
        {minutes > 0 && (
          <div className="mx-weeks">
            <span className="small muted">Hours by week, last 8 weeks</span>
            <MiniCols cols={wk} showValues />
          </div>
        )}
        {time.length > 0 && (
          <ul className="mx-list">
            {[...time].reverse().map((t) => (
              <li key={t._key}>
                <span>{t.note ?? 'Time logged'} <span className="muted small">· {new Date(t.at).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })}</span></span>
                <span className="mx-amt">{hm(t.minutes)}</span>
                {!readOnly && <button type="button" className="linklike small" disabled={busy} onClick={() => timeOp({ op: 'remove', key: t._key })}>Remove</button>}
              </li>
            ))}
          </ul>
        )}
        {!readOnly && (
          <form className="mx-add" onSubmit={async (e) => { e.preventDefault(); const h = mins.includes(':') ? mins.split(':') : null; const m = h ? Number(h[0]) * 60 + Number(h[1] || 0) : Math.round(Number(mins) * 60); if (await timeOp({ op: 'add', minutes: m, note })) { setMins(''); setNote('') } }}>
            <label className="sr-only" htmlFor="mx-mins">Hours</label>
            <input id="mx-mins" className="input mx-num" placeholder="Hours, like 1.5" value={mins} onChange={(e) => setMins(e.target.value.replace(/[^\d.:]/g, ''))} />
            <label className="sr-only" htmlFor="mx-note">What you worked on</label>
            <input id="mx-note" className="input" placeholder="What you worked on (optional)" value={timer ? '' : note} disabled={Boolean(timer)} onChange={(e) => setNote(e.target.value)} maxLength={200} />
            <button type="submit" className="btn btn-secondary btn-sm" disabled={busy || !Number(mins.replace(':', '.'))}>Log time</button>
          </form>
        )}
      </section>
    </div>
  )
}
