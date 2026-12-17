import { randomBytes } from 'node:crypto'
import { adminFromRequest } from '@/admin/auth'
import { getProject, setOffice } from '@/admin/data'
import type { Todo } from '@/admin/types'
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
  const p = await getProject(String(body.projectId ?? ''))
  if (!p) return json({ ok: false, error: 'not-found' }, 404)
  const text = String(body.text ?? '').trim().slice(0, 300)
  const key = String(body.key ?? '')
  let list: Todo[] = [...(p.office.todos ?? [])]
  const at = new Date().toISOString()
  switch (body.op) {
    case 'add':
      if (!text) return json({ ok: false, error: 'empty' }, 400)
      list.push({ _key: randomBytes(6).toString('hex'), text, at })
      break
    case 'edit':
      if (!text) return json({ ok: false, error: 'empty' }, 400)
      list = list.map((t) => (t._key === key ? { ...t, text } : t))
      break
    case 'tick':
      list = list.map((t) => (t._key === key ? (body.done ? { ...t, done: true, doneAt: at, doneBy: 'Breaking Ice' } : { _key: t._key, text: t.text, at: t.at }) : t))
      break
    case 'remove':
      list = list.filter((t) => t._key !== key)
      break
    default:
      return json({ ok: false, error: 'op' }, 400)
  }
  await setOffice(p._id, { todos: list })
  return json({ ok: true, todos: list })
}
