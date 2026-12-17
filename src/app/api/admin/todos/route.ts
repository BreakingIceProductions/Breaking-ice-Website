import { randomBytes } from 'node:crypto'
import { adminFromRequest } from '@/admin/auth'
import { getPersonalTodos, getProject, setOffice, setPersonalTodos } from '@/admin/data'
import type { PersonalTodo, Todo } from '@/admin/types'
import { json } from '@/portal/http'

export const runtime = 'nodejs'

/**
 * The project's to-do list. { projectId, op: 'add', text } | { op: 'edit', key, text } | { op: 'tick', key, done } |
 * { op: 'remove', key }. Answers with the whole list as saved, so the page can show it.
 */
export async function POST(req: Request) {
  const admin = await adminFromRequest(req)
  if (!admin) return json({ ok: false, error: 'signed-out' }, 401)
  const body = await req.json().catch(() => ({}))
  const personal = body.personal === true
  const p = personal ? null : await getProject(String(body.projectId ?? ''))
  if (!personal && !p) return json({ ok: false, error: 'not-found' }, 404)
  const due = /^\d{4}-\d{2}-\d{2}$/.test(String(body.due ?? '')) ? String(body.due) : undefined
  const listName = String(body.list ?? '').trim().slice(0, 60) || undefined
  const text = String(body.text ?? '').trim().slice(0, 300)
  const key = String(body.key ?? '')
  let list: PersonalTodo[] = personal ? await getPersonalTodos() : [...((p?.office.todos ?? []) as Todo[])]
  const at = new Date().toISOString()
  switch (body.op) {
    case 'add':
      if (!text) return json({ ok: false, error: 'empty' }, 400)
      list.push({ _key: randomBytes(6).toString('hex'), text, at, ...(personal && due ? { due } : {}), ...(personal && listName ? { list: listName } : {}) })
      break
    case 'edit': {
      if (!text) return json({ ok: false, error: 'empty' }, 400)
      const notes = String(body.notes ?? '').trim().slice(0, 4000) || undefined
      const drop = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T
      list = list.map((t) => (t._key === key ? drop({
        ...t,
        text,
        ...(personal && 'due' in body ? { due } : {}),
        ...(personal && 'list' in body ? { list: listName } : {}),
        ...(personal && 'notes' in body ? { notes } : {}),
      }) : t))
      break
    }
    case 'tick':
      list = list.map((t) => (t._key === key ? (body.done ? { ...t, done: true, doneAt: at, doneBy: 'Breaking Ice' } : (({ done: _d, doneAt: _a, doneBy: _b, ...rest }) => rest)(t)) : t))
      break
    case 'remove':
      list = list.filter((t) => t._key !== key)
      break
    default:
      return json({ ok: false, error: 'op' }, 400)
  }
  if (personal) await setPersonalTodos(list)
  else await setOffice(p!._id, { todos: list as Todo[] })
  return json({ ok: true, todos: list })
}
