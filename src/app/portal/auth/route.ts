import { afterEmailSignIn } from '@/portal/passwords'
import { NextResponse } from 'next/server'
import { readLinkToken, startSession } from '@/portal/auth'
import { findClientsByEmail, portalClient } from '@/portal/data'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * A one-time link (made in the back office) works once: the first visit marks it used.
 * The revision check means two visits at the same moment can't both get in.
 */
async function claimOnce(id: string, email: string): Promise<boolean> {
  try {
    const doc = await portalClient.fetch<{ _rev: string; email: string; usedAt?: string } | null>(`*[_id == $id][0]{_rev, email, usedAt}`, { id: `signInLink.${id}` })
    if (!doc || doc.usedAt || doc.email !== email) return false
    await portalClient.patch(`signInLink.${id}`).ifRevisionId(doc._rev).set({ usedAt: new Date().toISOString() }).commit()
    return true
  } catch (e) {
    console.error('[portal] one-time link check failed', e)
    return false
  }
}

const fail = (url: URL) => NextResponse.redirect(new URL('/portal/sign-in?error=link', url), 303)

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/**
 * Mail filters (Microsoft Safe Links and the like) open links before the person does,
 * which would use up a one-time link. So a one-time link opens this page first, and only
 * the button press signs in.
 */
function confirmPage(token: string) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Breaking Ice client portal</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#FAF7F2;color:#18202F;font-family:Archivo,system-ui,-apple-system,'Segoe UI',sans-serif}main{max-width:420px;padding:32px 24px;text-align:center}h1{font-size:24px;line-height:30px;margin:0 0 12px}p{margin:0 0 24px;line-height:22px;color:#4A5468}button{font:inherit;font-weight:600;border:0;background:#18202F;color:#FAF7F2;padding:14px 28px;cursor:pointer}button:hover{background:#A85F2E}</style></head>
<body><main><h1>Breaking Ice client portal</h1><p>This link signs you in once, on this device.</p><form method="post"><input type="hidden" name="token" value="${esc(token)}"><button type="submit">Open your portal</button></form></main></body></html>`
  return new NextResponse(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } })
}

/** The button in a sign-in or "new version" email lands here, and so does a one-time link. */
export async function GET(req: Request) {
  const url = new URL(req.url)
  const token = url.searchParams.get('token') ?? ''
  const t = await readLinkToken(token)
  if (!t || !(await findClientsByEmail(t.email)).length) return fail(url)
  if (t.once) return confirmPage(token)
  await startSession(t.email)
  return NextResponse.redirect(new URL(await afterEmailSignIn(t.email, t.next), url), 303)
}

/** The button on the one-time link page. */
export async function POST(req: Request) {
  const url = new URL(req.url)
  const form = await req.formData().catch(() => null)
  const t = await readLinkToken(String(form?.get('token') ?? ''))
  if (!t?.once || !(await findClientsByEmail(t.email)).length || !(await claimOnce(t.once, t.email))) return fail(url)
  await startSession(t.email)
  return NextResponse.redirect(new URL(await afterEmailSignIn(t.email, t.next), url), 303)
}
