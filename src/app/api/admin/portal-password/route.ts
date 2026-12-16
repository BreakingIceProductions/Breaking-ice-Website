import { adminFromRequest } from '@/admin/auth'
import { normEmail } from '@/portal/auth'
import { portalReady } from '@/portal/config'
import { findClientsByEmail } from '@/portal/data'
import { json } from '@/portal/http'
import { conventionPassword, PASSWORD_MAX, passwordProblem, passwordStatus, removePassword, setPassword, setTemporaryPassword, TEMPORARY_DAYS, TEMPORARY_MIN } from '@/portal/passwords'

export const runtime = 'nodejs'

/**
 * A client contact's portal password, from the back office.
 *  GET    ?email=…  → whether they have one (never the password itself), and the suggested temporary one
 *  POST   { email, password } → that password, chosen by Josh, set as theirs (it doesn't expire; they can change it in their account).
 *  POST   { email, temporary? } → a temporary password for Josh to give them himself: the one he
 *                     typed, or organization + year + "!" (shown once).
 *                     It replaces whatever they had; they choose their own the first time they use it.
 *  DELETE { email } → no password; they sign in by email until they set one.
 */
async function target(req: Request, email: string) {
  const admin = await adminFromRequest(req)
  if (!admin) return { error: json({ ok: false, error: 'signed-out' }, 401) }
  const e = normEmail(email).slice(0, 200)
  if (!e) return { error: json({ ok: false, error: 'invalid', message: 'This person has no email.' }, 400) }
  if (admin.sample) return { admin, email: e, sample: true, org: 'Sample Company' }
  if (!portalReady()) return { error: json({ ok: false, error: 'not-configured', message: 'The portal isn’t set up yet.' }, 503) }
  const clients = await findClientsByEmail(e)
  if (!clients.length)
    return { error: json({ ok: false, error: 'not-contact', message: 'That email isn’t a contact on any client, so a password wouldn’t let them in.' }, 400) }
  return { admin, email: e, sample: false, org: clients[0].organizationName ?? '' }
}

export async function GET(req: Request) {
  const t = await target(req, new URL(req.url).searchParams.get('email') ?? '')
  if ('error' in t) return t.error
  if (t.sample) return json({ ok: true, status: { state: 'none' }, suggested: conventionPassword(t.org) })
  return json({ ok: true, status: await passwordStatus(t.email), suggested: conventionPassword(t.org) })
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}))
  const t = await target(req, String(body.email ?? ''))
  if ('error' in t) return t.error
  if (typeof body.password === 'string' && body.password) {
    const problem = passwordProblem(body.password, t.email)
    if (problem) return json({ ok: false, error: 'weak', message: problem }, 400)
    if (!t.sample) await setPassword(t.email, body.password)
    console.info('[admin] portal password chosen by the back office', { by: t.admin.email, for: t.email })
    return json({ ok: true, chosen: true })
  }
  const plain = typeof body.temporary === 'string' && body.temporary.trim() ? body.temporary.trim() : conventionPassword(t.org)
  if (plain.length < TEMPORARY_MIN || plain.length > PASSWORD_MAX)
    return json({ ok: false, error: 'weak', message: `Use at least ${TEMPORARY_MIN} characters.` }, 400)
  if (t.sample) return json({ ok: true, sample: true, password: plain, days: TEMPORARY_DAYS })
  const { password, expiresAt } = await setTemporaryPassword(t.email, t.admin.email, plain)
  console.info('[admin] temporary portal password made', { by: t.admin.email, for: t.email })
  return json({ ok: true, password, expiresAt, days: TEMPORARY_DAYS })
}

export async function DELETE(req: Request) {
  const body = await req.json().catch(() => ({}))
  const t = await target(req, String(body.email ?? ''))
  if ('error' in t) return t.error
  if (!t.sample) await removePassword(t.email)
  console.info('[admin] portal password removed', { by: t.admin.email, for: t.email })
  return json({ ok: true })
}
