import { randomBytes } from 'node:crypto'
import { adminFromRequest } from '@/admin/auth'
import { adminSampleMode } from '@/admin/config'
import { draftRecap } from '@/admin/ai-draft'
import { getProject, setOffice } from '@/admin/data'
import type { CallRecap } from '@/admin/types'
import { json } from '@/portal/http'

export const runtime = 'nodejs'
export const maxDuration = 60

/**
 * Call recaps on a project. { projectId, op: 'draft', notes } asks Claude for a first version (nothing saved);
 * 'save' { recap } adds or updates one; 'publish' { key, published } shows or hides it on the client's project page;
 * 'remove' { key }. Answers with the saved list.
 */
export async function POST(req: Request) {
  const admin = await adminFromRequest(req)
  if (!admin) return json({ ok: false, error: 'signed-out' }, 401)
  const body = await req.json().catch(() => ({}))
  const p = await getProject(String(body.projectId ?? ''))
  if (!p) return json({ ok: false, error: 'not-found' }, 404)
  if (body.op === 'draft') {
    const notes = String(body.notes ?? '').trim().slice(0, 60_000)
    if (!notes) return json({ ok: false, error: 'empty', message: 'Paste the call notes first.' }, 400)
    if (adminSampleMode()) return json({ ok: true, title: 'Call recap: planning the shoot', body: 'What we talked about\n- How the film should feel and who should be in it\n\nWhat we agreed\n- Start with the people who know the story best\n\nNext steps\n- Breaking Ice: send a shoot plan\n- Client: share a list of people to talk to' })
    const d = await draftRecap(notes, { client: p.client.organizationName, project: p.title })
    return d.ok ? json(d) : json({ ok: false, message: d.message }, d.status)
  }
  let list: CallRecap[] = [...(p.office.recaps ?? [])]
  const key = String(body.key ?? '')
  const now = new Date().toISOString()
  switch (body.op) {
    case 'save': {
      const r = body.recap ?? {}
      const title = String(r.title ?? '').trim().slice(0, 140)
      const text = String(r.body ?? '').trim().slice(0, 6000)
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(r.date ?? '')) ? String(r.date) : now.slice(0, 10)
      if (!title || !text) return json({ ok: false, error: 'empty' }, 400)
      const existing = list.find((x) => x._key === r._key)
      if (existing) list = list.map((x) => (x._key === r._key ? { ...x, title, body: text, date } : x))
      else list.push({ _key: randomBytes(6).toString('hex'), title, body: text, date, at: now, ...(r.drafted ? { drafted: true } : {}) })
      break
    }
    case 'publish':
      list = list.map((x) => (x._key === key ? { ...x, published: Boolean(body.published), publishedAt: body.published ? now : undefined } : x))
      break
    case 'remove':
      list = list.filter((x) => x._key !== key)
      break
    default:
      return json({ ok: false, error: 'op' }, 400)
  }
  list.sort((a, b) => b.date.localeCompare(a.date))
  await setOffice(p._id, { recaps: list })
  return json({ ok: true, recaps: list })
}
