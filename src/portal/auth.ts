import 'server-only'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { jwtVerify, SignJWT } from 'jose'
import { cookies } from 'next/headers'
import { LINK_MINUTES, SESSION_DAYS, sessionSecret } from './config'
import { countSignInAttempt } from './data'
import { DEMO_EMAIL } from './samples'
import type { Session } from './types'

/**
 * Sign-in by email, with an optional password (see passwords.ts):
 *  - "Email me a sign-in link" sends one email holding a link AND a 6-digit code.
 *  - The link carries a signed token that expires in 15 minutes.
 *  - The code is tied to a random value in a short-lived cookie on the device that
 *    asked, so it only works there, and only 5 wrong tries are allowed per request.
 *  - Clients who set a password can use it instead; the email link stays as the way back in.
 *  - Success sets a signed session cookie for 30 days. Access itself is checked
 *    against the client's contact list on every page, so removing someone in the
 *    Studio locks them out straight away.
 */

const SESSION = 'bi_portal'
const PENDING = 'bi_portal_pending'
const PREVIEW = 'bi_portal_preview'
const PREVIEW_HOURS = 4
const key = () => new TextEncoder().encode(sessionSecret())
const secure = process.env.NODE_ENV === 'production'

export const normEmail = (e: string) => e.trim().toLowerCase()

/** Sign-in link. Emails about a new version carry a longer-lived one (7 days) so one tap opens the project. */
export async function signLinkToken(email: string, next = '/portal', minutes = LINK_MINUTES, once?: string) {
  return new SignJWT({ e: email, n: next, p: 'link', ...(once && { o: once }) })
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime(`${minutes}m`)
    .sign(key())
}

export async function readLinkToken(token: string) {
  try {
    const { payload } = await jwtVerify(token, key())
    if (payload.p !== 'link' || typeof payload.e !== 'string') return null
    return {
      email: payload.e,
      next: typeof payload.n === 'string' && payload.n.startsWith('/portal') ? payload.n : '/portal',
      /** Set on a one-time link made in the back office; the link stops working once used. */
      once: typeof payload.o === 'string' ? payload.o : undefined,
    }
  } catch {
    return null
  }
}

const codeFor = (email: string, nonce: string) => {
  const n = createHmac('sha256', sessionSecret()).update(`${email}|${nonce}`).digest().readUInt32BE(0) % 1_000_000
  return n.toString().padStart(6, '0')
}

/** Starts a sign-in on this device and returns the code to put in the email. */
export async function startPending(email: string) {
  const nonce = randomBytes(12).toString('base64url')
  const jwt = await new SignJWT({ e: email, r: nonce, a: 0, p: 'pending' })
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime(`${LINK_MINUTES}m`)
    .sign(key())
  ;(await cookies()).set(PENDING, jwt, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: LINK_MINUTES * 60 })
  return codeFor(email, nonce)
}

export async function pendingEmail() {
  const raw = (await cookies()).get(PENDING)?.value
  if (!raw) return null
  try {
    const { payload } = await jwtVerify(raw, key())
    return payload.p === 'pending' ? String(payload.e) : null
  } catch {
    return null
  }
}

export async function checkCode(code: string): Promise<{ ok: true; email: string } | { ok: false; reason: 'expired' | 'wrong' | 'locked' }> {
  const jar = await cookies()
  const raw = jar.get(PENDING)?.value
  if (!raw) return { ok: false, reason: 'expired' }
  let payload: Record<string, unknown>
  try {
    payload = (await jwtVerify(raw, key())).payload as Record<string, unknown>
  } catch {
    return { ok: false, reason: 'expired' }
  }
  const email = String(payload.e)
  const attempts = Number(payload.a) || 0
  // Counted before comparing, so a burst of parallel guesses can't all slip through.
  if (attempts >= 5 || !(await countSignInAttempt(email))) return { ok: false, reason: 'locked' }
  const expected = Buffer.from(codeFor(email, String(payload.r)))
  const given = Buffer.from(code.replace(/\D/g, '').padEnd(6, 'x').slice(0, 6))
  if (given.length === expected.length && timingSafeEqual(given, expected)) {
    jar.delete(PENDING)
    return { ok: true, email }
  }
  const left = new SignJWT({ ...payload, a: attempts + 1 }).setProtectedHeader({ alg: 'HS256' })
  jar.set(PENDING, await left.sign(key()), { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: LINK_MINUTES * 60 })
  return { ok: false, reason: attempts + 1 >= 5 ? 'locked' : 'wrong' }
}

