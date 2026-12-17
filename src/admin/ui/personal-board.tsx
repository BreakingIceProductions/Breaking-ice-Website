'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { PersonalTodo } from '../types'
import { InlineError, saveFailed } from './confirm'

const dayKey = (d: Date) => d.toLocaleDateString('en-CA')
const when = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })
const LIST_COLORS = ['#c9773f', '#3f7fc9', '#2f8a4e', '#8a4fc9', '#c93f7a', '#1f8f8f', '#a68a1e']
const colorFor = (name: string, all: string[]) => LIST_COLORS[Math.max(0, all.indexOf(name)) % LIST_COLORS.length]

type Bucket = 'late' | 'week' | 'later' | 'none'
const BUCKETS: { key: Bucket; title: string; hint: string }[] = [
  { key: 'late', title: 'Overdue', hint: 'Past their date' },
  { key: 'week', title: 'This week', hint: 'Due in the next 7 days' },
  { key: 'later', title: 'Later', hint: 'Dated further out' },
  { key: 'none', title: 'No date', hint: 'Whenever you get to it' },
]
const SHOW = 6

/**
 * The Personal list on the To-do page, laid out to scan: four coloured tiles count what's overdue, due this week,
 * later and undated (press one to see only that group), each list has its own colour, and finished ones fold away.
 */
