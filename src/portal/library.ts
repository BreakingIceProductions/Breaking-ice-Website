/**
 * The client library: Client → Project → Videos / Documents / Reference Assets → title → versions.
 * A project's deliverables are stored one entry per version; entries with the same title
 * and type are versions of one deliverable. Shared by the portal and the back office.
 */

import type { Dot, FinderNode } from './finder'
import { fileKind } from './file-icon'
import type { Deliverable, DriveFile, QuoteBuyout } from './types'

export type Category = 'video' | 'document'
export const CATEGORY_LABEL: Record<Category, string> = { video: 'Videos', document: 'Documents' }
export const REFERENCE = 'Reference Assets'
export const FINALS = 'Final Files'
/** Bigger files can't finish downloading within one server request, so the client asks for them instead. */
export const LARGE_FILE = 1.5 * 1024 ** 3

/** "2026-10-19 Management Plan Explainer" (just the title until a start date is set). */
export const projectLabel = (p: { title: string; startDate?: string }) => (p.startDate ? `${p.startDate} ${p.title}` : p.title)

export const categoryOf = (d: Pick<Deliverable, 'category' | 'shareUrl' | 'fileUrl'>): Category =>
  d.category ?? (d.fileUrl && !d.shareUrl ? 'document' : 'video')

export const versionLabel = (d: Pick<Deliverable, 'final' | 'version'>) => (d.final ? 'Final' : `Version ${d.version || 1}`)

export type DeliverableGroup = {
  /** Stable id for the column: category + title. */
  id: string
  category: Category
  title: string
  /** Oldest first, as they appear in the column. */
  versions: Deliverable[]
  latest: Deliverable
}

const groupId = (category: Category, title: string) => `${category}:${title.trim().toLowerCase()}`

/** Versions grouped under their deliverable, per category. Versions still in progress are left out unless asked for. */
export function groupDeliverables(all: Deliverable[] = [], { includeInProgress = false } = {}): Record<Category, DeliverableGroup[]> {
  const groups = new Map<string, DeliverableGroup>()
  for (const d of all) {
    if (!d?.title) continue
    if (!includeInProgress && d.status === 'in-progress') continue
    const category = categoryOf(d)
    const id = groupId(category, d.title)
    const g = groups.get(id) ?? { id, category, title: d.title.trim(), versions: [], latest: d }
    g.versions.push(d)
    groups.set(id, g)
  }
  const out: Record<Category, DeliverableGroup[]> = { video: [], document: [] }
  for (const g of groups.values()) {
    g.versions.sort((a, b) => (a.version || 1) - (b.version || 1))
    g.latest = g.versions[g.versions.length - 1]
    out[g.category].push(g)
  }
  // Most recently updated deliverable first.
  for (const k of Object.keys(out) as Category[]) out[k].sort((a, b) => (b.latest.date ?? '').localeCompare(a.latest.date ?? '') || a.title.localeCompare(b.title))
  return out
}

/** The newest version of a deliverable that the client has been sent (in-progress versions don't count). */
export function isLatest(d: Deliverable, all: Deliverable[] = []) {
  const id = groupId(categoryOf(d), d.title)
  const sent = all.filter((x) => x.title && x.status !== 'in-progress' && groupId(categoryOf(x), x.title) === id)
  return !sent.some((x) => (x.version || 1) > (d.version || 1))
}

/** What the client can open: the newest version, plus any older one you've switched on. */
export const clientCanOpen = (d: Deliverable, all: Deliverable[] = []) => d.status !== 'in-progress' && (isLatest(d, all) || Boolean(d.clientCanView))

/** Plays in our own review room: stored in R2 and playable in a browser (a ProRes delivery isn't). */
export const inReviewRoom = (d: Pick<Deliverable, 'host' | 'playable'>) => d.host === 'r2' && d.playable !== false

/** A file the browser can't play: download only, and the preview is its Vimeo copy once that's ready. */
export const needsVimeoPreview = (d: Pick<Deliverable, 'host' | 'playable'>) => d.host === 'r2' && d.playable === false

/** Where "Watch video" goes outside the review room: the Vimeo player or link, or a ProRes delivery's ready Vimeo copy. */
export const watchLink = (d: Pick<Deliverable, 'host' | 'playable' | 'vimeoEmbed' | 'shareUrl' | 'vimeoUrl' | 'vimeoState'>) =>
  needsVimeoPreview(d) ? (d.vimeoState === 'ready' ? d.vimeoUrl : undefined) : (d.vimeoEmbed ?? d.shareUrl)

