import 'server-only'
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { normEmail } from './auth'
import { portalReady } from './config'
import { portalClient } from './data'

/**
 * Client passwords: the main way in. The emailed code is the fallback for a forgotten password.
 *
 *  - Clients choose their own password (Josh never sees it). After an email sign-in, anyone
 *    without one is asked to set one.
 *  - For clients whose company blocks our emails, Josh makes a temporary password in the
 *    back office and gives it to them himself. It works for 7 days, and only to choose their own:
 *    signing in with it opens nothing but the "choose your password" page.
 *  - Stored as an scrypt hash (random salt per password) in a "portal-pw.<sha256 of email>"
 *    record. Sanity never serves documents whose id contains a dot without a token,
 *    so these stay unreadable even if the dataset itself is public. They're not in the Studio schema.
 *  - Access is still checked against the client's contact list on every page:
 *    removing a contact in the Studio locks them out, password or not.
 */

export const PASSWORD_MIN = 10
export const PASSWORD_MAX = 200

type PasswordDoc = {
  _id: string
  _type: 'portalPassword'
  hash: string
  setAt: string
  /** Made by Josh in the back office: has to be replaced on first use, and stops working after expiresAt. */
  temporary?: boolean
  expiresAt?: string
  setBy?: string
}

export const TEMPORARY_DAYS = 7
export const TEMPORARY_MIN = 8

const N = 2 ** 15
const R = 8
const P = 1
const KEYLEN = 32
const MAXMEM = 64 * 1024 * 1024

const docId = (email: string) => `portal-pw.${createHash('sha256').update(normEmail(email)).digest('hex')}`

function derive(password: string, salt: Buffer, n = N, r = R, p = P) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize('NFKC'), salt, KEYLEN, { N: n, r, p, maxmem: MAXMEM }, (err, key) => (err ? reject(err) : resolve(key))),
  )
}

async function hashPassword(password: string) {
  const salt = randomBytes(16)
  const key = await derive(password, salt)
  return `scrypt$${Math.log2(N)}$${R}$${P}$${salt.toString('base64url')}$${key.toString('base64url')}`
}

async function matches(password: string, stored: string) {
  const [alg, logN, r, p, salt, key] = stored.split('$')
  if (alg !== 'scrypt' || !salt || !key) return false
  const expected = Buffer.from(key, 'base64url')
  const given = await derive(password, Buffer.from(salt, 'base64url'), 2 ** Number(logN), Number(r), Number(p))
  return given.length === expected.length && timingSafeEqual(given, expected)
}

/** A hash of a throwaway password, so a sign-in for an address with no password takes as long as one with. */
let decoy: Promise<string> | null = null

/** Why a new password isn't allowed, or null if it's fine. */
export function passwordProblem(password: string, email: string): string | null {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`
  if (password.length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`
  const lower = password.toLowerCase()
  const local = normEmail(email).split('@')[0]
  if (lower === normEmail(email) || (local.length >= 4 && lower.includes(local))) return 'Pick something that isn’t your email address.'
  if (/^(.)\1+$/.test(password) || /^(0123456789|1234567890|password\d*|qwerty\w*)$/i.test(password)) return 'That one is too easy to guess.'
  return null
}

const expired = (d: PasswordDoc) => Boolean(d.temporary && d.expiresAt && Date.parse(d.expiresAt) < Date.now())

const readDoc = async (email: string) =>
  portalReady() ? await portalClient.getDocument<PasswordDoc>(docId(email)).catch(() => undefined) : undefined

/** What the client and the back office are shown. Never the hash. */
export type PasswordStatus =
  | { state: 'none' }
  | { state: 'set'; setAt: string }
  | { state: 'temporary'; setAt: string; expiresAt?: string; expired: boolean; setBy?: string }

export async function passwordStatus(email: string): Promise<PasswordStatus> {
  const doc = await readDoc(email)
  if (!doc?.hash) return { state: 'none' }
  if (doc.temporary) return { state: 'temporary', setAt: doc.setAt, expiresAt: doc.expiresAt, expired: expired(doc), setBy: doc.setBy }
  return { state: 'set', setAt: doc.setAt }
}

/** The client's own password (not a temporary one) is set. */
export async function hasPassword(email: string) {
  const doc = await readDoc(email)
  return Boolean(doc?.hash && !doc.temporary)
}

/**
 * "ok" only if this address has a live password and it matches; "temporary" when it's one Josh made.
 * Always does the same amount of work, so timing doesn't tell who has a password.
 */
export async function verifyPassword(email: string, password: string): Promise<{ ok: false } | { ok: true; temporary: boolean }> {
  if (!portalReady() || !password || password.length > PASSWORD_MAX) return { ok: false }
  const doc = await readDoc(email)
  if (!doc?.hash || expired(doc)) {
    decoy ??= hashPassword(randomBytes(16).toString('hex'))
    await matches(password, await decoy).catch(() => false)
    return { ok: false }
  }
  return (await matches(password, doc.hash).catch(() => false)) ? { ok: true, temporary: Boolean(doc.temporary) } : { ok: false }
}

export async function setPassword(email: string, password: string) {
  const doc: PasswordDoc = { _id: docId(email), _type: 'portalPassword', hash: await hashPassword(password), setAt: new Date().toISOString() }
  await portalClient.createOrReplace(doc)
}

/**
 * Josh's convention for temporary passwords: organization, year, exclamation mark ("SDEC2026!").
 * Long names (four words or more) become initials; anything after a dash or in brackets is dropped.
 * It's guessable by design, so it stays limited: 7 days, opens only the "choose your password" page,
 * and can't be kept as their own password. The back office can edit it before setting it.
 */
export function conventionPassword(organizationName: string, now = new Date()) {
  const year = now.toLocaleDateString('en-CA', { year: 'numeric', timeZone: 'America/Edmonton' })
  const words = organizationName
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\(.*?\)/g, ' ').split(/\s[–—-]\s/)[0]
    .split(/[^A-Za-z0-9]+/)
    .filter((w) => w && !/^(the|of|and|for|inc|ltd|corp)$/i.test(w))
  const org = words.length >= 4 ? words.map((w) => w[0].toUpperCase()).join('') : words.map((w) => w[0].toUpperCase() + w.slice(1)).join('')
  return `${org || 'Welcome'}${year}!`
}

/** A temporary password for Josh to pass on. Replaces any password they had. */
export async function setTemporaryPassword(email: string, by: string, plain: string) {
  const now = Date.now()
  const doc: PasswordDoc = {
    _id: docId(email),
    _type: 'portalPassword',
    hash: await hashPassword(plain),
    setAt: new Date(now).toISOString(),
    temporary: true,
    expiresAt: new Date(now + TEMPORARY_DAYS * 86_400_000).toISOString(),
    setBy: by,
  }
  await portalClient.createOrReplace(doc)
  return { password: plain, expiresAt: doc.expiresAt! }
}

export async function removePassword(email: string) {
  await portalClient.delete(docId(email)).catch(() => {})
}

/** The "choose your password" page, then on to where they were going. */
export const setPasswordPath = (next = '/portal') => `/portal/set-password${next && next !== '/portal' ? `?next=${encodeURIComponent(next)}` : ''}`

/** After an email sign-in: anyone without a password of their own is asked to set one first. */
export async function afterEmailSignIn(email: string, next: string) {
  return (await hasPassword(email).catch(() => true)) ? next : setPasswordPath(next)
}
