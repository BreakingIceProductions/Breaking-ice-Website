import { adminFromRequest, crewCan, logCrew } from '@/admin/auth'
import { getProject, setOffice } from '@/admin/data'
import { json } from '@/portal/http'

export const runtime = 'nodejs'

/**
 * { projectId, key, done } from the My projects page: ticks one step of the editor's brief on or off.
 * Contractors may tick steps on their own projects only; the step must be one in the brief.
 */
export async function POST(req: Request) {
  const admin = await adminFromRequest(req, { crew: true })
  if (!admin) return json({ ok: false, error: 'signed-out' }, 401)
  if (admin.viewOnly) return json({ ok: false, error: 'not-allowed' }, 403)
  const body = await req.json().catch(() => ({}))
  const projectId = String(body.projectId ?? '')
  const key = String(body.key ?? '').slice(0, 60)
  if (!crewCan(admin, projectId)) return json({ ok: false, error: 'not-found' }, 404)
  const p = await getProject(projectId)
  if (!p || !(p.crewBrief?.steps ?? []).some((st) => st._key === key)) return json({ ok: false, error: 'not-found' }, 404)
  if (!admin.sample) {
    const rest = (p.office.crewDone ?? []).filter((k) => k !== key)
    await setOffice(p._id, { crewDone: body.done ? [...rest, key] : rest })
    logCrew(admin, `${body.done ? 'ticked' : 'unticked'} brief step ${key} on ${p._id}`)
  }
  return json({ ok: true })
}
