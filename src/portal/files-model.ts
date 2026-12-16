/**
 * The Files tab (Josh, Dec 16): one Frame.io-style library per project, shown to Josh in the
 * back office and, with less data, to the client in the portal. Pure, so the server builds it
 * and the browser works out folder stats from it.
 *
 * What's in it comes from what the project already has: videos and documents for review
 * (deliverables, grouped into versions by title) and the files in the project's Drive folders
 * (Reference Assets and Final Files). Josh's own folders, where each file sits, its status
 * label and whether it's off the client's page live in a separate record ("portal-files-<id>"),
 * so a move is one write and nothing moves in Drive or R2.
 */

import { fileKind, type FileKind } from './file-icon'

export type Ratio = 'landscape' | 'square' | 'portrait'
export type Side = 'admin' | 'client'

/** The four folders every project has. Custom folders made in the Files tab get a cf_ id. */
export const SYSTEM_FOLDERS = [
  { id: 'videos', name: 'Videos' },
  { id: 'documents', name: 'Documents' },
  { id: 'assets', name: 'Reference Assets' },
  { id: 'finals', name: 'Final Files' },
] as const
export type SystemFolder = (typeof SYSTEM_FOLDERS)[number]['id']
export const isCustom = (id: string | null | undefined) => Boolean(id?.startsWith('cf_'))

export type FsFolder = {
  id: string
  parentId: string | null
  name: string
  custom?: boolean
  label?: string | null
  /** Off the client's page, with everything inside. Never sent to the client. */
  hiddenAt?: string | null
  position?: number
}

/** What happens when a version is opened. */
export type FsOpen =
  | { kind: 'room'; key: string }
  | { kind: 'doc'; key: string }
  | { kind: 'link'; href: string; external?: boolean }

export type FsVersion = {
  key: string
  /** 1-based, oldest first. */
  n: number
  word: string
  date?: string
  size?: number
  poster?: string
  duration?: number
  notes: number
  openNotes: number
  /** Where the review stands (review files only). */
  review?: 'in-progress' | 'awaiting-feedback' | 'changes-requested' | 'approved'
  final?: boolean
  /** Not sent: the client can't see it until Josh presses Send. Admin only. */
  draft?: boolean
  /** An older version the client can't open. Admin only. */
  older?: boolean
  changeNote?: string
  open?: FsOpen
  download?: string
  /** A review copy in R2: the hover scrub can play it. */
  scrub?: { via: 'admin' | 'portal'; project: string; key: string }
  /** The scrub strip's address, if it might exist. */
  strip?: string
}

export type FsFile = {
  /** d:<category>:<title> for review files, g:<drive id> for Drive files. */
  id: string
  folderId: string
  /** The folder it lives in when nobody has moved it. */
  home: SystemFolder
  name: string
  kind: FileKind
  ext: string
  review: boolean
  label?: string | null
  hiddenAt?: string | null
  uploadedBy?: string
  versions: FsVersion[]
}

export type StatusColor = keyof typeof STATUS_COLORS
export type FsStatus = { name: string; color: StatusColor; custom?: boolean }

export type FsLibrary = {
  folders: FsFolder[]
  files: FsFile[]
  statuses: FsStatus[]
  /** The card shape the client sees, set by Josh. */
  ratio: Ratio
  /** Drive is connected (Reference Assets and Final Files can list). */
  drive: boolean
  sample?: boolean
}

/* ── Status labels ─────────────────────────────────────────────────────── */

/** Chip tones in Breaking Ice colours: copper instead of the brief's orange, on the review room's navy. */
export const STATUS_COLORS = {
  grey: 'fx-c-grey',
  copper: 'fx-c-copper',
  amber: 'fx-c-amber',
  green: 'fx-c-green',
  blue: 'fx-c-blue',
  red: 'fx-c-red',
  paper: 'fx-c-paper',
} as const
export const COLOR_NAMES: Record<StatusColor, string> = { grey: 'Grey', copper: 'Copper', amber: 'Amber', green: 'Green', blue: 'Blue', red: 'Red', paper: 'White' }

/** The starter labels. Josh can add his own; any label in use joins the list so none goes missing. */
export const DEFAULT_STATUSES: FsStatus[] = [
  { name: 'Needs review', color: 'amber' },
  { name: 'In revision', color: 'copper' },
  { name: 'Approved', color: 'green' },
  { name: 'Done', color: 'paper' },
]
export const cleanLabel = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 30)

