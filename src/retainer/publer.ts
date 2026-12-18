import 'server-only'
import type { Network, PieceMedia, PostMetrics, PublerPiece } from './types'

/**
 * Publer, read-only. Each retainer client has its own Publer workspace; one API key (PUBLER_API_KEY,
 * set in Vercel) reads them all. Never throws to a page: every call returns what it could get plus a
 * plain-English note when something is missing or Publer didn't answer.
 *
 *   GET /posts?state[]=scheduled&state[]=published&from&to&page   (page starts at 0)
 *   GET /accounts                                                   (account id → network and name)
 *   GET /analytics/post_insights?from&to&page                       (10 a page; its ids are NOT post ids)
 *
 * Rate limit: 100 requests per 2 minutes. Posts and accounts are cached 15 minutes, insights an hour,
 * and identical requests already on their way share one answer.
 */

const BASE = 'https://app.publer.com/api/v1/'
const MAX_PAGES = 10

export const publerReady = () => Boolean(process.env.PUBLER_API_KEY)

export type PublerResult = { pieces: PublerPiece[]; note?: string }

type RawPost = {
  id: string | number
  text?: string
  url?: string
  state?: string
  type?: string
  account_id?: string | number
  scheduled_at?: string
  post_link?: string
  has_media?: boolean
  network?: string
  media?: RawMedia[]
  link?: { image_url?: string; images?: string[] }
}
type RawMedia = { id?: string; type?: string; path?: string; url?: string; thumbnail?: string; thumbnails?: { real?: string; small?: string }[] | string[]; default_thumbnail?: number }
type RawAccount = { id: string | number; provider?: string; name?: string; type?: string }
type RawInsight = {
  id?: number
  text?: string
  scheduled_at?: string
  post_type?: string
  account_id?: string | number
  analytics?: {
    reach?: number
    engagement?: number
    engagement_rate?: number
    likes?: number
    comments?: number
    shares?: number
    saves?: number
    video_views?: number
    link_clicks?: number
    post_clicks?: number
  }
}

class PublerError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

const inflight = new Map<string, Promise<unknown>>()

