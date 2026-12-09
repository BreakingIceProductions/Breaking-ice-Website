import 'server-only'
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { normEmail } from './auth'
import { portalReady } from './config'
import { portalClient } from './data'

/**
 * Optional client passwords, on top of the emailed link and code.
 *
 *  - Clients choose their own password once they're signed in (Josh never sees it).
 *    Forgetting it is fine: the email link still works and lets them set a new one.
 *  - Stored as an scrypt hash (random salt per password) in a "portal-pw.<sha256 of email>"
 *    record. Sanity never serves documents whose id contains a dot without a token,
 *    so these stay unreadable even if the dataset itself is public. They're not in the Studio schema.
 *  - Access is still checked against the client's contact list on every page:
 *    removing a contact in the Studio locks them out, password or not.
 */

export const PASSWORD_MIN = 10
export const PASSWORD_MAX = 200

type PasswordDoc = { _id: string; _type: 'portalPassword'; hash: string; setAt: string }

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

export async function hasPassword(email: string) {
  if (!portalReady()) return false
  const doc = await portalClient.getDocument<PasswordDoc>(docId(email)).catch(() => undefined)
  return Boolean(doc?.hash)
}

export async function passwordSetAt(email: string) {
  if (!portalReady()) return null
  const doc = await portalClient.getDocument<PasswordDoc>(docId(email)).catch(() => undefined)
  return doc?.hash ? doc.setAt : null
}

/** True only if this address has a password and it matches. Always does the same work either way. */
export async function verifyPassword(email: string, password: string) {
  if (!portalReady() || !password || password.length > PASSWORD_MAX) return false
  const doc = await portalClient.getDocument<PasswordDoc>(docId(email)).catch(() => undefined)
  if (!doc?.hash) {
    decoy ??= hashPassword(randomBytes(16).toString('hex'))
    await matches(password, await decoy).catch(() => false)
    return false
  }
  return matches(password, doc.hash).catch(() => false)
}

export async function setPassword(email: string, password: string) {
  const doc: PasswordDoc = { _id: docId(email), _type: 'portalPassword', hash: await hashPassword(password), setAt: new Date().toISOString() }
  await portalClient.createOrReplace(doc)
}

export async function removePassword(email: string) {
  await portalClient.delete(docId(email)).catch(() => {})
}
