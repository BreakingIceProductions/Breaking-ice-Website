import 'server-only'
import type { PieceMedia, PublerPiece } from './types'

/**
 * Real post images from Meta (Instagram + Facebook Pages), because Publer's CDN won't serve its
 * files to other sites. Read-only. Needs META_ACCESS_TOKEN in Vercel: a long-lived user or system
 * user token with pages_show_list, pages_read_engagement and instagram_basic. One token covers every
 * Page the account manages, so it serves all retainer clients. Never throws: no token, a Meta error
 * or no match all leave the pieces as they were.
 */

const GRAPH = 'https://graph.facebook.com/v21.0/'
const TOKEN = () => process.env.META_ACCESS_TOKEN?.trim()
export const metaReady = () => Boolean(TOKEN())

type Img = { url: string; video?: boolean }
type Found = { at: number; permalink?: string; network: 'instagram' | 'facebook'; images: Img[] }

async function graph<T>(path: string, token: string, revalidate: number): Promise<T> {
  const sep = path.includes('?') ? '&' : '?'
  const r = await fetch(`${GRAPH}${path}${sep}access_token=${encodeURIComponent(token)}`, { next: { revalidate } })
  if (!r.ok) throw new Error(`meta ${r.status}`)
  return r.json() as Promise<T>
}

type Page = { id: string; name?: string; access_token?: string; instagram_business_account?: { id: string } }

async function pages(token: string): Promise<Page[]> {
  const r = await graph<{ data?: Page[] }>('me/accounts?fields=id,name,access_token,instagram_business_account&limit=100', token, 3600)
  return r.data ?? []
}

type IgMedia = { id: string; media_type?: string; media_url?: string; thumbnail_url?: string; permalink?: string; timestamp?: string; children?: { data?: IgMedia[] } }

async function igMedia(igId: string, token: string, since: number, until: number): Promise<Found[]> {
  const fields = 'id,media_type,media_url,thumbnail_url,permalink,timestamp,children{media_type,media_url,thumbnail_url}'
  const out: Found[] = []
  let path: string | undefined = `${igId}/media?fields=${encodeURIComponent(fields)}&limit=50`
  for (let page = 0; path && page < 4; page++) {
    const r: { data?: IgMedia[]; paging?: { next?: string } } = await graph(path, token, 900)
    for (const m of r.data ?? []) {
      const at = m.timestamp ? Date.parse(m.timestamp) : NaN
      if (!Number.isFinite(at)) continue
      if (at > until) continue
      if (at < since) { path = undefined; break }
      const items = m.children?.data?.length ? m.children.data : [m]
      const images = items
        .map((c): Img | null => {
          const video = c.media_type === 'VIDEO'
          const url = video ? c.thumbnail_url : c.media_url
          return url ? { url, video } : null
        })
        .filter((x): x is Img => !!x)
      if (images.length) out.push({ at, permalink: m.permalink, network: 'instagram', images })
    }
    const next = r.paging?.next
    path = path && next ? next.replace(GRAPH, '').replace(/[?&]access_token=[^&]*/, '') : undefined
  }
  return out
}

type FbImage = { src?: string }
type FbAttach = { media_type?: string; media?: { image?: FbImage }; subattachments?: { data?: FbAttach[] } }
type FbPost = { id: string; created_time?: string; permalink_url?: string; full_picture?: string; attachments?: { data?: FbAttach[] } }

async function fbPosts(pageId: string, pageToken: string, since: number, until: number): Promise<Found[]> {
  const fields = 'id,created_time,permalink_url,full_picture,attachments{media_type,media,subattachments{media_type,media}}'
  const r = await graph<{ data?: FbPost[] }>(
    `${pageId}/posts?fields=${encodeURIComponent(fields)}&since=${Math.floor(since / 1000)}&until=${Math.floor(until / 1000)}&limit=100`,
    pageToken,
    900,
  )
  const out: Found[] = []
  for (const p of r.data ?? []) {
    const at = p.created_time ? Date.parse(p.created_time) : NaN
    if (!Number.isFinite(at)) continue
    const att = p.attachments?.data?.[0]
    const subs = att?.subattachments?.data?.length ? att.subattachments.data : att ? [att] : []
    let images = subs
      .map((s): Img | null => (s.media?.image?.src ? { url: s.media.image.src, video: s.media_type === 'video' } : null))
      .filter((x): x is Img => !!x)
    if (!images.length && p.full_picture) images = [{ url: p.full_picture }]
    if (images.length) out.push({ at, permalink: p.permalink_url, network: 'facebook', images })
  }
  return out
}

const norm = (u?: string) => (u ?? '').replace(/^https?:\/\/(www\.|m\.)?/, '').replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase()

/** Fill each piece's media with Meta's images, matching on the post link, else the nearest time. */
export async function withMetaImages(pieces: PublerPiece[], fromIso: string, toIso: string): Promise<PublerPiece[]> {
  const token = TOKEN()
  if (!token || !pieces.some((p) => p.state === 'published')) return pieces
  const since = Date.parse(fromIso) - 86400_000
  const until = Date.parse(toIso) + 86400_000
  try {
    const ps = await pages(token)
    const lists = await Promise.all(
      ps.flatMap((p) => [
        p.instagram_business_account ? igMedia(p.instagram_business_account.id, p.access_token ?? token, since, until).catch(() => []) : Promise.resolve([] as Found[]),
        fbPosts(p.id, p.access_token ?? token, since, until).catch(() => [] as Found[]),
      ]),
    )
    const found = lists.flat()
    if (!found.length) return pieces
    const used = new Set<Found>()
    return pieces.map((piece) => {
      if (piece.state !== 'published') return piece
      const links = new Set(piece.networks.map((n) => norm(n.link)).filter(Boolean))
      const at = Date.parse(piece.at)
      let hit = found.find((f) => !used.has(f) && f.permalink && links.has(norm(f.permalink)))
      if (!hit) {
        const nets = new Set(piece.networks.map((n) => n.network))
        hit = found
          .filter((f) => !used.has(f) && nets.has(f.network) && Math.abs(f.at - at) < 20 * 60_000)
          .sort((a, b) => Number(b.network === 'instagram') - Number(a.network === 'instagram') || Math.abs(a.at - at) - Math.abs(b.at - at))[0]
      }
      if (!hit) return piece
      used.add(hit)
      const media: PieceMedia[] = hit.images.slice(0, 10).map((i) => (i.video ? { kind: 'video', url: i.url, thumb: i.url } : { kind: 'image', url: i.url }))
      return { ...piece, media }
    })
  } catch (e) {
    console.error('[meta] images failed', e)
    return pieces
  }
}