async function get<T>(path: string, workspaceId: string, revalidate: number): Promise<T> {
  const url = BASE + path
  const dedupe = `${workspaceId}|${url}`
  const running = inflight.get(dedupe)
  if (running) return running as Promise<T>
  const job = (async () => {
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer-API ${process.env.PUBLER_API_KEY}`,
        'Publer-Workspace-Id': workspaceId,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      next: { revalidate },
    })
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string; errors?: unknown[] } | null
      const msg = body?.error ?? (Array.isArray(body?.errors) ? body.errors.map(String).join('; ') : '') ?? ''
      throw new PublerError(res.status, String(msg).slice(0, 200))
    }
    return (await res.json()) as T
  })().finally(() => inflight.delete(dedupe))
  inflight.set(dedupe, job)
  return job
}

const noteFor = (e: unknown) => {
  if (e instanceof PublerError) {
    if (e.status === 429) return 'Publer is busy right now (too many requests). Social posts will show again in a few minutes.'
    if (e.status === 401 || e.status === 403) return 'Publer turned the connection down: check the API key and the workspace id.'
    return `Publer didn’t answer properly (${e.status}). Social posts may be missing for now.`
  }
  return 'Publer couldn’t be reached. Social posts may be missing for now.'
}

/* ── Shaping ─────────────────────────────────────────────────────────── */

const NETWORKS: Network[] = ['instagram', 'facebook', 'linkedin', 'tiktok', 'youtube', 'twitter', 'threads', 'pinterest', 'google', 'bluesky', 'mastodon']

export function toNetwork(raw?: string): Network {
  const s = (raw ?? '').toLowerCase()
  if (s === 'x' || s.startsWith('twitter')) return 'twitter'
  if (s.startsWith('ig') || s.includes('instagram')) return 'instagram'
  if (s.startsWith('fb') || s.includes('facebook')) return 'facebook'
  if (s.includes('linkedin')) return 'linkedin'
  if (s.includes('google') || s === 'gmb') return 'google'
  return NETWORKS.find((n) => s.includes(n)) ?? 'other'
}

/** Publer's states: published, published_posted, scheduled, scheduled_approved… Drafts and failures are skipped. */
function toState(raw?: string): PublerPiece['state'] | null {
  const s = (raw ?? '').toLowerCase()
  if (s.startsWith('published') || s === 'posted') return 'published'
  if (s.startsWith('scheduled')) return 'scheduled'
  return null
}

export const normText = (t?: string) => (t ?? '').trim().replace(/\s+/g, ' ').slice(0, 200)

const METRIC_KEYS: [keyof NonNullable<RawInsight['analytics']>, keyof PostMetrics][] = [
  ['reach', 'reach'],
  ['engagement', 'engagement'],
  ['likes', 'likes'],
  ['comments', 'comments'],
  ['shares', 'shares'],
  ['saves', 'saves'],
  ['video_views', 'videoViews'],
  ['link_clicks', 'linkClicks'],
]

function addMetrics(into: PostMetrics, a: NonNullable<RawInsight['analytics']>) {
  for (const [from, to] of METRIC_KEYS) {
    // Publer sends some numbers as strings ("1,204"), and a few as { value } objects.
    const raw: unknown = a[from]
    const v = typeof raw === 'number' ? raw
      : typeof raw === 'string' ? Number(raw.replace(/[,\s]/g, ''))
      : raw && typeof raw === 'object' && 'value' in raw ? Number((raw as { value: unknown }).value)
      : NaN
    if (Number.isFinite(v)) into[to] = (into[to] ?? 0) + v
  }
}

type Flat = { post: RawPost; state: PublerPiece['state']; at: string; text: string; network: Network; accountName?: string; metrics?: PostMetrics }

/** Same text, scheduled within the same hour → one piece across several networks. */
export function groupPieces(flat: Flat[]): PublerPiece[] {
  const sorted = [...flat].sort((a, b) => a.at.localeCompare(b.at))
  const groups: { key: string; first: number; items: Flat[] }[] = []
  for (const f of sorted) {
    const key = normText(f.text).toLowerCase()
    const t = Date.parse(f.at)
    const g = groups.find((x) => x.key === key && Math.abs(t - x.first) < 3_600_000)
    if (g) g.items.push(f)
    else groups.push({ key, first: t, items: [f] })
  }
  return groups.map(({ items }) => {
    const published = items.filter((i) => i.state === 'published')
    let metrics: PostMetrics | undefined
    for (const i of published) {
      if (!i.metrics) continue
      metrics ??= {}
      for (const [k, v] of Object.entries(i.metrics)) if (typeof v === 'number') metrics[k as keyof PostMetrics] = (metrics[k as keyof PostMetrics] ?? 0) + v
    }
    if (metrics && metrics.reach && metrics.engagement !== undefined) metrics.engagementRate = Math.round((metrics.engagement / metrics.reach) * 10000) / 100
    return {
      id: String(items[0].post.id),
      text: items[0].text,
      at: items[0].at,
      state: published.length ? 'published' : 'scheduled',
      postType: items[0].post.type,
      networks: items.map((i) => ({ network: i.network, accountName: i.accountName, link: i.post.post_link || undefined, postId: String(i.post.id) })),
      ...(metrics ? { metrics } : {}),
      media: items.map((i) => mediaOf(i.post)).find((m) => m.length) ?? [],
    }
  })
}

const httpsUrl = (u?: string) => (typeof u === 'string' && /^https:\/\//i.test(u) ? u : undefined)

/** Publer's media (or a link preview image) as calendar thumbnails. Only https urls are kept. */
export function mediaOf(post: RawPost): PieceMedia[] {
  const out: PieceMedia[] = []
  for (const m of post.media ?? []) {
    const url = httpsUrl(m.path) ?? httpsUrl(m.url)
    if (!url) continue
    const video = (m.type ?? '').toLowerCase().includes('video') || /\.(mp4|mov|m4v|webm)(\?|$)/i.test(url)
    const t0 = Array.isArray(m.thumbnails) ? m.thumbnails[m.default_thumbnail ?? 0] ?? m.thumbnails[0] : undefined
    const thumb = httpsUrl(m.thumbnail) ?? httpsUrl(typeof t0 === 'string' ? t0 : (t0?.real ?? t0?.small))
    out.push({ kind: video ? 'video' : 'image', url, ...(thumb ? { thumb } : {}) })
  }
  if (!out.length) {
    const img = httpsUrl(post.link?.image_url) ?? httpsUrl(post.link?.images?.[0])
    if (img) out.push({ kind: 'image', url: img })
  }
  return out.slice(0, 10)
}

/* ── Calls ───────────────────────────────────────────────────────────── */

async function allPages<T>(workspaceId: string, path: (page: number) => string, revalidate: number, pick: (r: unknown) => { list: T[]; totalPages?: number; total?: number; perPage?: number }) {
  const out: T[] = []
  for (let page = 0; page < MAX_PAGES; page++) {
    const r = pick(await get<unknown>(path(page), workspaceId, revalidate))
    out.push(...r.list)
    const pages = r.totalPages ?? (r.total !== undefined && r.perPage ? Math.ceil(r.total / r.perPage) : undefined)
    if (!r.list.length || (pages !== undefined && page + 1 >= pages)) break
    if (pages === undefined && r.total !== undefined && out.length >= r.total) break
  }
  return out
}

async function accountsOf(workspaceId: string) {
  const list = await get<RawAccount[] | { accounts?: RawAccount[] }>('accounts', workspaceId, 900)
  const arr = Array.isArray(list) ? list : (list.accounts ?? [])
  return new Map(arr.map((a) => [String(a.id), a]))
}

async function insightsOf(workspaceId: string, from: string, to: string) {
  return allPages<RawInsight>(workspaceId, (page) => `analytics/post_insights?from=${from}&to=${to}&page=${page}`, 3600, (r) => {
    const o = r as { posts?: RawInsight[]; total?: number }
    return { list: o.posts ?? [], total: o.total, perPage: 10 }
  })
}

/**
 * Scheduled and published posts between two dates (YYYY-MM-DD, inclusive), grouped into pieces, with
 * metrics for published posts when Publer has them. Pass `insights: false` to skip the analytics calls.
 */
export async function publerPieces(workspaceId: string | undefined, from: string, to: string, opts: { insights?: boolean } = {}): Promise<PublerResult> {
  if (!publerReady()) return { pieces: [], note: 'Publer isn’t connected yet, so social posts don’t show here.' }
  if (!workspaceId?.trim()) return { pieces: [], note: 'No Publer workspace is set for this client yet, so social posts don’t show here.' }
  const ws = workspaceId.trim()
  try {
    const [posts, accounts] = await Promise.all([
      allPages<RawPost>(ws, (page) => `posts?state[]=scheduled&state[]=published&from=${from}&to=${to}&page=${page}`, 900, (r) => {
        const o = r as { posts?: RawPost[]; total?: number; per_page?: number; total_pages?: number }
        return { list: o.posts ?? [], totalPages: o.total_pages, total: o.total, perPage: o.per_page }
      }),
      accountsOf(ws).catch(() => new Map<string, RawAccount>()),
    ])
    // The list leaves media out: read each post that has some (cached a day; media rarely changes).
    // One post per group is enough, so skip posts whose text+hour twin already has media.
    const need = posts.filter((p) => (p.has_media || p.type === 'photo' || p.type === 'video' || p.type === 'reel' || p.type === 'carousel') && !(p.media?.length) && toState(p.state))
    const seen = new Set<string>()
    const pick = need.filter((p) => {
      const k = `${normText(p.text).toLowerCase()}|${(p.scheduled_at ?? '').slice(0, 13)}`
      if (seen.has(k)) return false
      seen.add(k)
      return true
    }).slice(0, 40)
    const details = await Promise.all(pick.map((p) => get<RawPost>(`posts/${encodeURIComponent(String(p.id))}`, ws, 86400).catch(() => null)))
    const mediaById = new Map(pick.map((p, i) => [String(p.id), details[i]] as const))
    const mediaByKey = new Map<string, RawPost>()
    for (const p of pick) {
      const d = mediaById.get(String(p.id))
      if (d) mediaByKey.set(`${normText(p.text).toLowerCase()}|${(p.scheduled_at ?? '').slice(0, 13)}`, d)
    }
    for (const p of posts) {
      if (p.media?.length) continue
      const d = mediaById.get(String(p.id)) ?? mediaByKey.get(`${normText(p.text).toLowerCase()}|${(p.scheduled_at ?? '').slice(0, 13)}`)
      if (d?.media?.length) p.media = d.media
      if (d?.link && !p.link) p.link = d.link
    }

    const flat: Flat[] = []
    for (const post of posts) {
      const state = toState(post.state)
      if (!state || !post.scheduled_at) continue
      const acct = post.account_id !== undefined ? accounts.get(String(post.account_id)) : undefined
      flat.push({ post, state, at: new Date(post.scheduled_at).toISOString(), text: post.text ?? '', network: toNetwork(post.network ?? acct?.provider), accountName: acct?.name })
    }

    let note: string | undefined
    if (opts.insights !== false && flat.some((f) => f.state === 'published')) {
      try {
        const insights = await insightsOf(ws, from, to)
        // Insight ids aren't post ids. Match on account first, then the closest time (published time can
        // drift from the scheduled one), preferring a text match. Each insight is used once.
        const used = new Set<RawInsight>()
        const key = (t?: string) => normText(t).replace(/[^\p{L}\p{N} ]/gu, '').slice(0, 24).toLowerCase()
        let matched = 0
        for (const f of flat) {
          if (f.state !== 'published') continue
          const at = new Date(f.at).getTime()
          const k = key(f.text)
          const near = insights
            .filter((i) => !used.has(i) && String(i.account_id) === String(f.post.account_id) && i.scheduled_at && Math.abs(new Date(i.scheduled_at).getTime() - at) < 6 * 3600_000)
            .sort((a, b) => Number(key(b.text) === k) - Number(key(a.text) === k) || Math.abs(new Date(a.scheduled_at!).getTime() - at) - Math.abs(new Date(b.scheduled_at!).getTime() - at))
          const hit = near.find((i) => key(i.text) === k) ?? (near.length === 1 ? near[0] : undefined)
          if (hit?.analytics) {
            used.add(hit)
            addMetrics((f.metrics = {}), hit.analytics)
            matched++
          }
        }
        const sample = insights.find((i) => i.analytics)?.analytics
        if (sample) console.log('[publer] insight shape', Object.entries(sample).slice(0, 12).map(([k, v]) => `${k}:${typeof v}`).join(' '))
        console.log(`[publer] insights ${insights.length}, published ${flat.filter((f) => f.state === 'published').length}, matched ${matched}`)
      } catch (e) {
        console.error('[publer] insights failed', e)
        note = 'Publer’s numbers (reach, engagement) couldn’t be loaded just now.'
      }
    }
    return { pieces: groupPieces(flat), ...(note ? { note } : {}) }
  } catch (e) {
    console.error('[publer] posts failed', e)
    return { pieces: [], note: noteFor(e) }
  }
}

/** The Publer workspaces this API key can read, for the back-office picker. Empty when Publer isn't connected or didn't answer. */
export async function publerWorkspaces(): Promise<{ id: string; name: string }[]> {
  if (!publerReady()) return []
  try {
    const res = await fetch(BASE + 'workspaces', {
      headers: { Authorization: `Bearer-API ${process.env.PUBLER_API_KEY}`, Accept: 'application/json' },
      next: { revalidate: 900 },
    })
    if (!res.ok) return []
    const body = (await res.json()) as { id?: string | number; name?: string }[] | { workspaces?: { id?: string | number; name?: string }[] }
    const list = Array.isArray(body) ? body : (body.workspaces ?? [])
    return list.filter((w) => w.id !== undefined).map((w) => ({ id: String(w.id), name: w.name?.trim() || String(w.id) }))
  } catch (e) {
    console.error('[publer] workspaces failed', e)
    return []
  }
}
