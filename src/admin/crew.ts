import 'server-only'
import { PIPELINE_STAGES } from '@/sanity/portal/office-constants'
import { categoryOf, needsVimeoPreview, versionLabel } from '@/portal/library'
import { getGallery, listGalleries } from '@/galleries/store'
import { crewCan, type AdminSession } from './auth'
import { getProject } from './data'
import { MILESTONE_LIST } from './milestones'
import type { OfficeProject } from './types'

/**
 * What a contractor (crew guest) may see of their projects. Everything here is picked field by field,
 * so no price, invoice, contact, email, note, Drive or portal link can reach a crew page by accident.
 */

export type CrewVersion = { key: string; title: string; label: string; status: string; date?: string; reviewHref?: string; note?: string }
export type CrewGallery = { id: string; title: string; date?: string; count: number }
export type CrewDate = { key: string; projectId: string; projectTitle: string; org: string; kind: 'shoot' | 'travel' | 'meeting' | 'other' | 'milestone'; label: string; start: string; end?: string; time?: string; location?: string }
export type CrewStep = { key: string; title: string; detail?: string; due?: string; done: boolean }
export type CrewSection = { key: string; heading: string; body: string }
export type CrewBriefView = { intro?: string; steps: CrewStep[]; sections: CrewSection[] }
export type CrewProject = { id: string; title: string; org: string; stage: string; archived: boolean; startDate?: string; brief?: CrewBriefView; dates: CrewDate[]; versions: CrewVersion[]; galleries: CrewGallery[] }

const decode = (v: string) => {
  try {
    return decodeURIComponent(v)
  } catch {
    return ''
  }
}
const stageTitle = (v: string) => PIPELINE_STAGES.find((s) => s.value === v)?.title ?? v

/** Shoot days, travel, meetings and the milestone dates of one project. */
function datesOf(p: OfficeProject): CrewDate[] {
  const base = { projectId: p._id, projectTitle: p.title, org: p.client.organizationName }
  const out: CrewDate[] = []
  for (const s of p.schedule ?? []) {
    if (!s.start) continue
    out.push({ ...base, key: `s-${s._key}`, kind: s.kind ?? 'other', label: s.title, start: s.start, ...(s.end && { end: s.end }), ...(s.time && { time: s.time }), ...(s.location && { location: s.location }) })
  }
  for (const m of MILESTONE_LIST) {
    const day = p.milestones?.[m.key]
    if (day) out.push({ ...base, key: `m-${m.key}`, kind: 'milestone', label: m.label, start: day })
  }
  return out.sort((a, b) => a.start.localeCompare(b.start))
}

/** The editor's brief, with which steps are ticked. Undefined when Josh hasn't written one. */
function briefOf(p: OfficeProject): CrewBriefView | undefined {
  const b = p.crewBrief
  if (!b) return undefined
  const done = new Set(p.office.crewDone ?? [])
  const steps = (b.steps ?? [])
    .filter((st) => st?._key && st.title)
    .map((st) => ({ key: st._key, title: st.title as string, ...(st.detail && { detail: st.detail }), ...(st.due && { due: st.due }), done: done.has(st._key) }))
  const sections = (b.sections ?? []).filter((x) => x?._key && x.heading).map((x) => ({ key: x._key, heading: x.heading as string, body: x.body ?? '' }))
  const intro = b.intro?.trim()
  if (!intro && !steps.length && !sections.length) return undefined
  return { ...(intro && { intro }), steps, sections }
}

/** The video versions, newest first, each linked to its review room when it has one. */
function versionsOf(p: OfficeProject): CrewVersion[] {
  return p.deliverables
    .filter((d) => categoryOf(d) === 'video')
    .map((d) => ({
      key: d._key,
      title: d.title,
      label: versionLabel(d),
      status: d.status,
      ...(d.date && { date: d.date }),
      ...(d.host === 'r2' && !needsVimeoPreview(d) && { reviewHref: `/admin/review/${encodeURIComponent(p._id)}/${encodeURIComponent(d._key)}` }),
    }))
    .reverse()
}

/** The contractor's projects that still exist, in the order they were assigned. */
export async function crewProjects(s: AdminSession): Promise<CrewProject[]> {
  const ids = s.contractor?.projectIds ?? []
  if (!ids.length) return []
  const [projects, galleries] = await Promise.all([Promise.all(ids.map((id) => getProject(id).catch(() => null))), listGalleries().catch(() => [])])
  return projects
    .filter((p): p is OfficeProject => Boolean(p))
    .map((p) => ({
      id: p._id,
      title: p.title,
      org: p.client.organizationName,
      stage: stageTitle(p.pipelineStage),
      archived: Boolean(p.archived),
      ...(p.startDate && { startDate: p.startDate }),
      brief: briefOf(p),
      dates: datesOf(p),
      versions: versionsOf(p),
      galleries: galleries.filter((g) => g.projectId === p._id).map((g) => ({ id: g._id, title: g.title, ...(g.date && { date: g.date }), count: g.count })),
    }))
}

/** True when the session may open this gallery: anyone but a contractor, or one whose project has it. */
export async function crewCanGallery(s: AdminSession, galleryId: string) {
  if (!s.contractor) return true
  const g = await getGallery(galleryId).catch(() => null)
  return Boolean(g && crewCan(s, g.projectId))
}

/**
 * The back-office pages a contractor may open: their crew pages, the review room of an assigned
 * project, and the galleries (and previews) of assigned projects. Anything else goes to /admin/crew.
 */
export async function crewPathOk(s: AdminSession, path: string) {
  if (path === '/admin/crew' || path.startsWith('/admin/crew/')) return true
  const review = /^\/admin\/review\/([^/]+)\/[^/]+\/?$/.exec(path)
  if (review) return crewCan(s, decode(review[1]))
  const gallery = /^\/admin\/galleries\/([^/]+)(\/preview)?\/?$/.exec(path)
  if (gallery) return crewCanGallery(s, decode(gallery[1]))
  return false
}
