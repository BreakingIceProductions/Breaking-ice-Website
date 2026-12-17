import { getProject, setOffice } from '@/admin/data'
import { json, limited, projectAccess, sameOrigin, whoIs } from '@/portal/http'

export const runtime = 'nodejs'

/** { project: slug, key, done }: the client ticks one of the project's to-dos on or off. Adding and editing stay with Josh. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ ok: false }, 403)
  const body = await req.json().catch(() => ({}))
  const a = await projectAccess(typeof body.project === 'string' ? body.project : null)
  if (!a) return json({ ok: false }, 404)
  if (a.session.guest || a.session.preview) return json({ ok: false, error: 'view-only' }, 403)
  if (a.session.demo) return json({ ok: true })
  if (limited(`todo:${a.session.email}`, 120, 60 * 60_000)) return json({ ok: false, error: 'too-many' }, 429)
  const p = await getProject(a.project._id)
  const list = p?.office.todos ?? []
  if (!list.some((t) => t._key === body.key)) return json({ ok: false }, 404)
  const at = new Date().toISOString()
  const who = whoIs(a)
  const next = list.map((t) => (t._key === body.key ? (body.done ? { ...t, done: true, doneAt: at, doneBy: who } : { _key: t._key, text: t.text, at: t.at }) : t))
  await setOffice(a.project._id, { todos: next })
  return json({ ok: true })
}