/** Final videos of a delivered project can be downloaded (the file comes from Final Files, Vimeo or the review copy). */
export const canDownloadVideo = (p: { status?: string; deliverables?: Deliverable[] }, d: Deliverable) =>
  p.status === 'delivered' && Boolean(d.final) && categoryOf(d) === 'video' && Boolean(d.shareUrl || d.r2Key) && clientCanOpen(d, p.deliverables)

export const isVideoFile = (f: Pick<DriveFile, 'name' | 'mimeType'>) => fileKind({ name: f.name, mime: f.mimeType }) === 'video'
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** The Final Files video for a deliverable: its name contains the title. Copies that download directly beat masters. */
export function matchFinalFile<F extends Pick<DriveFile, 'name' | 'mimeType' | 'size'>>(title: string, files: F[]) {
  const t = norm(title)
  if (!t) return undefined
  const hits = files.filter((f) => isVideoFile(f) && ` ${norm(f.name)} `.includes(` ${t} `))
  return hits.sort((a, b) => Number((b.size ?? 0) <= LARGE_FILE) - Number((a.size ?? 0) <= LARGE_FILE) || (a.size ?? 0) - (b.size ?? 0))[0]
}

/** Next version number for a title, and the title as already written (so "poster" joins "Poster"). */
export function nextVersion(all: Deliverable[] = [], category: Category, title: string) {
  const id = groupId(category, title)
  const same = all.filter((x) => x.title && groupId(categoryOf(x), x.title) === id)
  return { version: same.reduce((n, x) => Math.max(n, x.version || 1), 0) + 1, title: same[0]?.title ?? title.trim() }
}

/** A quote's deposit for a total: a share of it, or the fixed amount. */
export const quoteDeposit = (total: number | undefined, q: { depositPercent?: number; deposit?: number }) =>
  q.depositPercent && total ? Math.round(total * q.depositPercent) / 100 : q.deposit

/** The media buyout on a project quote: a share of the package price (travel not included), to the dollar. */
export const buyoutPrice = (packagePrice: number, b: Pick<QuoteBuyout, 'percent'>) => Math.round((packagePrice * b.percent) / 100)
export const buyoutName = (b: QuoteBuyout) => b.name || `Media buyout (${b.percent}%)`

export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Edmonton' })

/* ── Columns ───────────────────────────────────────────────────────────── */


const dotFor = (d: Deliverable, side: 'client' | 'studio'): Dot | undefined =>
  d.final ? 'final'
  : d.status === 'awaiting-feedback' ? 'awaiting'
  : d.status === 'changes-requested' ? 'changes'
  : d.status === 'approved' ? 'approved'
  : d.status === 'in-progress' && side === 'studio' ? 'hidden'
  : undefined

const shortDate = (iso?: string) => (iso ? iso : '')

type ProjectLike = { _id: string; slug?: string; title: string; startDate?: string; deliverables?: Deliverable[]; status?: string }

/** One project's folders. The client sees only what they can open; Josh sees everything, older versions greyed. */
export function projectNode(p: ProjectLike, side: 'client' | 'studio'): FinderNode {
  const all = p.deliverables ?? []
  const groups = groupDeliverables(all, { includeInProgress: side === 'studio' })
  const versionNodes = (g: DeliverableGroup): FinderNode[] =>
    [...g.versions].reverse().map((d) => {
      const open = clientCanOpen(d, all)
      return {
        id: d._key,
        label: versionLabel(d),
        meta: [shortDate(d.date), side === 'studio' && !open && d.status !== 'in-progress' ? 'hidden from client' : null].filter(Boolean).join(' · ') || undefined,
        dot: dotFor(d, side),
        dim: !open,
        locked: side === 'client' && !open,
      }
    })
  const category = (key: 'videos' | 'documents', c: Category): FinderNode => ({
    id: key,
    label: CATEGORY_LABEL[c],
    meta: groups[c].length ? `${groups[c].length} ${groups[c].length === 1 ? 'item' : 'items'}` : undefined,
    childTitle: CATEGORY_LABEL[c] === 'Videos' ? 'Video' : 'Document',
    children: groups[c].map((g) => ({
      id: g.id,
      label: g.title,
      meta: `${versionLabel(g.latest)}${g.latest.date ? ` · ${g.latest.date}` : ''}`,
      dot: dotFor(g.latest, side),
      childTitle: 'Versions',
      children: versionNodes(g),
    })),
  })
  return {
    id: p.slug ?? p._id,
    label: p.title,
    kicker: p.startDate,
    meta: p.status === 'delivered' ? 'Delivered' : undefined,
    childTitle: 'Folders',
    children: [
      category('videos', 'video'),
      category('documents', 'document'),
      { id: 'assets', label: REFERENCE },
      // You stage finals any time; the client sees the folder once the project is delivered.
      ...(side === 'studio' || p.status === 'delivered' ? [{ id: 'finals', label: FINALS, dot: p.status === 'delivered' ? ('final' as const) : undefined }] : []),
    ],
  }
}

