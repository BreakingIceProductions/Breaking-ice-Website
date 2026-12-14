import 'server-only'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { jwtVerify, SignJWT } from 'jose'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { LINK_MINUTES, portalEnv } from '@/portal/config'
import { countSignInAttempt } from '@/portal/data'
import { sameOrigin } from '@/portal/http'
import { adminSampleMode } from './config'
import { accessDetail, accessOf } from './guests'

/**
 * Back-office sign-in: the same email link + 6-digit code as the client portal,
 * but its own cookies and its own token type, and only addresses in ADMIN_EMAILS
 * get anything. A portal session can never open /admin, and the other way round.
 * Addresses in ADMIN_VIEWERS, and guests added in Settings until their end date, can sign in and look,
 * but every change is refused (see adminFromRequest).
 * Contractors (crew guests) are refused everywhere by default: getAdminSession, requireAdmin and
 * adminFromRequest only let them through when the caller passes { crew: true }, and that caller then
 * checks the project, gallery or version is one of theirs (crewCan).
 */

const SESSION = 'bi_admin'
const PENDING = 'bi_admin_pending'
const SESSION_DAYS = 14
// Only ever the real PORTAL_SECRET: never the portal's demo fallback, so an admin cookie can't be forged on a half-configured deploy.
const key = () => {
  if (!portalEnv.secret) throw new Error('PORTAL_SECRET is not set')
  return new TextEncoder().encode(portalEnv.secret)
}
const secure = process.env.NODE_ENV === 'production'
const cookieOpts = (maxAge: number) => ({ httpOnly: true, secure, sameSite: 'lax' as const, path: '/', maxAge })

