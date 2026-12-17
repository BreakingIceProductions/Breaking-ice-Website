import { randomBytes } from 'node:crypto'
import { adminFromRequest } from '@/admin/auth'
import { getProject, setOffice } from '@/admin/data'
import type { CallSheet, CallSheetPerson } from '@/admin/types'
import { json } from '@/portal/http'

export const runtime = 'nodejs'

const k = () => randomBytes(6).toString('hex')
const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '') || undefined
const DATE = /^\d{4}-\d{2}-\d{2}$/

function people(v: unknown): CallSheetPerson[] {
  if (!Array.isArray(v)) return []
  return v
    .slice(0, 80)
    .map((x) => ({ _key: str(x?._key, 20) ?? k(), name: str(x?.name, 120) ?? '', role: str(x?.role, 120), call: str(x?.call, 20), phone: str(x?.phone, 40), email: str(x?.email, 200) }))
    .filter((x) => x.name)
}

/** Cleans a call sheet from the browser: known fields only, trimmed, empty rows dropped. */
function clean(s: Record<string, unknown>): CallSheet | null {
  const date = str(s.date, 10)
  if (!date || !DATE.test(date)) return null
  const schedule = Array.isArray(s.schedule)
    ? s.schedule.slice(0, 80).map((x) => ({ _key: str(x?._key, 20) ?? k(), time: str(x?.time, 20), text: str(x?.text, 300) ?? '' })).filter((x) => x.text)
    : []
  return {
    _key: str(s._key, 20) ?? k(),
    date,
    generalCall: str(s.generalCall, 20),
    wrap: str(s.wrap, 20),
    location: str(s.location, 200),
    address: str(s.address, 300),
    parking: str(s.parking),
    weather: str(s.weather, 300),
    hospital: str(s.hospital, 300),
    schedule,
    crew: people(s.crew),
    talent: people(s.talent),
    contacts: people(s.contacts),
    meals: str(s.meals),
    radios: str(s.radios, 200),
    wardrobe: str(s.wardrobe),
    gear: str(s.gear, 2000),
    notes: str(s.notes, 4000),
    updatedAt: new Date().toISOString(),
  }
}

/** { projectId, sheet } saves one call sheet (new or by its key); { projectId, remove: key } deletes one. Answers with the list as saved. */
export async function POST(req: Request) {
  const admin = await adminFromRequest(req)
  if (!admin) return json({ ok: false, error: 'signed-out' }, 401)
  const body = await req.json().catch(() => ({}))
  const p = await getProject(String(body.projectId ?? ''))
  if (!p) return json({ ok: false, error: 'not-found' }, 404)
  let list = [...(p.office.callSheets ?? [])]
  if (typeof body.remove === 'string') {
    list = list.filter((s) => s._key !== body.remove)
  } else {
    const sheet = body.sheet && typeof body.sheet === 'object' ? clean(body.sheet) : null
    if (!sheet) return json({ ok: false, error: 'date' }, 400)
    const at = list.findIndex((s) => s._key === sheet._key)
    if (at >= 0) list[at] = sheet
    else list.push(sheet)
    list.sort((a, b) => a.date.localeCompare(b.date))
  }
  await setOffice(p._id, { callSheets: list })
  return json({ ok: true, callSheets: list })
}
