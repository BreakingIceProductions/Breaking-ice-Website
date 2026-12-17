import { randomBytes } from 'node:crypto'
import { adminFromRequest } from '@/admin/auth'
import { getProject, setOffice } from '@/admin/data'
import { json } from '@/portal/http'

export const runtime = 'nodejs'

const k = () => randomBytes(6).toString('hex')

/**
 * Time on a project. { projectId, op: 'start' } starts the timer; 'stop' logs the time since it started;
 * 'add' with minutes (and an optional note) logs time by hand; 'remove' with key deletes an entry.
 * Answers with the entries and the running timer as saved.
 */
export async function POST(req: Request) {
  const admin = await adminFromRequest(req)
  if (!admin) return json({ ok: false, error: 'signed-out' }, 401)
  const body = await req.json().catch(() => ({}))
  const p = await getProject(String(body.projectId ?? ''))
  if (!p) return json({ ok: false, error: 'not-found' }, 404)
  let time = [...(p.office.time ?? [])]
  let timerStart: string | undefined = p.office.timerStart
  const now = new Date()
  switch (body.op) {
    case 'start':
      timerStart = timerStart ?? now.toISOString()
      break
    case 'stop': {
      if (!timerStart) break
      const minutes = Math.max(1, Math.round((now.getTime() - Date.parse(timerStart)) / 60_000))
      time.push({ _key: k(), minutes: Math.min(minutes, 24 * 60), at: now.toISOString(), start: timerStart, note: String(body.note ?? '').trim().slice(0, 200) || undefined })
      timerStart = undefined
      break
    }
    case 'add': {
      const minutes = Math.round(Number(body.minutes))
      if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 24 * 60) return json({ ok: false, error: 'invalid' }, 400)
      time.push({ _key: k(), minutes, at: now.toISOString(), note: String(body.note ?? '').trim().slice(0, 200) || undefined })
      break
    }
    case 'remove':
      time = time.filter((t) => t._key !== body.key)
      break
    default:
      return json({ ok: false, error: 'op' }, 400)
  }
  // An unset timer is stored as null so the field clears.
  await setOffice(p._id, { time, timerStart: (timerStart ?? null) as unknown as string })
  return json({ ok: true, time, timerStart: timerStart ?? null })
}
