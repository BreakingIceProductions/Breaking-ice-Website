'use client'

import { useState } from 'react'
import type { CallRecap, RightsItem } from '../types'
import { InlineError, saveFailed } from './confirm'

const when = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' })
const today = () => new Date().toLocaleDateString('en-CA')

async function post(url: string, body: Record<string, unknown>) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
  const data = await r?.json().catch(() => null)
  return r?.ok && data?.ok ? data : { error: data?.message ?? saveFailed(r?.status) }
}

/** Call recaps: paste notes and Claude drafts one, or write it yourself. The client sees a recap once it's published. */
export function CallRecaps({ projectId, initial, readOnly }: { projectId: string; initial: CallRecap[]; readOnly?: boolean }) {
  const [list, setList] = useState(initial)
  const [open, setOpen] = useState(false)
  const [notes, setNotes] = useState('')
  const [draft, setDraft] = useState<{ _key?: string; title: string; body: string; date: string; drafted?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [warning, setWarning] = useState('')

  async function op(body: Record<string, unknown>) {
    setBusy(true); setError('')
    const d = await post('/api/admin/recaps', { projectId, ...body })
    setBusy(false)
    if (d.error) { setError(d.error); return null }
    return d
  }

  return (
    <section className="p-card" aria-labelledby="h-recaps">
      <div className="a-card-head">
        <h2 id="h-recaps" className="a-h2">Call recaps</h2>
        {!readOnly && !open && !draft && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>New recap</button>}
      </div>
      <p className="small muted m0">Paste your call notes (from Wispr Flow or anywhere) and Claude drafts the recap, or write it yourself. The client sees it on their project page once you publish it.</p>
      {error && <InlineError>{error}</InlineError>}
      {open && !draft && (
        <div className="dx-form">
          <label className="small" htmlFor="rc-notes">Call notes or transcript</label>
          <textarea id="rc-notes" className="input" rows={6} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Paste the notes here" />
          <span className="dx-row">
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || !notes.trim()} onClick={async () => { const d = await op({ op: 'draft', notes }); if (d) { setDraft({ title: d.title, body: d.body, date: today(), drafted: true }); setWarning(d.warning ?? '') } }}>{busy ? 'Drafting…' : 'Draft with Claude'}</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDraft({ title: 'Call recap', body: '', date: today() })}>Write it myself</button>
            <button type="button" className="linklike small" onClick={() => { setOpen(false); setNotes('') }}>Cancel</button>
          </span>
        </div>
      )}
      {draft && (
        <form className="dx-form" onSubmit={async (e) => { e.preventDefault(); const d = await op({ op: 'save', recap: draft }); if (d) { setList(d.recaps); setDraft(null); setOpen(false); setNotes(''); setWarning('') } }}>
          {warning && <p className="sa-chip is-bad m0">{warning}</p>}
          <span className="dx-row">
            <label className="sr-only" htmlFor="rc-title">Title</label>
            <input id="rc-title" className="input" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} maxLength={140} />
            <label className="sr-only" htmlFor="rc-date">Call date</label>
            <input id="rc-date" type="date" className="input dx-date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
          </span>
          <label className="sr-only" htmlFor="rc-body">Recap</label>
          <textarea id="rc-body" className="input" rows={10} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} placeholder={'What we talked about\n- …\n\nWhat we agreed\n- …\n\nNext steps\n- …'} />
          <span className="dx-row">
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !draft.title.trim() || !draft.body.trim()}>Save recap</button>
            <button type="button" className="linklike small" onClick={() => { setDraft(null); setWarning('') }}>Cancel</button>
          </span>
          <p className="small muted m0">Saved recaps stay private until you publish them.</p>
        </form>
      )}
      {list.length ? (
        <ul className="dx-list">
          {list.map((r) => (
            <li key={r._key}>
              <details>
                <summary>
                  <strong>{r.title}</strong> <span className="muted small">· {when(r.date)}</span>{' '}
                  <span className={`sa-chip${r.published ? ' is-good' : ''}`}>{r.published ? 'Client can see it' : 'Private'}</span>
                </summary>
                <pre className="dx-body">{r.body}</pre>
                {!readOnly && (
                  <span className="dx-row">
                    <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={async () => { const d = await op({ op: 'publish', key: r._key, published: !r.published }); if (d) setList(d.recaps) }}>{r.published ? 'Hide from the client' : 'Publish to the client'}</button>
                    <button type="button" className="linklike small" onClick={() => { setDraft({ _key: r._key, title: r.title, body: r.body, date: r.date }); setOpen(true) }}>Edit</button>
                    <button type="button" className="linklike small" disabled={busy} onClick={async () => { if (!window.confirm(`Delete “${r.title}”?`)) return; const d = await op({ op: 'remove', key: r._key }); if (d) setList(d.recaps) }}>Delete</button>
                  </span>
                )}
              </details>
            </li>
          ))}
        </ul>
      ) : (
        !open && !draft && <p className="small muted">No recaps yet.</p>
      )}
    </section>
  )
}

