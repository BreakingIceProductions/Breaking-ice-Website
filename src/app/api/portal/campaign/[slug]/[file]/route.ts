import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { getSession } from '@/portal/auth'
import { getAccess } from '@/portal/data'
import { CAMPAIGNS } from '@/campaigns/data'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const TYPES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.pdf': 'application/pdf', '.svg': 'image/svg+xml' }

/** One campaign file, only for a signed-in contact of that campaign's client. Only files the campaign lists. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string; file: string }> }) {
  const { slug, file } = await params
  const c = CAMPAIGNS.find((x) => x.slug === slug)
  const listed = c && [...c.options.flatMap((o) => [o.full, o.one]), c.sheet?.file].includes(file)
  if (!c || !listed) return new Response('Not found', { status: 404 })
  const session = await getSession()
  if (!session) return new Response('Not found', { status: 404 })
  const { clients } = await getAccess(session)
  if (!clients.some((x) => x._id === c.clientId)) return new Response('Not found', { status: 404 })
  const ext = path.extname(file).toLowerCase()
  const body = await readFile(path.join(process.cwd(), 'src/campaigns/assets', c.slug, path.basename(file)))
  const headers: Record<string, string> = { 'Content-Type': TYPES[ext] ?? 'application/octet-stream', 'Cache-Control': 'private, max-age=3600' }
  if (ext === '.pdf') headers['Content-Disposition'] = `attachment; filename="${(c.sheet?.name ?? file).replace(/"/g, '')}"`
  return new Response(new Uint8Array(body), { headers })
}
