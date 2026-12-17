'use client'

import { useState } from 'react'
import type { Todo } from '../types'
import { InlineError, saveFailed } from './confirm'

const when = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' }) : '')

/** The project's to-do list on the To-do tab. The client sees the same list on their project page; you both tick items off. */
export function Todos({ projectId, initial, readOnly }: { projectId: string; initial: Todo[]; readOnly?: boolean }) {
  const [list, setList] = useState(initial)
  const [text, setText] = useState('')
  const [editing, setEditing] = useState<{ key: string; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function send(body: Record<string, unknown>, optimistic?: Todo[]) {
    const before = list
    if (optimistic) setList(optimistic)
    setBusy(true)
    setError('')
    const r = await fetch('/api/admin/todos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, ...body }) }).catch(() => null)
    setBusy(false)
    const data = r?.ok ? await r.json().catch(() => null) : null
    if (!data?.ok) {
      setList(before)
      setError(saveFailed(r?.status))
      return false
    }
    if (Array.isArray(data.todos)) setList(data.todos)
    return true
  }

  async function add(e: React.FormEvent) {
    e.preventDefault()
    const t = text.trim()
    if (!t) return
    if (await send({ op: 'add', text: t }, [...list, { _key: `new-${Date.now()}`, text: t }])) setText('')
  }

  const open = list.filter((t) => !t.done)
  const done = list.filter((t) => t.done)

  return (
    <section className="p-card pj-narrow" aria-labelledby="h-todos">
      <div className="a-card-head">
        <h2 id="h-todos" className="a-h2">To-dos</h2>
        {list.length > 0 && <span className="sa-chip">{done.length} of {list.length} done</span>}
      </div>
      <p className="small muted m0">Your client sees these on their project page. You add, edit and delete; you both tick them off.</p>
      {error && <InlineError>{error}</InlineError>}
      {!list.length && <p className="small muted">No to-dos yet. Add the first one below.</p>}
      <ul className="tdo-list">
        {[...open, ...done].map((t) => (
          <li key={t._key} className={`tdo-item${t.done ? ' is-done' : ''}`}>
            {editing?.key === t._key ? (
              <form className="tdo-edit" onSubmit={async (e) => { e.preventDefault(); if (await send({ op: 'edit', key: t._key, text: editing.text }, list.map((x) => (x._key === t._key ? { ...x, text: editing.text } : x)))) setEditing(null) }}>
                <label className="sr-only" htmlFor={`td-${t._key}`}>Edit to-do</label>
                <input id={`td-${t._key}`} className="input" value={editing.text} onChange={(e) => setEditing({ key: t._key, text: e.target.value })} autoFocus maxLength={300} />
                <button type="submit" className="btn btn-secondary btn-sm" disabled={busy || !editing.text.trim()}>Save</button>
                <button type="button" className="linklike small" onClick={() => setEditing(null)}>Cancel</button>
              </form>
            ) : (
              <>
                <label className="a-plan-item pj-check">
                  <input type="checkbox" checked={Boolean(t.done)} disabled={readOnly || busy}
                    onChange={(e) => send({ op: 'tick', key: t._key, done: e.target.checked }, list.map((x) => (x._key === t._key ? { ...x, done: e.target.checked, doneAt: new Date().toISOString(), doneBy: 'Breaking Ice' } : x)))} />
                  <span>{t.text}</span>
                </label>
                {t.done && t.doneBy && <span className="small muted tdo-by">{t.doneBy}{t.doneAt ? ` · ${when(t.doneAt)}` : ''}</span>}
                {!readOnly && (
                  <span className="tdo-actions">
                    <button type="button" className="linklike small" onClick={() => setEditing({ key: t._key, text: t.text })}>Edit<span className="sr-only"> {t.text}</span></button>
                    <button type="button" className="linklike small" onClick={() => send({ op: 'remove', key: t._key }, list.filter((x) => x._key !== t._key))}>Delete<span className="sr-only"> {t.text}</span></button>
                  </span>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      {!readOnly && (
        <form className="tdo-add" onSubmit={add}>
          <label className="sr-only" htmlFor="td-new">New to-do</label>
          <input id="td-new" className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a to-do, like “Send the logo files”" maxLength={300} />
          <button type="submit" className="btn btn-secondary btn-sm" disabled={busy || !text.trim()}>Add</button>
        </form>
      )}
    </section>
  )
}