const KINDS = [
  { value: 'music', title: 'Music' },
  { value: 'stock', title: 'Stock footage or photos' },
  { value: 'talent', title: 'Talent release' },
  { value: 'location', title: 'Location' },
  { value: 'other', title: 'Other' },
] as const

/** What we can use and until when: music, stock, talent, locations. Expired ones turn red, ones ending within 30 days copper. */
export function RightsList({ projectId, initial, readOnly }: { projectId: string; initial: RightsItem[]; readOnly?: boolean }) {
  const [list, setList] = useState(initial)
  const [f, setF] = useState({ item: '', kind: 'music', where: '', expires: '', link: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const now = today()
  const soon = new Date(Date.now() + 30 * 86_400_000).toLocaleDateString('en-CA')

  async function op(body: Record<string, unknown>) {
    setBusy(true); setError('')
    const d = await post('/api/admin/rights', { projectId, ...body })
    setBusy(false)
    if (d.error) { setError(d.error); return false }
    setList(d.rights)
    return true
  }

  return (
    <section className="p-card" aria-labelledby="h-rights">
      <div className="a-card-head">
        <h2 id="h-rights" className="a-h2">Rights and licenses</h2>
        {list.length > 0 && <span className="sa-chips">{list.some((r) => r.expires && r.expires < now) && <span className="sa-chip is-bad">{list.filter((r) => r.expires && r.expires < now).length} expired</span>}<span className="sa-chip">{list.length} on file</span></span>}
      </div>
      <p className="small muted m0">Music, stock, talent and locations: where each can run and until when. Add the music license first.</p>
      {error && <InlineError>{error}</InlineError>}
      {list.length > 0 && (
        <ul className="dx-list">
          {list.map((r) => {
            const state = !r.expires ? '' : r.expires < now ? ' is-bad' : r.expires <= soon ? ' is-hot' : ' is-good'
            return (
              <li key={r._key} className="dx-right">
                <span>
                  <strong>{r.link ? <a className="text-link" href={r.link} target="_blank" rel="noopener noreferrer">{r.item}</a> : r.item}</strong>
                  <span className="muted small"> · {KINDS.find((k) => k.value === r.kind)?.title ?? 'Other'}{r.where ? ` · ${r.where}` : ''}</span>
                </span>
                <span className={`sa-chip${state}`}>{r.expires ? `${r.expires < now ? 'Expired' : 'Until'} ${when(r.expires)}` : 'No end date'}</span>
                {!readOnly && <button type="button" className="linklike small" disabled={busy} onClick={() => op({ op: 'remove', key: r._key })}>Remove<span className="sr-only"> {r.item}</span></button>}
              </li>
            )
          })}
        </ul>
      )}
      {!readOnly && (
        <form className="dx-add" onSubmit={async (e) => { e.preventDefault(); if (await op({ op: 'add', ...f })) setF({ item: '', kind: 'music', where: '', expires: '', link: '' }) }}>
          <label className="sr-only" htmlFor="rt-item">What it is</label>
          <input id="rt-item" className="input" placeholder="What it is, like “Song title, artist” or “Kitchen at the lodge”" value={f.item} onChange={(e) => setF({ ...f, item: e.target.value })} maxLength={200} />
          <label className="sr-only" htmlFor="rt-kind">Kind</label>
          <select id="rt-kind" className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{KINDS.map((k) => <option key={k.value} value={k.value}>{k.title}</option>)}</select>
          <label className="sr-only" htmlFor="rt-where">Where it can run</label>
          <input id="rt-where" className="input" placeholder="Where it can run, like “Web and social”" value={f.where} onChange={(e) => setF({ ...f, where: e.target.value })} maxLength={200} />
          <label className="sr-only" htmlFor="rt-exp">Expires (optional)</label>
          <input id="rt-exp" type="date" className="input dx-date" value={f.expires} onChange={(e) => setF({ ...f, expires: e.target.value })} />
          <label className="sr-only" htmlFor="rt-link">License link (optional)</label>
          <input id="rt-link" className="input" placeholder="License link (optional)" value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} maxLength={500} />
          <button type="submit" className="btn btn-secondary btn-sm" disabled={busy || !f.item.trim()}>Add</button>
        </form>
      )}
    </section>
  )
}
