import { adminFromRequest, crewCan } from '@/admin/auth'
import { getProject, setVersion } from '@/admin/data'
import { driveReady } from '@/portal/config'
import { addActivity, updateDeliverable } from '@/portal/data'
import { listProjectFiles } from '@/portal/drive'
import { buildLibrary, getCustomStatuses, getLayout, labelOrNull, newFolderId, saveCustomStatuses, saveLayout, setItems, type Layout } from '@/portal/files-store'
import { cleanLabel, descendants, STATUS_COLORS, type Ratio, type StatusColor } from '@/portal/files-model'
import { json, projectAccess } from '@/portal/http'
import { versionLabel } from '@/portal/library'
import { sampleFiles } from '@/portal/samples'
import type { ClientProject, DriveFile } from '@/portal/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function driveFiles(p: ClientProject, sample: boolean): Promise<{ files: DriveFile[]; drive: boolean }> {
  if (sample) return { files: sampleFiles(), drive: true }
  if (!driveReady()) return { files: [], drive: false }
  try {
    return { files: await listProjectFiles(p), drive: true }
  } catch (e) {
    console.error('[files] drive list failed', e)
    return { files: [], drive: false }
  }
}

/**
 * GET ?via=admin&projectId=… (the back office) or ?via=portal&project=<slug> (the client).
 * The client's library is cut on the server: drafts and anything off their page never leave it.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams
  if (q.get('via') === 'admin') {
    const admin = await adminFromRequest(req, { crew: true })
    const id = q.get('projectId') ?? ''
    if (!admin || !crewCan(admin, id)) return json({ ok: false }, 404)
    const p = await getProject(id)
    if (!p) return json({ ok: false }, 404)
    const sample = Boolean(admin.sample) || p._id.startsWith('sample-')
    const [d, layout, statuses] = await Promise.all([driveFiles(p as unknown as ClientProject, sample), getLayout(p._id), getCustomStatuses()])
    return json({ ok: true, library: buildLibrary(p, d.files, layout, statuses, 'admin', { drive: d.drive, sample }) })
  }
  const a = await projectAccess(q.get('project'))
  if (!a) return json({ ok: false }, 404)
  const sample = Boolean(a.session.demo) || a.project._id.startsWith('sample-')
  const [d, layout, statuses] = await Promise.all([driveFiles(a.project, sample), getLayout(a.project._id), getCustomStatuses()])
  return json({ ok: true, library: buildLibrary(a.project, d.files, layout, statuses, 'client', { drive: d.drive, sample }) })
}

const ids = (v: unknown) => (Array.isArray(v) ? v : []).map(String).filter((s) => /^(d:(video|document):.{1,160}|g:[\w-]{5,80})$/.test(s)).slice(0, 500)
const folderName = (v: unknown) => String(v ?? '').replace(/[\\/]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80)
const RATIOS: Ratio[] = ['landscape', 'square', 'portrait']

/** Josh's edits: { projectId, action, … }. Moves, labels and hiding change only the layout record. */
export async function POST(req: Request) {
  const admin = await adminFromRequest(req)
  if (!admin) return json({ ok: false, error: 'signed-out' }, 401)
  const body = await req.json().catch(() => ({}))
  const action = String(body.action ?? '')

  // Status labels are shared by every project.
  if (action === 'status-add' || action === 'status-remove') {
    const name = cleanLabel(body.name)
    if (!name) return json({ ok: false, error: 'invalid' }, 400)
    const list = (await getCustomStatuses()).filter((s) => s.name.toLowerCase() !== name.toLowerCase())
    if (action === 'status-add') list.push({ name, color: (String(body.color) in STATUS_COLORS ? body.color : 'grey') as StatusColor })
    await saveCustomStatuses(list)
    return json({ ok: true })
  }

  const p = await getProject(String(body.projectId ?? ''))
  if (!p) return json({ ok: false }, 404)
  const l: Layout = await getLayout(p._id)
  const known = (id: unknown) => typeof id === 'string' && (['videos', 'documents', 'assets', 'finals'].includes(id) || l.folders.some((f) => f._key === id))
  const now = new Date().toISOString()
  let next: Layout | null = null

  switch (action) {
    case 'folder-new': {
      const name = folderName(body.name)
      const parentId = body.parentId == null ? null : known(body.parentId) ? String(body.parentId) : undefined
      if (!name || parentId === undefined) return json({ ok: false, error: 'invalid' }, 400)
      // The same name in the same place is the same folder (a dropped folder lands in the existing one).
      const same = l.folders.find((f) => (f.parentId ?? null) === parentId && f.name.toLowerCase() === name.toLowerCase())
      if (same) return json({ ok: true, id: same._key })
      const id = newFolderId()
      await saveLayout(p._id, { ...l, folders: [...l.folders, { _key: id, parentId, name, createdAt: now }] })
      return json({ ok: true, id })
    }
    case 'folder-rename':
    case 'folder-label':
    case 'folder-hide': {
      const f = l.folders.find((x) => x._key === body.id)
      if (!f) return json({ ok: false }, 404)
      const name = folderName(body.name)
      if (action === 'folder-rename' && !name) return json({ ok: false, error: 'invalid' }, 400)
      const patch = action === 'folder-rename' ? { name } : action === 'folder-label' ? { label: labelOrNull(body.label) } : { hiddenAt: body.hidden ? now : null }
      next = { ...l, folders: l.folders.map((x) => (x._key === f._key ? { ...x, ...patch } : x)) }
      break
    }
    case 'folder-delete': {
      // Empty folders only: no folders and no files inside. There is no recursive delete.
      const id = String(body.id ?? '')
      if (!l.folders.some((f) => f._key === id)) return json({ ok: false }, 404)
      if (l.folders.some((f) => f.parentId === id) || l.items.some((i) => i.folderId === id)) return json({ ok: false, error: 'not-empty' }, 409)
      next = { ...l, folders: l.folders.filter((f) => f._key !== id) }
      break
    }
    case 'folder-move': {
      // A folder dragged onto another folder (never into itself or below itself).
      const f = l.folders.find((x) => x._key === body.id)
      const to = body.parentId == null ? null : String(body.parentId)
      if (!f || (to && !known(to))) return json({ ok: false }, 404)
      const below = descendants(l.folders.map((x) => ({ id: x._key, parentId: x.parentId ?? null, name: x.name })), f._key)
      if (to && below.has(to)) return json({ ok: false, error: 'invalid' }, 400)
      next = { ...l, folders: l.folders.map((x) => (x._key === f._key ? { ...x, parentId: to } : x)) }
      break
    }
    case 'move': {
      const to = body.folderId == null ? null : String(body.folderId)
      if (to && !known(to)) return json({ ok: false }, 404)
      next = setItems(l, ids(body.ids), { folderId: to })
      break
    }
    case 'label':
      next = setItems(l, ids(body.ids), { label: labelOrNull(body.label) })
      break
    case 'hide':
      next = setItems(l, ids(body.ids), { hiddenAt: body.hidden ? now : null })
      break
    case 'ratio':
      if (!RATIOS.includes(body.ratio)) return json({ ok: false, error: 'invalid' }, 400)
      next = { ...l, ratio: body.ratio }
      break
    case 'send': {
      // Drafts go to the client: the version is ready for review, with Josh's "What changed" note.
      // The portal's usual email follows after its hold, unless that version's email is switched off.
      const keys: string[] = (Array.isArray(body.keys) ? body.keys : []).map(String).slice(0, 100)
      const note = String(body.note ?? '').trim().slice(0, 300)
      const drafts = p.deliverables.filter((d) => keys.includes(d._key) && d.status === 'in-progress')
      if (admin.sample) return json({ ok: true, sent: drafts.length, sample: true })
      for (const d of drafts) {
        if (note) await updateDeliverable(p._id, d._key, { notes: note })
        await setVersion(p._id, d._key, { status: 'awaiting-feedback' })
        await addActivity(p._id, `${d.title}: ${versionLabel(d)} sent for review`, 'version')
      }
      return json({ ok: true, sent: drafts.length })
    }
    default:
      return json({ ok: false, error: 'invalid' }, 400)
  }
  await saveLayout(p._id, next)
  return json({ ok: true })
}