/**
 * How someone signed in. "email": they just proved they can read that inbox (link or code).
 * "temporary": a password Josh made for them, good only for choosing their own (see passwords.ts).
 */
export type SignInMethod = 'email' | 'password' | 'temporary'
/** A temporary-password sign-in lasts long enough to choose a password, nothing more. */
const TEMPORARY_MINUTES = 30

export async function startSession(email: string, demo = false, method: SignInMethod = 'email') {
  const seconds = method === 'temporary' ? TEMPORARY_MINUTES * 60 : (demo ? 1 : SESSION_DAYS) * 86_400
  const jwt = await new SignJWT({ e: email, d: demo, p: 'session', m: method })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${seconds}s`)
    .sign(key())
  ;(await cookies()).set(SESSION, jwt, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: seconds })
}

async function readSession(): Promise<Session | null> {
  if (!sessionSecret()) return null
  const preview = await previewSession()
  if (preview) return preview
  const raw = (await cookies()).get(SESSION)?.value
  if (!raw) return null
  try {
    const { payload } = await jwtVerify(raw, key())
    if (payload.p !== 'session' || typeof payload.e !== 'string') return null
    return {
      email: payload.e,
      demo: payload.d === true || payload.e === DEMO_EMAIL,
      ...(typeof payload.iat === 'number' && { signedInAt: payload.iat * 1000 }),
      ...((payload.m === 'email' || payload.m === 'password' || payload.m === 'temporary') && { method: payload.m }),
    }
  } catch {
    return null
  }
}

/**
 * The signed-in client, for every page and API. A temporary-password sign-in doesn't count:
 * it only opens the password page (getAccountSession), so it fails closed everywhere else.
 */
export async function getSession(): Promise<Session | null> {
  const s = await readSession()
  return s?.method === 'temporary' ? null : s
}

/** Like getSession, but also lets in a temporary-password sign-in. Only for choosing a password. */
export const getAccountSession = readSession

/**
 * "View as client" from the back office: a short cookie naming the client, honoured only
 * while the back-office session is valid too. Pages show exactly what the client sees;
 * anything that would write or send is refused.
 */
export async function startPreview(clientId: string) {
  const jwt = await new SignJWT({ c: clientId, p: 'preview' }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime(`${PREVIEW_HOURS}h`).sign(key())
  ;(await cookies()).set(PREVIEW, jwt, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: PREVIEW_HOURS * 3600 })
}

export async function endPreview() {
  ;(await cookies()).delete(PREVIEW)
}

async function previewSession(): Promise<Session | null> {
  const raw = (await cookies()).get(PREVIEW)?.value
  if (!raw) return null
  try {
    const { payload } = await jwtVerify(raw, key())
    if (payload.p !== 'preview' || typeof payload.c !== 'string') return null
    // Loaded lazily: the back office's auth imports portal helpers.
    const { getAdminSession } = await import('@/admin/auth')
    const admin = await getAdminSession()
    return admin ? { email: admin.email.toLowerCase(), preview: payload.c, ...(admin.viewOnly && { guest: true }) } : null
  } catch {
    return null
  }
}

/** Signed in through their inbox in the last 15 minutes: enough to set or reset a password without the old one. */
export const RECENT_MINUTES = 15
export const recentEmailSignIn = (s: Session) =>
  s.method === 'temporary' || (s.method === 'email' && typeof s.signedInAt === 'number' && Date.now() - s.signedInAt < RECENT_MINUTES * 60_000)

export async function endSession() {
  const jar = await cookies()
  jar.delete(SESSION)
  jar.delete(PENDING)
  jar.delete(PREVIEW)
}
