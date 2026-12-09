import { normEmail, startSession } from '@/portal/auth'
import { portalReady } from '@/portal/config'
import { countSignInAttempt, findClientsByEmail } from '@/portal/data'
import { ipOf, json, limited, sameOrigin } from '@/portal/http'
import { setPasswordPath, verifyPassword } from '@/portal/passwords'

export const runtime = 'nodejs'

/**
 * Email + password. Every failure gives the same answer ("wrong"), whether the address
 * isn't a client, has no password, or the password doesn't match, so it can't be used
 * to find out who our clients are or who has set a password.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ ok: false }, 403)
  const body = await req.json().catch(() => ({}))
  const email = normEmail(String(body.email ?? '')).slice(0, 200)
  const password = String(body.password ?? '')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password) return json({ ok: false, error: 'wrong' }, 400)
  if (limited(`pw-ip:${ipOf(req)}`, 15, 15 * 60_000) || limited(`pw-em:${email}`, 8, 15 * 60_000)) return json({ ok: false, error: 'too-many' }, 429)
  if (!portalReady()) return json({ ok: false, error: 'not-configured' }, 503)
  // Shared hourly cap per address (with the emailed code), counted before checking, across every server instance.
  if (!(await countSignInAttempt(email))) return json({ ok: false, error: 'too-many' }, 429)

  const r = await verifyPassword(email, password)
  // A right password for someone no longer on a contact list still gets nowhere.
  if (!r.ok || !(await findClientsByEmail(email)).length) return json({ ok: false, error: 'wrong' }, 400)
  const next = typeof body.next === 'string' && body.next.startsWith('/portal') ? body.next : '/portal'
  if (r.temporary) {
    // A temporary password only gets them as far as choosing their own.
    await startSession(email, false, 'temporary')
    return json({ ok: true, next: setPasswordPath(next) })
  }
  await startSession(email, false, 'password')
  return json({ ok: true, next })
}
