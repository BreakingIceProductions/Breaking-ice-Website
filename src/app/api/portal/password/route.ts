import { after } from 'next/server'
import { SITE_URL } from '@/lib/site'
import { getAccountSession, recentEmailSignIn, startSession } from '@/portal/auth'
import { countSignInAttempt, findClientsByEmail } from '@/portal/data'
import { passwordChangedEmail, sendEmail } from '@/portal/email'
import { json, limited, sameOrigin } from '@/portal/http'
import { hasPassword, passwordProblem, removePassword, setPassword, verifyPassword } from '@/portal/passwords'

export const runtime = 'nodejs'

/**
 * Set, change (POST) or remove (DELETE) the signed-in client's own password.
 * Allowed with the current password, or within 15 minutes of signing in by email
 * (that's how "forgot my password" works), so a borrowed, still-signed-in laptop
 * can't be used to lock a password onto someone's account.
 */
async function signedIn(req: Request) {
  if (!sameOrigin(req)) return { error: json({ ok: false }, 403) }
  // Also a temporary-password sign-in: choosing their own password is what it's for.
  const session = await getAccountSession()
  if (!session) return { error: json({ ok: false, error: 'signed-out' }, 401) }
  if (session.demo || session.preview) return { error: json({ ok: false, error: 'not-here' }, 403) }
  if (!(await findClientsByEmail(session.email)).length) return { error: json({ ok: false, error: 'signed-out' }, 401) }
  if (limited(`pw-set:${session.email}`, 10, 15 * 60_000)) return { error: json({ ok: false, error: 'too-many' }, 429) }
  return { session }
}

async function confirmed(email: string, current: string, recent: boolean) {
  if (recent) return true
  if (!current) return false
  if (!(await countSignInAttempt(email))) return false
  return verifyPassword(email, current)
}

function notify(email: string, change: 'set' | 'changed' | 'removed') {
  after(async () => {
    try {
      await sendEmail({ to: [email], ...passwordChangedEmail({ change, link: `${SITE_URL}/portal/sign-in` }) }, false)
    } catch (e) {
      console.error('[portal] password notice failed', e)
    }
  })
}

export async function POST(req: Request) {
  const { session, error } = await signedIn(req)
  if (error) return error
  const body = await req.json().catch(() => ({}))
  const password = String(body.password ?? '')
  const had = await hasPassword(session.email)
  if (!(await confirmed(session.email, String(body.current ?? ''), recentEmailSignIn(session))))
    return json({ ok: false, error: had ? 'confirm' : 'recent' }, 403)
  const problem = passwordProblem(password, session.email)
  if (problem) return json({ ok: false, error: 'weak', message: problem }, 400)
  // Temporary passwords follow a pattern, so one can't be kept as their own.
  if (session.method === 'temporary' && (await verifyPassword(session.email, password)).ok)
    return json({ ok: false, error: 'weak', message: 'Pick something different from the temporary password.' }, 400)
  await setPassword(session.email, password)
  notify(session.email, had ? 'changed' : 'set')
  // From a temporary password to their own: now a normal sign-in.
  if (session.method === 'temporary') await startSession(session.email, false, 'password')
  return json({ ok: true })
}

export async function DELETE(req: Request) {
  const { session, error } = await signedIn(req)
  if (error) return error
  const body = await req.json().catch(() => ({}))
  if (session.method === 'temporary') return json({ ok: false, error: 'not-here' }, 403)
  if (!(await hasPassword(session.email))) return json({ ok: true })
  if (!(await confirmed(session.email, String(body.current ?? ''), recentEmailSignIn(session)))) return json({ ok: false, error: 'confirm' }, 403)
  await removePassword(session.email)
  notify(session.email, 'removed')
  return json({ ok: true })
}