export function statusList(custom: FsStatus[], inUse: (string | null | undefined)[]): FsStatus[] {
  const out = [...DEFAULT_STATUSES]
  const has = (n: string) => out.some((s) => s.name.toLowerCase() === n.toLowerCase())
  for (const s of custom) if (!has(s.name)) out.push({ ...s, custom: true })
  for (const n of inUse) if (n && !has(n)) out.push({ name: n, color: 'grey' })
  return out
}
export const statusClass = (list: FsStatus[], name?: string | null) => STATUS_COLORS[list.find((s) => s.name.toLowerCase() === name?.toLowerCase())?.color ?? 'grey']

/** The review state in words, for the chip when Josh hasn't set a label. */
export const REVIEW_CHIP: Record<NonNullable<FsVersion['review']>, { word: string; color: StatusColor }> = {
  'in-progress': { word: 'Not sent', color: 'grey' },
  'awaiting-feedback': { word: 'Needs review', color: 'amber' },
  'changes-requested': { word: 'In revision', color: 'copper' },
  approved: { word: 'Approved', color: 'green' },
}

/* ── Names, sizes, versions ────────────────────────────────────────────── */

/** "01 Cuts" shows as "Cuts": two digits up front only force the order. */
export const plain = (name: string) => name.replace(/^\d{2}[\s_.-]+/, '')

const VERSION = /^(.*?)[\s_.-]*v(\d{1,3})$/i
/** Reads "Brand Film v2.mp4" as base "Brand Film", version 2. */
export function splitVersion(name: string): { base: string; ext: string; n: number | null } {
  const dot = name.lastIndexOf('.')
  const stem = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot + 1) : ''
  const m = stem.match(VERSION)
  return m && m[1] ? { base: m[1].trim(), ext, n: Number(m[2]) } : { base: stem, ext, n: null }
}
/** Case, spaces, dashes and underscores ignored: "brand_film" matches "Brand Film". */
export const nameKey = (name: string) => splitVersion(name).base.toLowerCase().replace(/[\s_.-]+/g, ' ').trim()

export const fmtBytes = (n?: number) =>
  !n ? '' : n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`
export const fmtDur = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`
export const fmtDay = (iso?: string) => (iso ? new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' }) : '')

export const latest = (f: FsFile) => f.versions[f.versions.length - 1]
export const fileDate = (f: FsFile) => latest(f).date ?? ''

/* ── Folder tree ───────────────────────────────────────────────────────── */

export const childFolders = (folders: FsFolder[], parentId: string | null) =>
  folders.filter((f) => f.parentId === parentId).sort((a, b) => (a.custom === b.custom ? (a.custom ? a.name.localeCompare(b.name, undefined, { numeric: true }) : 0) : a.custom ? 1 : -1))

/** The folder and every folder below it. */
export function descendants(folders: FsFolder[], id: string): Set<string> {
  const out = new Set([id])
  let grew = true
  while (grew) {
    grew = false
    for (const f of folders) if (f.parentId && out.has(f.parentId) && !out.has(f.id)) (out.add(f.id), (grew = true))
  }
  return out
}

/** Root first: [Videos, Cuts, Round 2]. */
export function pathTo(folders: FsFolder[], id: string | null): FsFolder[] {
  const out: FsFolder[] = []
  let at = id ? folders.find((f) => f.id === id) : undefined
  while (at && out.length < 20) {
    out.unshift(at)
    at = at.parentId ? folders.find((f) => f.id === at!.parentId) : undefined
  }
  return out
}

export type FolderStats = { items: number; bytes: number; approved: number; review: number; open: number; posters: string[] }

/** A deep walk: counts every file in every folder below, and the first three posters. */
export function folderStats(lib: Pick<FsLibrary, 'folders' | 'files'>, id: string): FolderStats {
  const inside = descendants(lib.folders, id)
  const files = lib.files.filter((f) => inside.has(f.folderId)).sort((a, b) => fileDate(b).localeCompare(fileDate(a)))
  const s: FolderStats = { items: files.length, bytes: 0, approved: 0, review: 0, open: 0, posters: [] }
  for (const f of files) {
    const v = latest(f)
    s.bytes += v.size ?? 0
    if (f.review) {
      s.review++
      if (v.review === 'approved' || v.final) s.approved++
      if (v.openNotes) s.open++
    }
    if (v.poster && s.posters.length < 3) s.posters.push(v.poster)
  }
  return s
}

/** Folders the client can't see: hidden ones and everything under them. */
export function hiddenFolderIds(folders: FsFolder[]) {
  const out = new Set<string>()
  for (const f of folders) if (f.hiddenAt) for (const id of descendants(folders, f.id)) out.add(id)
  return out
}

export { fileKind }
