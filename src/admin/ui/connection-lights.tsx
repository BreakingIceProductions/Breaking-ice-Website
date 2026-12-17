import Link from 'next/link'
import { googleOAuthReady, ticktickReady, zohoReady } from '@/admin/config'
import { googleConnection, hasGmailScope } from '@/admin/gcal'
import { zohoConnection, zohoNeedsReconnect } from '@/admin/zoho'
import { wisprConnection, wisprReady } from '@/admin/wispr'
import { ticktickConnection } from '@/admin/ticktick'
import { portalEnv, stripeReady } from '@/portal/config'
import { r2Ready } from '@/portal/r2'

type Light = { name: string; tone: 'on' | 'warn' | 'off'; note: string }

/**
 * Bottom of the sidebar: a dot per connection, green when it works, red when it's set up but signed out or needs a
 * reconnect, grey when it isn't set up. The whole panel opens Settings, where each one is fixed.
 */
export async function ConnectionLights() {
  const [gcal, zoho, wispr, tt] = await Promise.all([
    googleConnection().catch(() => null),
    zohoConnection().catch(() => null),
    wisprConnection().catch(() => null),
    ticktickConnection().catch(() => null),
  ])
  const signed = (c: unknown, ready: boolean, ok = 'Connected'): Pick<Light, 'tone' | 'note'> =>
    c ? { tone: 'on', note: ok } : ready ? { tone: 'warn', note: 'Signed out' } : { tone: 'off', note: 'Not set up' }
  const lights: Light[] = [
    { name: 'Calendar', ...signed(gcal, googleOAuthReady()) },
    { name: 'Gmail', ...(gcal && !hasGmailScope(gcal) ? { tone: 'warn' as const, note: 'Needs reconnect' } : signed(gcal, googleOAuthReady())) },
    { name: 'Zoho Books', ...(zoho && zohoNeedsReconnect(zoho) ? { tone: 'warn' as const, note: 'Needs reconnect' } : signed(zoho, zohoReady())) },
    { name: 'Stripe', ...(stripeReady() ? { tone: 'on' as const, note: 'Ready' } : { tone: 'off' as const, note: 'Not set up' }) },
    { name: 'Email sending', ...(portalEnv.resendKey ? { tone: 'on' as const, note: 'Ready' } : { tone: 'off' as const, note: 'Not set up' }) },
    { name: 'Review storage', ...(r2Ready() ? { tone: 'on' as const, note: 'Ready' } : { tone: 'off' as const, note: 'Not set up' }) },
    { name: 'Wispr Flow', ...signed(wispr, wisprReady()) },
    { name: 'TickTick', ...signed(tt, ticktickReady()) },
  ]
  const bad = lights.filter((l) => l.tone === 'warn').length
  return (
    <Link href="/admin/settings" className="a-conns" aria-label={`Connections: ${bad ? `${bad} need${bad === 1 ? 's' : ''} you` : 'all working'}. Open Settings`}>
      <span className="a-conns-head"><span className="a-nav-text">Connections</span>{bad > 0 && <span className="a-conns-bad a-nav-text">{bad} need you</span>}</span>
      <ul>
        {lights.map((l) => (
          <li key={l.name} title={`${l.name}: ${l.note}`}>
            <span className={`a-conn-dot is-${l.tone}`} aria-hidden="true" />
            <span className="a-nav-text">{l.name}</span>
            <span className="a-nav-text a-conn-note">{l.note}</span>
          </li>
        ))}
      </ul>
    </Link>
  )
}
