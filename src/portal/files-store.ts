import 'server-only'
import { randomBytes } from 'node:crypto'
import { portalReady } from './config'
import { portalClient } from './data'
import { canDownloadVideo, clientCanOpen, groupDeliverables, inReviewRoom, versionLabel, watchLink } from './library'
import { r2ThumbUrl } from './r2'
import type { Deliverable, DriveFile } from './types'
import {
  cleanLabel, fileKind, hiddenFolderIds, splitVersion, statusList, STATUS_COLORS, SYSTEM_FOLDERS,
  type FsFile, type FsFolder, type FsLibrary, type FsStatus, type FsVersion, type Ratio, type Side, type StatusColor, type SystemFolder,
} from './files-model'

/**
 * The Files tab's server side: Josh's folders and placements (one record per project), the
 * custom status labels (one record for all projects), and the library each side may see.
 * The client's copy is cut here, never in the browser: drafts, hidden files and hidden
 * folders are simply not sent.
 */

export type LayoutFolder = { _key: string; parentId?: string | null; name: string; label?: string | null; hiddenAt?: string | null; position?: number; createdAt: string }
export type LayoutItem = { _key: string; id: string; folderId?: string | null; label?: string | null; hiddenAt?: string | null }
export type Layout = { folders: LayoutFolder[]; items: LayoutItem[]; ratio?: Ratio }

const layoutId = (projectId: string) => `portal-files-${projectId}`
const STATUSES_ID = 'portal-file-statuses'
const isSample = (projectId: string) => projectId.startsWith('sample-') || !portalReady()

// Sample projects (local preview, the portal's sample client) keep their layout in memory: nothing is saved.
const g = globalThis as unknown as { __biFiles?: Map<string, Layout>; __biFileStatuses?: FsStatus[] }
const mem = (g.__biFiles ??= new Map())

const sampleLayout = (): Layout => {
  const at = new Date().toISOString()
  return {
    folders: [
      { _key: 'cf_rounds01', parentId: 'videos', name: '01 Round one', createdAt: at },
      { _key: 'cf_social001', parentId: null, name: 'Social cuts', label: 'In revision', createdAt: at },
      { _key: 'cf_bts00001', parentId: null, name: 'Behind the scenes', hiddenAt: at, createdAt: at },
    ],
    items: [],
    ratio: 'landscape',
  }
}

export async function getLayout(projectId: string): Promise<Layout> {
  if (isSample(projectId)) {
    if (!mem.has(projectId)) mem.set(projectId, sampleLayout())
    return mem.get(projectId)!
  }
  const doc = await portalClient.getDocument<Layout>(layoutId(projectId)).catch(() => null)
  return { folders: doc?.folders ?? [], items: doc?.items ?? [], ratio: doc?.ratio }
}

export async function saveLayout(projectId: string, l: Layout) {
  if (isSample(projectId)) return void mem.set(projectId, l)
  await portalClient.createOrReplace({ _id: layoutId(projectId), _type: 'portalFiles', project: projectId, folders: l.folders, items: l.items, ratio: l.ratio ?? 'landscape' })
}

export async function getCustomStatuses(): Promise<FsStatus[]> {
  if (!portalReady()) return (g.__biFileStatuses ??= [{ name: 'Client approved', color: 'blue' }])
  const doc = await portalClient.getDocument<{ statuses?: { name: string; color: StatusColor }[] }>(STATUSES_ID).catch(() => null)
  return (doc?.statuses ?? []).map((s) => ({ name: s.name, color: s.color in STATUS_COLORS ? s.color : 'grey' }))
}

export async function saveCustomStatuses(list: FsStatus[]) {
  if (!portalReady()) return void (g.__biFileStatuses = list)
  await portalClient.createOrReplace({ _id: STATUSES_ID, _type: 'portalFileStatuses', statuses: list.map((s) => ({ _key: randomBytes(5).toString('hex'), name: s.name, color: s.color })) })
}

export const newFolderId = () => `cf_${randomBytes(6).toString('hex')}`
export const newKey = () => randomBytes(6).toString('hex')

/** Where a deliverable group sits in the layout: d:video:main film. */
const groupFileId = (id: string) => `d:${id}`

/* ── Building the library ───────────────────────────────────────────────── */