export async function signAdminLink(email: string) {
  return new SignJWT({ e: email, p: 'admin-link' }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime(`${LINK_MINUTES}m`).sign(key())
}

export async function readAdminLink(token: string) {
  try {
    const { payload } = await jwtVerify(token, key())
    return payload.p === 'admin-link' && typeof payload.e === 'string' && (await accessOf(payload.e)) ? payload.e : null
  } catch {
    return null
  }
}

const codeFor = (email: string, nonce: string) =>
  (createHmac('sha256', portalEnv.secret).update(`admin|${email}|${nonce}`).digest().readUInt32BE(0) % 1_000_000).toString().padStart(6, '0')

export async function startAdminPending(email: string) {
  const nonce = randomBytes(12).toString('base64url')
  const jwt = await new SignJWT({ e: email, r: nonce, a: 0, p: 'admin-pending' }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime(`${LINK_MINUTES}m`).sign(key())
  ;(await cookies()).set(PENDING, jwt, cookieOpts(LINK_MINUTES * 60))
  return codeFor(email, nonce)
}

export async function adminPendingEmail() {
  const raw = (await cookies()).get(PENDING)?.value
  if (!raw) return null
  try {
    const { payload } = await jwtVerify(raw, key())
    return payload.p === 'admin-pending' ? String(payload.e) : null
  } catch {
    return null
  }
}

export async function checkAdminCode(code: string): Promise<{ ok: true; email: string } | { ok: false; reason: 'expired' | 'wrong' | 'locked' }> {
  const jar = await cookies()
  const raw = jar.get(PENDING)?.value
  if (!raw) return { ok: false, reason: 'expired' }
  let payload: Record<string, unknown>
  try {
    payload = (await jwtVerify(raw, key())).payload as Record<string, unknown>
  } catch {
    return { ok: false, reason: 'expired' }
  }
  if (payload.p !== 'admin-pending') return { ok: false, reason: 'expired' }
  const email = String(payload.e)
  const attempts = Number(payload.a) || 0
  if (attempts >= 5 || !(await countSignInAttempt(`admin:${email}`))) return { ok: false, reason: 'locked' }
  const expected = Buffer.from(codeFor(email, String(payload.r)))
  const given = Buffer.from(code.replace(/\D/g, '').padEnd(6, 'x').slice(0, 6))
  if (given.length === expected.length && timingSafeEqual(given, expected) && (await accessOf(email))) {
    jar.delete(PENDING)
    return { ok: true, email }
  }
  const next = await new SignJWT({ ...payload, a: attempts + 1 }).setProtectedHeader({ alg: 'HS256' }).sign(key())
  jar.set(PENDING, next, cookieOpts(LINK_MINUTES * 60))
  return { ok: false, reason: attempts + 1 >= 5 ? 'locked' : 'wrong' }
}

export async function startAdminSession(email: string) {
  const jwt = await new SignJWT({ e: email, p: 'admin' }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime(`${SESSION_DAYS}d`).sign(key())
  ;(await cookies()).set(SESSION, jwt, cookieOpts(SESSION_DAYS * 86_400))
}

export type AdminSession = {
  email: string
  sample?: boolean
  viewOnly?: boolean
  /** A crew guest: only these projects, and only where a page or route opts in with { crew: true }. */
  contractor?: { projectIds: string[]; name?: string }
}
type CrewOpt = { /** Let a contractor through too. The caller must then check crewCan(). */ crew?: boolean }

async function readSession(): Promise<AdminSession | null> {
  if (adminSampleMode()) return { email: 'josh@breakingiceproductions.com', sample: true }
  if (!portalEnv.secret) return null
  const raw = (await cookies()).get(SESSION)?.value
  if (!raw) return null
  try {
    const { payload } = await jwtVerify(raw, key())
    if (payload.p !== 'admin' || typeof payload.e !== 'string') return null
    // Checked on every request, so removing an address (or a guest's time running out) locks it out at once.
    const a = await accessDetail(payload.e)
    if (!a) return null
    if (a.access === 'contractor') return { email: payload.e, contractor: { projectIds: a.projectIds, ...(a.name && { name: a.name }) } }
    return { email: payload.e, ...(a.access === 'viewer' && { viewOnly: true }) }
  } catch {
    return null
  }
}

/** The signed-in back-office user. A contractor counts only with { crew: true }; everywhere else they are signed out. */
export async function getAdminSession(opts: CrewOpt = {}): Promise<AdminSession | null> {
  const s = await readSession()
  if (s?.contractor && !opts.crew) return null
  return s
}

/** True when this session may work on the project: anyone but a contractor, or a contractor it's assigned to. */
export function crewCan(s: AdminSession, projectId: string | undefined | null) {
  if (!s.contractor) return true
  return Boolean(projectId) && s.contractor.projectIds.includes(String(projectId))
}

/** One line in the server log for every change a contractor makes. */
export function logCrew(s: AdminSession, what: string) {
  if (s.contractor) console.log(`[admin] contractor ${s.email} ${what}`)
}

export async function endAdminSession() {
  const jar = await cookies()
  jar.delete(SESSION)
  jar.delete(PENDING)
}

/**
 * For pages: the signed-in admin, or off to the sign-in page. A contractor is sent to their crew
 * page unless the page opts in with { crew: true } (and then checks crewCan itself).
 */
export async function requireAdmin(opts: CrewOpt = {}) {
  const s = await readSession()
  if (!s) redirect('/admin/sign-in')
  if (s.contractor && !opts.crew) redirect('/admin/crew')
  return s
}

/**
 * For API routes: signed in, and the request provably comes from our own pages.
 * Stricter than the portal: an Origin header (or Sec-Fetch-Site: same-origin) is required.
 * View-only sessions get reads (GET) only, so they can't change data, email clients or open a client's portal.
 * Contractors get nothing at all unless the route passes { crew: true }.
 */
export async function adminFromRequest(req: Request, opts: CrewOpt = {}) {
  const fromUs = req.headers.get('sec-fetch-site') === 'same-origin' || (Boolean(req.headers.get('origin')) && sameOrigin(req))
  if (!fromUs) return null
  // Contractors get null unless the route opts in with { crew: true }; such a route checks crewCan itself.
  const s = await getAdminSession(opts)
  if (s?.viewOnly && req.method !== 'GET' && req.method !== 'HEAD') return null
  return s
}
