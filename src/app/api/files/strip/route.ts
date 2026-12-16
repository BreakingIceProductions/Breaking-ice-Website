import { json } from '@/portal/http'
import { headObject, presignPut, r2Ready, r2ThumbUrl } from '@/portal/r2'
import { playUrl, resolveReview } from '@/portal/review'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * The hover-scrub strip (24 frames side by side in one JPEG), kept next to the review copy in R2.
 * GET: its address if it exists. GET &make=1 (Josh only): the video's address, so his browser can
 * build a missing one. POST (Josh only): an upload address for the strip it built. Clients never build.
 */
const stripKey = (videoKey: string) => videoKey.replace(/\/[^/]+$/, '/strip.jpg')

async function target(req: Request) {
  const q = new URL(req.url).searchParams
  const r = await resolveReview(req, { via: q.get('via'), project: q.get('project'), key: q.get('key') })
  if (!r?.target.d.r2Key || r.target.d.host !== 'r2' || r.target.sample) return null
  return { r, key: stripKey(r.target.d.r2Key), make: q.get('make') === '1' }
}

export async function GET(req: Request) {
  const t = await target(req)
  if (!t || !r2Ready()) return json({ ok: false }, 404)
  if (t.make) {
    if (t.r.viewer.kind !== 'admin' || !t.r.viewer.canComment) return json({ ok: false }, 404)
    const src = playUrl(t.r.target)
    return src ? json({ ok: true, src }) : json({ ok: false }, 404)
  }
  const size = await headObject(t.key).catch(() => 0)
  return size ? json({ ok: true, url: r2ThumbUrl(t.key) }) : json({ ok: false }, 404)
}

export async function POST(req: Request) {
  const t = await target(req)
  if (!t || !r2Ready() || t.r.viewer.kind !== 'admin' || !t.r.viewer.canComment) return json({ ok: false }, 404)
  return json({ ok: true, url: presignPut(t.key, 600) })
}