// The local preview's sample cuts have no pictures, so they borrow some of Josh's stills.
const SAMPLE_POSTERS = [
  '/proposals/gnwt-mvh-2026/river-bend-clouds.jpg',
  '/proposals/gnwt-mvh-2026/helicopter-on-meadow.jpg',
  '/proposals/imperial-2027/community-drummers-stage.jpg',
  '/proposals/prosper-nwt-2026/camera-by-river.jpg',
  '/proposals/gnwt-mvh-2026/bridge-over-creek.jpg',
  '/proposals/imperial-2027/community-feast.jpg',
]

type ProjectIn = { _id: string; slug?: string; status?: string; deliverables?: Deliverable[] }

const stripKeyFor = (videoKey: string) => videoKey.replace(/\/[^/]+$/, '/strip.jpg')

export function buildLibrary(
  p: ProjectIn,
  drive: DriveFile[],
  layout: Layout,
  custom: FsStatus[],
  side: Side,
  opts: { drive: boolean; sample?: boolean },
): FsLibrary {
  const admin = side === 'admin'
  const all = p.deliverables ?? []
  const slug = encodeURIComponent(p.slug ?? '')
  const delivered = p.status === 'delivered'
  const place = new Map(layout.items.map((i) => [i.id, i]))

  // Folders: the four every project has, then Josh's own.
  let folders: FsFolder[] = [
    ...SYSTEM_FOLDERS.filter((f) => admin || f.id !== 'finals' || delivered).map((f) => ({ id: f.id, parentId: null, name: f.name })),
    ...layout.folders.map((f) => ({ id: f._key, parentId: f.parentId ?? null, name: f.name, custom: true, label: f.label ?? null, hiddenAt: f.hiddenAt ?? null, position: f.position })),
  ]
  // A folder whose parent is gone moves up to the top rather than vanishing.
  folders = folders.map((f) => (f.parentId && !folders.some((x) => x.id === f.parentId) ? { ...f, parentId: null } : f))
  const known = new Set(folders.map((f) => f.id))
  const where = (id: string, home: SystemFolder) => {
    const at = place.get(id)?.folderId
    return at && known.has(at) ? at : home
  }

  const files: FsFile[] = []

  // Review files: each deliverable title is one file, its versions oldest first.
  const groups = groupDeliverables(all, { includeInProgress: true })
  for (const g of [...groups.video, ...groups.document]) {
    const id = groupFileId(g.id)
    const video = g.category === 'video'
    const shown = admin ? g.versions : g.versions.filter((d) => clientCanOpen(d, all))
    if (!shown.length) continue
    const versions: FsVersion[] = shown.map((d, i) => {
      const r2 = video && inReviewRoom(d) && d.r2Key ? d.r2Key : undefined
      let poster = d.thumbUrl ?? d.vimeoThumb
      if (!poster && opts.sample && video) poster = SAMPLE_POSTERS[[...d._key].reduce((n, ch) => n + ch.charCodeAt(0), 0) % SAMPLE_POSTERS.length]
      if (!poster && !video && !admin && d.fileUrl && !opts.sample) poster = `/api/portal/review/${d._key}?project=${slug}&mode=preview`
      const v: FsVersion = {
        key: d._key,
        n: i + 1,
        word: versionLabel(d),
        date: d.date ?? d.readyAt?.slice(0, 10),
        size: d.r2Size,
        poster,
        duration: d.durationSec ?? parseLength(d.length ?? d.vimeoLength),
        notes: (d.feedback?.length ?? 0) + (d.openComments ?? 0),
        openNotes: d.openComments ?? 0,
        review: d.status,
        final: d.final || undefined,
        changeNote: d.notes,
      }
      if (admin) {
        if (d.status === 'in-progress') v.draft = true
        else if (!clientCanOpen(d, all)) v.older = true
      }
      // Opening and downloading, in each side's own routes.
      if (video) {
        if (r2) v.open = admin ? { kind: 'link', href: `/admin/review/${encodeURIComponent(p._id)}/${d._key}` } : { kind: 'room', key: d._key }
        else {
          const w = admin ? d.shareUrl : watchLink(d)
          if (w) v.open = { kind: 'link', href: w, external: true }
        }
        if (!admin && canDownloadVideo(p, d)) v.download = `/api/portal/video-download/${d._key}?project=${slug}`
        if (r2) {
          v.scrub = admin ? { via: 'admin', project: p._id, key: d._key } : { via: 'portal', project: p.slug ?? '', key: d._key }
          v.strip = r2ThumbUrl(stripKeyFor(r2))
        }
      } else if (d.fileUrl) {
        v.open = admin ? { kind: 'link', href: d.fileUrl, external: true } : { kind: 'doc', key: d._key }
        if (!admin) v.download = `/api/portal/review/${d._key}?project=${slug}&mode=download`
      }
      return v
    })
    const lastName = g.latest.fileName ?? ''
    const ext = video ? (g.latest.r2Key?.split('.').pop() ?? '') : (splitVersion(lastName).ext || '')
    files.push({
      id,
      home: video ? 'videos' : 'documents',
      folderId: where(id, video ? 'videos' : 'documents'),
      name: g.title,
      kind: video ? 'video' : fileKind({ name: lastName || g.title }),
      ext: ext.toUpperCase(),
      review: true,
      label: place.get(id)?.label ?? null,
      hiddenAt: place.get(id)?.hiddenAt ?? null,
      versions,
    })
  }

  // Drive files: Reference Assets and Final Files. "v2" in a name stacks it on its v1.
  const stacks = new Map<string, FsFile>()
  for (const f of drive) {
    if (f.from === 'Documents') continue // those show as documents for review above
    const home: SystemFolder = f.from === 'Final Files' ? 'finals' : 'assets'
    if (!admin && home === 'finals' && !delivered) continue
    const id = `g:${f.id}`
    const sv = splitVersion(f.name)
    const folderId = where(id, home)
    const stackKey = `${folderId}|${sv.base.toLowerCase()}|${sv.ext.toLowerCase()}`
    const v: FsVersion = {
      key: f.id,
      n: sv.n ?? 1,
      word: sv.n ? `v${sv.n}` : 'Version 1',
      date: f.modifiedTime,
      size: f.size,
      notes: 0,
      openNotes: 0,
      open: admin ? { kind: 'link', href: `https://drive.google.com/file/d/${f.id}/view`, external: true } : undefined,
      download: admin ? `https://drive.google.com/file/d/${f.id}/view` : opts.sample ? undefined : `/api/portal/download/${encodeURIComponent(f.id)}?project=${slug}`,
    }
    const existing = sv.n ? stacks.get(stackKey) : undefined
    if (existing) {
      existing.versions.push(v)
      continue
    }
    const file: FsFile = {
      id,
      home,
      folderId,
      name: sv.n ? `${sv.base}${sv.ext ? `.${sv.ext}` : ''}` : f.name,
      kind: fileKind({ name: f.name, mime: f.mimeType }),
      ext: sv.ext.toUpperCase(),
      review: false,
      label: place.get(id)?.label ?? null,
      hiddenAt: place.get(id)?.hiddenAt ?? null,
      uploadedBy: f.uploadedBy,
      versions: [v],
    }
    files.push(file)
    if (sv.n) stacks.set(stackKey, file)
  }
  for (const f of files) {
    if (f.review) continue
    f.versions.sort((a, b) => a.n - b.n || (a.date ?? '').localeCompare(b.date ?? ''))
    f.versions.forEach((v, i) => (v.n = i + 1))
  }

  const inUse = [...files.map((f) => f.label), ...folders.map((f) => f.label)]
  const lib: FsLibrary = { folders, files, statuses: statusList(custom, inUse), ratio: layout.ratio ?? 'landscape', drive: opts.drive, sample: opts.sample || undefined }
  if (admin) return lib

  // The client's cut: hidden folders (and all inside), hidden files, and Josh-only fields go.
  const gone = hiddenFolderIds(folders)
  return {
    ...lib,
    folders: folders.filter((f) => !gone.has(f.id)).map(({ hiddenAt: _h, ...f }) => f),
    files: files
      .filter((f) => !f.hiddenAt && !gone.has(f.folderId))
      .map(({ hiddenAt: _h, ...f }) => ({ ...f, versions: f.versions.map(({ draft: _d, older: _o, ...v }) => v) })),
  }
}

const parseLength = (s?: string) => {
  const m = s?.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/)
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) : undefined
}

/* ── Edits (Josh only) ─────────────────────────────────────────────────── */

export function setItems(l: Layout, ids: string[], fields: Partial<Omit<LayoutItem, '_key' | 'id'>>): Layout {
  const items = [...l.items]
  for (const id of ids) {
    const i = items.findIndex((x) => x.id === id)
    if (i >= 0) items[i] = { ...items[i], ...fields }
    else items.push({ _key: newKey(), id, ...fields })
  }
  // Nothing left to remember about an item: drop it, so the record stays small.
  return { ...l, items: items.filter((x) => x.folderId || x.label || x.hiddenAt) }
}

export const labelOrNull = (s: unknown) => cleanLabel(s) || null