/** Newest project first (by start date, then title). */
export const byStart = <T extends { startDate?: string; title: string }>(a: T, b: T) => (b.startDate ?? '').localeCompare(a.startDate ?? '') || a.title.localeCompare(b.title)

/** What a path in the columns points at. */
export function resolvePath<P extends ProjectLike>(projects: P[], path: string[], offset = 0) {
  const project = projects.find((p) => (p.slug ?? p._id) === path[offset])
  const folder = project ? path[offset + 1] : undefined
  const all = project?.deliverables ?? []
  const category: Category | undefined = folder === 'videos' ? 'video' : folder === 'documents' ? 'document' : undefined
  const groups = category ? groupDeliverables(all, { includeInProgress: true })[category] : []
  const group = groups.find((g) => g.id === path[offset + 2])
  const version = group?.versions.find((d) => d._key === path[offset + 3])
  return { project, folder, category, group, version }
}

/* ── Project page helpers ──────────────────────────────────────────────── */

/** The stages a client sees, in order. A lead counts as Quote; Paid counts as Delivered. */
export const CLIENT_STAGES = [
  { value: 'quoted', title: 'Quote' },
  { value: 'booked', title: 'Booked' },
  { value: 'preproduction', title: 'Pre-production' },
  { value: 'shoot', title: 'Shoot' },
  { value: 'roughcut', title: 'Rough cut' },
  { value: 'finalcut', title: 'Final cut' },
  { value: 'delivered', title: 'Delivered' },
] as const

/** 1-based position in CLIENT_STAGES. */
export function clientStage(pipelineStage?: string, status?: string) {
  if (pipelineStage === 'paid' || (!pipelineStage && status === 'delivered')) return CLIENT_STAGES.length
  // Everything before the quote is out (lead, call, proposal) reads as Quote.
  if (pipelineStage === 'lead' || pipelineStage === 'call' || pipelineStage === 'proposal') return 1
  const i = CLIENT_STAGES.findIndex((s) => s.value === pipelineStage)
  // Projects from before the back office have no stage: they're booked.
  return i >= 0 ? i + 1 : 2
}

export type Billing = { label: string; tone: 'ok' | 'due' }

/** A status, never an amount: what the client needs to know about invoices for this project. */
export function billingStatus(invoices?: { kind?: string; status?: string }[]): Billing | null {
  // Drafts haven't been sent; voided and deleted ones don't count.
  const sent = (invoices ?? []).filter((i) => i.status && !['draft', 'voided', 'deleted'].includes(i.status))
  if (!sent.length) return null
  const final = sent.find((i) => i.kind === 'final' || i.kind === 'retainer')
  const deposit = sent.find((i) => i.kind === 'deposit')
  if (final) return final.status === 'paid' ? { label: 'Balance settled', tone: 'ok' } : { label: 'Balance outstanding', tone: 'due' }
  if (deposit) return deposit.status === 'paid' ? { label: 'Deposit paid', tone: 'ok' } : { label: 'Deposit due', tone: 'due' }
  return sent.every((i) => i.status === 'paid') ? { label: 'Paid', tone: 'ok' } : { label: 'Invoice outstanding', tone: 'due' }
}

/** Card image: the project's cover if one was uploaded, otherwise the newest video's thumbnail. */
export function projectThumb(p: { coverUrl?: string; deliverables?: Deliverable[] }) {
  if (p.coverUrl) return p.coverUrl
  const videos = (p.deliverables ?? []).filter((d) => categoryOf(d) === 'video' && d.status !== 'in-progress' && (d.thumbUrl || d.vimeoThumb))
  videos.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || (b.version || 1) - (a.version || 1))
  return videos[0] ? videos[0].thumbUrl ?? videos[0].vimeoThumb : undefined
}

/** Where a version lives in a project's columns: [folder, deliverable, version]. */
export const versionPath = (d: Deliverable) => [categoryOf(d) === 'video' ? 'videos' : 'documents', groupId(categoryOf(d), d.title), d._key]
