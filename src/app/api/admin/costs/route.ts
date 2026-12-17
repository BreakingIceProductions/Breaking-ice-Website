import { randomBytes } from 'node:crypto'
import { adminFromRequest } from '@/admin/auth'
import { getProject, setOffice } from '@/admin/data'
import { json } from '@/portal/http'

export const runtime = 'nodejs'

const KINDS = ['crew', 'rentals', 'travel', 'music', 'other']

/** { projectId, op: 'add', label, kind, amount } | { projectId, op: 'remove', key }. Answers with the list as saved. */
export async function POST(req: Request) {
  const admin = await adminFromRequest(req)
  if (!admin) return json({ ok: false, error: 'signed-out' }, 401)
  const body = await req.json().catch(() => ({}))
  const p = await getProject(String(body.projectId ?? ''))
  if (!p) return json({ ok: false, error: 'not-found' }, 404)
  let list = [...(p.office.costs ?? [])]
  if (body.op === 'add') {
    const label = String(body.label ?? '').trim().slice(0, 160)
    const amount = Math.round(Number(body.amount) * 100) / 100
    if (!label || !Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) return json({ ok: false, error: 'invalid' }, 400)
    const kind = KINDS.includes(body.kind) ? body.kind : 'other'
    list.push({ _key: randomBytes(6).toString('hex'), label, kind, amount, at: new Date().toISOString() })
  } else if (body.op === 'remove') {
    list = list.filter((c) => c._key !== body.key)
  } else return json({ ok: false, error: 'op' }, 400)
  await setOffice(p._id, { costs: list })
  return json({ ok: true, costs: list })
}
