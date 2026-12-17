import { randomBytes } from 'node:crypto'
import { adminFromRequest } from '@/admin/auth'
import { getProject, setOffice } from '@/admin/data'
import type { RightsItem } from '@/admin/types'
import { json } from '@/portal/http'

export const runtime = 'nodejs'
const KINDS = ['music', 'stock', 'talent', 'location', 'other'] as const

/** Rights and licenses on a project: { projectId, op: 'add', item, kind, where?, expires?, link?, note? } | { op: 'remove', key }. */
export async function POST(req: Request) {
  const admin = await adminFromRequest(req)
  if (!admin) return json({ ok: false, error: 'signed-out' }, 401)
  const body = await req.json().catch(() => ({}))
  const p = await getProject(String(body.projectId ?? ''))
  if (!p) return json({ ok: false, error: 'not-found' }, 404)
  let list: RightsItem[] = [...(p.office.rights ?? [])]
  const s = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n) || undefined
  if (body.op === 'add') {
    const item = s(body.item, 200)
    if (!item) return json({ ok: false, error: 'empty' }, 400)
    const kind = (KINDS as readonly string[]).includes(body.kind) ? body.kind : 'other'
    const expires = /^\d{4}-\d{2}-\d{2}$/.test(String(body.expires ?? '')) ? String(body.expires) : undefined
    const link = /^https:\/\//.test(String(body.link ?? '')) ? s(body.link, 500) : undefined
    list.push({ _key: randomBytes(6).toString('hex'), item, kind, where: s(body.where, 200), expires, link, note: s(body.note, 300), at: new Date().toISOString() })
  } else if (body.op === 'remove') {
    list = list.filter((x) => x._key !== String(body.key ?? ''))
  } else return json({ ok: false, error: 'op' }, 400)
  await setOffice(p._id, { rights: list })
  return json({ ok: true, rights: list })
}
