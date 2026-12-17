'use client'

import { useMemo, useRef, useState } from 'react'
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
  const redate = (t: PersonalTodo, d: string) => {
    if ((t.due ?? '') === d) return
    send({ op: 'edit', key: t._key, text: t.text, due: d || null }, list.map((x) => (x._key === t._key ? (d ? { ...x, due: d } : (({ due: _d, ...rest }) => rest)(x)) : x)))
  }
  const remove = (t: PersonalTodo) => send({ op: 'remove', key: t._key }, list.filter((x) => x._key !== t._key))

  const row = (t: PersonalTodo) => {
    const b = bucketOf(t)
    return (
      <li key={t._key} className={`ptd-row is-${t.done ? 'done' : b}`}>
        <input type="checkbox" className="ptd-check" aria-label={`${t.done ? 'Not done' : 'Done'}: ${t.text}`} checked={Boolean(t.done)} disabled={readOnly || busy} onChange={(e) => tick(t, e.target.checked)} />
        <span className="ptd-text">{t.text}</span>
        {t.list && view === 'date' && <span className="ptd-list" style={{ ['--ptd-c' as string]: colorFor(t.list, lists) }}>{t.list}</span>}
        {!t.done && (
          <DueChip
            due={t.due}
            label={!t.due ? '' : b === 'late' ? `${Math.max(1, Math.round((Date.parse(today) - Date.parse(t.due)) / 86_400_000))}d late` : t.due === today ? 'Today' : when(t.due)}
            late={b === 'late'}
            today={today}
            disabled={readOnly || busy}
            onPick={(d) => redate(t, d)}
          />
        )}
        {!readOnly && <button type="button" className="ptd-del" disabled={busy} onClick={() => remove(t)} aria-label={`Delete ${t.text}`} title="Delete">×</button>}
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
    </section>
  )
}

/** The date on a row is a button: press it to pick a new date (or clear it in the picker). Undated rows show "+ Date" on hover. */
function DueChip({ due, label, late, today, disabled, onPick }: { due?: string; label: string; late?: boolean; today: string; disabled?: boolean; onPick: (d: string) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const [menu, setMenu] = useState(false)
  const open = () => {
    const el = ref.current
    if (!el) return
    try { el.showPicker() } catch { el.focus(); el.click() }
  }
  const plus = (n: number) => dayKey(new Date(Date.parse(today + 'T12:00:00') + n * 86_400_000))
  const quick: [string, string][] = [['Today', today], ['Tomorrow', plus(1)], ['In 3 days', plus(3)], ['Next week', plus(7)]]
  return (
    <span className={`ptd-due-wrap${due ? '' : ' is-empty'}`}>
      <button type="button" className="ptd-due" disabled={disabled} onClick={open} title={due ? 'Change the date' : 'Add a date'} aria-label={due ? `Date ${label}. Change it` : 'Add a date'}>
        {due ? label : '+ Date'}
      </button>
      {late && (
        <button type="button" className="ptd-renew" disabled={disabled} onClick={() => setMenu((m) => !m)} aria-expanded={menu} title="Set a new deadline" aria-label="Set a new deadline">↻</button>
      )}
      {menu && (
        <span className="ptd-renew-menu" role="menu" onMouseLeave={() => setMenu(false)}>
          {quick.map(([l, d]) => (
            <button key={l} type="button" role="menuitem" onClick={() => { setMenu(false); onPick(d) }}>{l}</button>
          ))}
          <button type="button" role="menuitem" onClick={() => { setMenu(false); open() }}>Pick a date…</button>
        </span>
      )}
      <input ref={ref} type="date" tabIndex={-1} aria-hidden="true" className="ptd-due-input" value={due ?? ''} onChange={(e) => onPick(e.target.value)} />
    </span>
  )
}
