import 'server-only'
import { randomBytes } from 'node:crypto'
import { portalClient } from '@/portal/data'
import { adminEnv, adminSampleMode } from './config'

/**
 * Guests: people Josh lets into the back office for a set time. They live in one record
 * in the private dataset and are checked on every request. Full access still comes only
 * from ADMIN_EMAILS.
 *   viewer      (the default, also for older records with no role) looks around and changes nothing
 *   contractor  a freelance editor, shooter or designer: sees only the projects in projectIds, and
 *               only the crew pages and the few routes that opt in (see adminFromRequest's `crew`)
 */

export type GuestRole = 'viewer' | 'contractor'
export type Guest = {
  _key: string
  email: string
  name?: string
  /** ISO time access ends. */
  until: string
  addedAt: string
  /** Missing means viewer. */
  role?: GuestRole
  /** Contractors only: the projects they work on. */
  projectIds?: string[]
}
export type Access = 'admin' | 'viewer' | 'contractor'

const ID = 'bo-guests'
const norm = (e: string) => e.trim().toLowerCase()

export async function listGuests(): Promise<Guest[]> {
  // The local preview shows one made-up contractor, so the Contractors page has something on it.
  if (adminSampleMode())
    return [{ _key: 'a1b2c3d4e5f6', email: 'editor@example.com', name: 'Sample Editor', until: new Date(Date.now() + 120 * 86_400_000).toISOString(), addedAt: new Date().toISOString(), role: 'contractor', projectIds: ['sample-closure', 'sample-caribou'] }]
  try {
    const doc = await portalClient.fetch<{ guests?: Guest[] } | null>(`*[_id == $id][0]{guests}`, { id: ID }, { cache: 'no-store' })
    return doc?.guests ?? []
  } catch (e) {
    // If the list can't be read, nobody gets guest access.
    console.error('[admin] guest list failed', e)
    return []
  }
}

/** What an address may do right now, and for a contractor which projects (and their name). */
export async function accessDetail(email: string): Promise<{ access: Access; projectIds: string[]; name?: string } | null> {
  const e = norm(email)
  if (adminEnv.emails.includes(e)) return { access: 'admin', projectIds: [] }
  if (adminEnv.viewers.includes(e)) return { access: 'viewer', projectIds: [] }
  const now = new Date().toISOString()
  const g = (await listGuests()).find((x) => norm(x.email) === e && x.until > now)
  if (!g) return null
  if (g.role === 'contractor') return { access: 'contractor', projectIds: (g.projectIds ?? []).filter((id) => typeof id === 'string' && id), name: g.name }
  return { access: 'viewer', projectIds: [] }
}

/** What an address may do right now: everything, look only, crew pages only, or nothing. */
export async function accessOf(email: string): Promise<Access | null> {
  return (await accessDetail(email))?.access ?? null
}

/** Adds a guest, or replaces the one with the same email. `until` (ISO) wins over `days`. */
export async function addGuest(email: string, name: string, days: number, extra: { role?: GuestRole; projectIds?: string[]; until?: string } = {}) {
  const e = norm(email)
  const contractor = extra.role === 'contractor'
  const guest: Guest = {
    _key: randomBytes(6).toString('hex'),
    email: e,
    ...(name && { name }),
    until: extra.until ?? new Date(Date.now() + days * 86_400_000).toISOString(),
    addedAt: new Date().toISOString(),
    ...(contractor && { role: 'contractor' as const, projectIds: extra.projectIds ?? [] }),
  }
  const rest = (await listGuests()).filter((g) => norm(g.email) !== e)
  await portalClient.createIfNotExists({ _id: ID, _type: 'boGuests' })
  await portalClient.patch(ID).set({ guests: [...rest, guest] }).commit()
}

/** Changes a contractor's projects and, if given, their end date. */
export async function updateContractor(key: string, change: { projectIds: string[]; until?: string }) {
  const k = key.replace(/[^a-f0-9]/g, '')
  const g = (await listGuests()).find((x) => x._key === k)
  if (!g || g.role !== 'contractor') return false
  await portalClient
    .patch(ID)
    .set({ [`guests[_key=="${k}"].projectIds`]: change.projectIds, ...(change.until && { [`guests[_key=="${k}"].until`]: change.until }) })
    .commit()
  return true
}

export async function removeGuest(key: string) {
  await portalClient.patch(ID).unset([`guests[_key=="${key.replace(/[^a-f0-9]/g, '')}"]`]).commit()
}