export function PersonalBoard({ initial, readOnly }: { initial: PersonalTodo[]; readOnly?: boolean }) {
  const [list, setList] = useState(initial)
  const [view, setView] = useState<'date' | 'list'>('date')
  const [only, setOnly] = useState<Bucket | null>(null)
  const [openAll, setOpenAll] = useState<Record<string, boolean>>({})
  const [text, setText] = useState('')
  const [due, setDue] = useState('')
  const [listName, setListName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [selKey, setSelKey] = useState<string | null>(null)
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  useEffect(() => { setSlot(document.getElementById('td-detail-slot')) }, [])

  const now = new Date()
  const today = dayKey(now)
  const weekEnd = dayKey(new Date(now.getTime() + 7 * 86_400_000))
  const bucketOf = (t: PersonalTodo): Bucket => (!t.due ? 'none' : t.due < today ? 'late' : t.due <= weekEnd ? 'week' : 'later')
  const lists = useMemo(() => [...new Set(list.map((t) => t.list).filter((x): x is string => Boolean(x)))].sort(), [list])
  const open = list.filter((t) => !t.done).sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'))
  const done = list.filter((t) => t.done).sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? ''))
  const counts = Object.fromEntries(BUCKETS.map((b) => [b.key, open.filter((t) => bucketOf(t) === b.key).length])) as Record<Bucket, number>

  async function send(body: Record<string, unknown>, optimistic: PersonalTodo[]) {
    const before = list
    setList(optimistic)
    setBusy(true); setError('')
    const r = await fetch('/api/admin/todos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ personal: true, ...body }) }).catch(() => null)
    setBusy(false)
    const data = r?.ok ? await r.json().catch(() => null) : null
    if (!data?.ok) { setList(before); setError(saveFailed(r?.status)); return false }
    setList(data.todos)
    return true
  }
  const tick = (t: PersonalTodo, v: boolean) => send({ op: 'tick', key: t._key, done: v }, list.map((x) => (x._key === t._key ? { ...x, done: v, doneAt: new Date().toISOString() } : x)))
  const save = (t: PersonalTodo, patch: Partial<Pick<PersonalTodo, 'text' | 'due' | 'list' | 'notes'>>) => {
    const next = { ...t, ...patch }
    const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined && v !== '')) as PersonalTodo
    return send({ op: 'edit', key: t._key, text: next.text, due: next.due ?? null, list: next.list ?? '', notes: next.notes ?? '' }, list.map((x) => (x._key === t._key ? clean : x)))
  }
  const remove = (t: PersonalTodo) => { if (selKey === t._key) setSelKey(null); return send({ op: 'remove', key: t._key }, list.filter((x) => x._key !== t._key)) }
  const sel = list.find((t) => t._key === selKey) ?? null

  const row = (t: PersonalTodo) => {
    const b = bucketOf(t)
    const label = !t.due ? '' : b === 'late' ? `${Math.max(1, Math.round((Date.parse(today) - Date.parse(t.due)) / 86_400_000))}d late` : t.due === today ? 'Today' : when(t.due)
    return (
      <li key={t._key} className={`ptd-row is-${t.done ? 'done' : b}${selKey === t._key ? ' is-sel' : ''}`}>
        <input type="checkbox" className="ptd-check" aria-label={`${t.done ? 'Not done' : 'Done'}: ${t.text}`} checked={Boolean(t.done)} disabled={readOnly || busy} onChange={(e) => tick(t, e.target.checked)} />
        <button type="button" className="ptd-open" onClick={() => setSelKey(selKey === t._key ? null : t._key)} aria-expanded={selKey === t._key} aria-controls="ptd-detail">
          <span className="ptd-text">{t.text}{t.notes && <span className="ptd-has-notes" title="Has notes" aria-label="has notes"> ¶</span>}</span>
          {t.list && view === 'date' && <span className="ptd-list" style={{ ['--ptd-c' as string]: colorFor(t.list, lists) }}>{t.list}</span>}
          {t.due && !t.done && <span className="ptd-due">{label}</span>}
        </button>
      </li>
    )
  }
  const section = (key: string, title: React.ReactNode, items: PersonalTodo[], tone?: string) => {
    if (!items.length) return null
    const all = openAll[key]
    const shown = all ? items : items.slice(0, SHOW)
    return (
      <section key={key} className={`ptd-sec${tone ? ` is-${tone}` : ''}`}>
        <h3 className="ptd-sec-h">{title}<span className="ptd-n">{items.length}</span></h3>
        <ul className="ptd-rows">{shown.map(row)}</ul>
        {items.length > SHOW && <button type="button" className="linklike small ptd-more" onClick={() => setOpenAll({ ...openAll, [key]: !all })}>{all ? 'Show fewer' : `Show all ${items.length}`}</button>}
      </section>
    )
  }

  const visible = only ? open.filter((t) => bucketOf(t) === only) : open
  return (
    <section className="p-card ptd" aria-labelledby="h-personal">
      <div className="a-card-head">
        <h2 id="h-personal" className="a-h2">Personal</h2>
        <span className="ptd-views" role="group" aria-label="Group by">
          <button type="button" aria-pressed={view === 'date'} onClick={() => setView('date')}>By date</button>
          <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>By list</button>
        </span>
      </div>

      <div className="ptd-tiles">
        {BUCKETS.map((b) => (
          <button key={b.key} type="button" className={`ptd-tile is-${b.key}`} aria-pressed={only === b.key} onClick={() => setOnly(only === b.key ? null : b.key)} title={b.hint}>
            <strong>{counts[b.key]}</strong>
            <span>{b.title}</span>
          </button>
        ))}
      </div>
      {only && <p className="small m0 ptd-filter">Showing {BUCKETS.find((b) => b.key === only)!.title.toLowerCase()} only · <button type="button" className="linklike small" onClick={() => setOnly(null)}>Show everything</button></p>}

      {!readOnly && (
        <form className="ptd-add" onSubmit={async (e) => { e.preventDefault(); const t = text.trim(); if (!t) return; if (await send({ op: 'add', text: t, due, list: listName }, [...list, { _key: `new-${Date.now()}`, text: t, due: due || undefined, list: listName || undefined }])) { setText(''); setDue('') } }}>
          <input id="ptd-new" aria-label="New to-do" className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a to-do…" maxLength={300} />
          <input id="ptd-due" aria-label="Due date (optional)" type="date" className="input ptd-date" value={due} onChange={(e) => setDue(e.target.value)} />
          <input id="ptd-listname" aria-label="List (optional)" className="input ptd-listin" list="ptd-lists" value={listName} onChange={(e) => setListName(e.target.value)} placeholder="List" maxLength={60} />
          <datalist id="ptd-lists">{lists.map((l) => <option key={l} value={l} />)}</datalist>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !text.trim()}>Add</button>
        </form>
      )}
      {error && <InlineError>{error}</InlineError>}

      {!open.length && <p className="small muted">Nothing open. Nice.</p>}
      <div className="ptd-secs">
        {view === 'date'
          ? BUCKETS.filter((b) => !only || b.key === only).map((b) => section(b.key, b.title, visible.filter((t) => bucketOf(t) === b.key), b.key))
          : [...lists, ''].map((l) => section(`l-${l}`, l ? <><span className="ptd-swatch" style={{ background: colorFor(l, lists) }} aria-hidden="true" />{l}</> : 'No list', visible.filter((t) => (t.list ?? '') === l)))}
      </div>

      {done.length > 0 && (
        <details className="ptd-done">
          <summary className="small">Done · {done.length}</summary>
          <ul className="ptd-rows">{done.slice(0, 30).map(row)}</ul>
        </details>
      )}
      {sel && slot && createPortal(
        <TaskDetail
          key={sel._key}
          t={sel}
          lists={lists}
          today={today}
          readOnly={readOnly}
          busy={busy}
          late={bucketOf(sel) === 'late' && !sel.done}
          onSave={(patch) => save(sel, patch)}
          onTick={(v) => tick(sel, v)}
          onRemove={() => remove(sel)}
          onClose={() => setSelKey(null)}
        />,
        slot,
      )}
    </section>
  )
}

