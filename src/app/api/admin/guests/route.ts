import { adminFromRequest } from '@/admin/auth'
import { addDay, isDay, zonedToUtc } from '@/admin/cal-core'
import { adminEnv } from '@/admin/config'
import { listProjects } from '@/admin/data'
import { addGuest, listGuests, removeGuest, updateContractor } from '@/admin/guests'
import { isSalesStage } from '@/admin/lead'
import { normEmail } from '@/portal/auth'
import { json } from '@/portal/http'

export const runtime = 'nodejs'

const DAYS = [1, 3, 7, 14, 30, 90]
const MAX_DAYS = 400

/**
 * { action: 'add', email, name, days, role?, projectIds?, until? }, { action: 'projects', key, projectIds, until? } or { action: 'remove', key }.
 * role 'contractor' needs projectIds (booked, live projects); until is an end date (YYYY-MM-DD) and wins over days.
 * Only a full sign-in gets here: view-only guests and contractors are refused before this runs.
 */
export async function POST(req: Request) {
  const admin = await adminFromRequest(req)
  if (!admin || admin.viewOnly || admin.contractor) return json({ ok: false, error: 'signed-out' }, 401)
  const body = await req.json().catch(() => ({}))
  if (admin.sample) return json({ ok: true, sample: true })
  if (body.action === 'remove') {
    await removeGuest(String(body.key ?? ''))
    return json({ ok: true })
  }

  // An end date is the end of that day in Mountain time.
  let until: string | undefined
  if (body.until !== undefined && body.until !== null && body.until !== '') {
    if (!isDay(body.until)) return json({ ok: false, message: 'That end date doesn’t look right.' }, 400)
    const end = zonedToUtc(addDay(body.until, 1))
    if (end <= Date.now()) return json({ ok: false, message: 'Pick an end date after today.' }, 400)
    if (end > Date.now() + MAX_DAYS * 86_400_000) return json({ ok: false, message: 'Pick an end date within a year.' }, 400)
    until = new Date(end).toISOString()
  }

  /** The ids asked for, if every one is a real booked project (or, when editing, one they already had). */
  async function checkProjects(raw: unknown, keep: string[] = []) {
    if (!Array.isArray(raw) || raw.length > 100 || raw.some((x) => typeof x !== 'string')) return null
    const ids = [...new Set(raw as string[])]
    const projects = await listProjects()
    const open = new Set(projects.filter((p) => !p.archived && !isSalesStage(p.pipelineStage)).map((p) => p._id))
    const real = new Set(projects.map((p) => p._id))
    return ids.every((id) => open.has(id) || (keep.includes(id) && real.has(id))) ? ids : null
  }

  if (body.action === 'projects') {
    const key = String(body.key ?? '')
    const g = (await listGuests()).find((x) => x._key === key)
    if (!g || g.role !== 'contractor') return json({ ok: false, message: 'That contractor isn’t on the list any more.' }, 404)
    const projectIds = await checkProjects(body.projectIds, g.projectIds ?? [])
    if (!projectIds) return json({ ok: false, message: 'One of those projects can’t be picked. Reload and try again.' }, 400)
    if (!projectIds.length) return json({ ok: false, message: 'Pick at least one project, or remove them.' }, 400)
    await updateContractor(key, { projectIds, until })
    return json({ ok: true })
  }

  const email = normEmail(String(body.email ?? '')).slice(0, 200)
  const days = Number(body.days)
  const contractor = body.role === 'contractor'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ ok: false, message: 'That email doesn’t look right.' }, 400)
  if (adminEnv.emails.includes(email)) return json({ ok: false, message: 'That address already has full access.' }, 400)
  if (contractor && adminEnv.viewers.includes(email)) return json({ ok: false, message: 'That address is a view-only guest set in Vercel.' }, 400)
  if (!until && !DAYS.includes(days)) return json({ ok: false, message: 'Pick how long they get.' }, 400)
  let projectIds: string[] | undefined
  if (contractor) {
    projectIds = (await checkProjects(body.projectIds)) ?? undefined
    if (!projectIds) return json({ ok: false, message: 'One of those projects can’t be picked. Reload and try again.' }, 400)
    if (!projectIds.length) return json({ ok: false, message: 'Pick at least one project.' }, 400)
  }
  await addGuest(email, String(body.name ?? '').trim().slice(0, 80), days, { ...(contractor && { role: 'contractor' as const, projectIds }), until })
  return json({ ok: true })
}
