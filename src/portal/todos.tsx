'use client'

import { useState } from 'react'

type Todo = { _key: string; text: string; done?: boolean; doneBy?: string }

/** The project's to-dos on the client's page. They can tick items off; Breaking Ice adds and edits them. */
export function PortalTodos({ project, initial, readOnly }: { project: string; initial: Todo[]; readOnly?: boolean }) {
  const [list, setList] = useState(initial)
  const [error, setError] = useState('')
  if (!list.length) return null
  async function tick(t: Todo, done: boolean) {
    const before = list
    setList((l) => l.map((x) => (x._key === t._key ? { ...x, done } : x)))
    setError('')
    const r = await fetch('/api/portal/todo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project, key: t._key, done }) }).catch(() => null)
    if (!r?.ok) { setList(before); setError('That didn’t save. Check your connection and try again.') }
  }
  const done = list.filter((t) => t.done).length
  return (
    <section className="p-card" aria-labelledby="todo-h">
      <h2 id="todo-h" className="p-label">To-dos <span className="muted small">· {done} of {list.length} done</span></h2>
      <ul className="stack" style={{ gap: 'var(--space-2)', margin: 0, padding: 0, listStyle: 'none' }}>
        {list.map((t) => (
          <li key={t._key}>
            <label style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'baseline' }}>
              <input type="checkbox" checked={Boolean(t.done)} disabled={readOnly} onChange={(e) => tick(t, e.target.checked)} />
              <span style={t.done ? { textDecoration: 'line-through', opacity: 0.6 } : undefined}>{t.text}</span>
            </label>
          </li>
        ))}
      </ul>
      {error && <p className="small" role="alert" style={{ margin: 0 }}>{error}</p>}
    </section>
  )
}