/** The date on a row is a button: press it to pick a new date (or clear it in the picker). Undated rows show "+ Date" on hover. */
/** The side panel for one task: every field in one place, so the rows stay clean. */
function TaskDetail({ t, lists, today, readOnly, busy, late, onSave, onTick, onRemove, onClose }: {
  t: PersonalTodo; lists: string[]; today: string; readOnly?: boolean; busy: boolean; late: boolean
  onSave: (patch: Partial<Pick<PersonalTodo, 'text' | 'due' | 'list' | 'notes'>>) => Promise<boolean>
  onTick: (v: boolean) => void; onRemove: () => void; onClose: () => void
}) {
  const [text, setText] = useState(t.text)
  const [notes, setNotes] = useState(t.notes ?? '')
  const [listName, setListName] = useState(t.list ?? '')
  const [confirmDel, setConfirmDel] = useState(false)
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { commit(); onClose() } }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  const plus = (n: number) => dayKey(new Date(Date.parse(today + 'T12:00:00') + n * 86_400_000))
  const quick: [string, string][] = [['Today', today], ['Tomorrow', plus(1)], ['In 3 days', plus(3)], ['Next week', plus(7)], ['In 2 weeks', plus(14)]]
  // Saves on its own: when a field loses focus, when the panel closes, and when another task is opened.
  const latest = useRef({ text, notes, listName, t, onSave, readOnly })
  latest.current = { text, notes, listName, t, onSave, readOnly }
  const commit = () => {
    const c = latest.current
    if (c.readOnly) return
    const nt = c.text.trim(), nn = c.notes.trim(), nl = c.listName.trim()
    if (!nt) { setText(c.t.text); return }
    if (nt === c.t.text && nn === (c.t.notes ?? '') && nl === (c.t.list ?? '')) return
    latest.current.t = { ...c.t, text: nt, notes: nn || undefined, list: nl || undefined }
    void c.onSave({ text: nt, list: nl || undefined, notes: nn || undefined })
  }
  useEffect(() => () => commit(), []) // eslint-disable-line react-hooks/exhaustive-deps
  const lateBy = t.due && late ? Math.max(1, Math.round((Date.parse(today) - Date.parse(t.due)) / 86_400_000)) : 0
  const dis = readOnly || busy
  return (
    <section id="ptd-detail" className="p-card ptd-detail" aria-labelledby="h-ptd-detail">
      <div className="a-card-head">
        <h2 id="h-ptd-detail" className="a-h2">Task details</h2>
        <button type="button" className="ptd-x" onClick={() => { commit(); onClose() }} aria-label="Close" title="Close (Esc)">×</button>
      </div>
      <label className="ptd-done-toggle">
        <input type="checkbox" checked={Boolean(t.done)} disabled={dis} onChange={(e) => onTick(e.target.checked)} />
        <span>{t.done ? 'Done' : 'Mark done'}</span>
      </label>
      <label className="ptd-field">
        <span className="ptd-label">Task</span>
        <textarea className="input ptd-title-in" rows={2} value={text} maxLength={300} disabled={dis} onChange={(e) => setText(e.target.value)} onBlur={commit} />
      </label>

      <div className="ptd-field">
        <span className="ptd-label">Deadline</span>
        {late && <p className="ptd-late-note">{lateBy} {lateBy === 1 ? 'day' : 'days'} late. Pick a new deadline:</p>}
        <div className="ptd-quick">
          {quick.map(([l, d]) => (
            <button key={l} type="button" className={`ptd-chipbtn${t.due === d ? ' is-on' : ''}`} disabled={dis} onClick={() => onSave({ text: text.trim() || t.text, notes: notes.trim() || undefined, list: listName.trim() || undefined, due: d })}>{l}</button>
          ))}
        </div>
        <div className="ptd-date-row">
          <input type="date" className="input" aria-label="Deadline" value={t.due ?? ''} disabled={dis} onChange={(e) => onSave({ text: text.trim() || t.text, notes: notes.trim() || undefined, list: listName.trim() || undefined, due: e.target.value || undefined })} />
          {t.due && <button type="button" className="linklike small" disabled={dis} onClick={() => onSave({ text: text.trim() || t.text, notes: notes.trim() || undefined, list: listName.trim() || undefined, due: undefined })}>No date</button>}
        </div>
      </div>

      <label className="ptd-field">
        <span className="ptd-label">List</span>
        <input className="input" list="ptd-lists-detail" value={listName} maxLength={60} disabled={dis} onChange={(e) => setListName(e.target.value)} onBlur={commit} placeholder="No list" />
        <datalist id="ptd-lists-detail">{lists.map((l) => <option key={l} value={l} />)}</datalist>
      </label>

      <label className="ptd-field">
        <span className="ptd-label">Notes</span>
        <textarea className="input" rows={5} value={notes} maxLength={4000} disabled={dis} onChange={(e) => setNotes(e.target.value)} onBlur={commit} placeholder="Details, links, who to call…" />
      </label>

      {!readOnly && (
        <div className="ptd-detail-actions">
          <span className="small muted">{busy ? 'Saving…' : 'Changes save on their own'}</span>
          {confirmDel ? (
            <span className="ptd-del-confirm">Delete this task? <button type="button" className="linklike small mx-bad" onClick={onRemove}>Yes, delete</button> <button type="button" className="linklike small" onClick={() => setConfirmDel(false)}>Keep</button></span>
          ) : (
            <button type="button" className="linklike small mx-bad" onClick={() => setConfirmDel(true)}>Delete</button>
          )}
        </div>
      )}
      {t.source && <p className="small muted m0">Copied in from {t.source === 'ticktick' ? 'TickTick' : t.source}.</p>}
    </section>
  )
}
