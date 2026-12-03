import { randomBytes } from 'node:crypto'
import { adminFromRequest } from '@/admin/auth'
import { SITE_URL } from '@/lib/site'
import { normEmail, signLinkToken } from '@/portal/auth'
import { portalReady } from '@/portal/config'
import { findClientsByEmail, portalClient } from '@/portal/data'
import { json } from '@/portal/http'

export const runtime = 'nodejs'

/** How long a one-time link stays good if nobody opens it. */
const HOURS = 72
/** A week link works as often as they like until it runs out, like the link in a quote email. */
const WEEK_HOURS = 7 * 24

/**
 * A sign-in link for one client contact, for when the sign-in email doesn't reach them
 * (a company filter, usually). Josh copies it and sends it himself. It works once, then stops,
 * unless he asks for a week link ({ week: true }).
 */
export async function POST(req: Request) {
  const admin = await adminFromRequest(req)
  if (!admin) return json({ ok: false, error: 'signed-out' }, 401)
  const body = await req.json().catch(() => ({}))
  const email = normEmail(String(body.email ?? '')).slice(0, 200)
  if (!email) return json({ ok: false, error: 'invalid', message: 'This person has no email.' }, 400)
  if (admin.sample) return json({ ok: true, sample: true, url: `${SITE_URL}/portal/auth?token=sample`, hours: HOURS })
  if (!portalReady()) return json({ ok: false, error: 'not-configured', message: 'The portal isn’t set up yet.' }, 503)
  if (!(await findClientsByEmail(email)).length) return json({ ok: false, error: 'not-contact', message: 'That email isn’t a contact on any client, so the link wouldn’t let them in.' }, 400)

  if (body.week === true) {
    const token = await signLinkToken(email, '/portal', WEEK_HOURS * 60)
    return json({ ok: true, url: `${SITE_URL}/portal/auth?token=${encodeURIComponent(token)}`, hours: WEEK_HOURS, week: true })
  }

  const id = randomBytes(12).toString('base64url')
  const now = Date.now()
  await portalClient.create({
    _id: `signInLink.${id}`,
    _type: 'signInLink',
    email,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + HOURS * 3600_000).toISOString(),
    createdBy: admin.email,
  })
  const token = await signLinkToken(email, '/portal', HOURS * 60, id)
  return json({ ok: true, url: `${SITE_URL}/portal/auth?token=${encodeURIComponent(token)}`, hours: HOURS })
}
