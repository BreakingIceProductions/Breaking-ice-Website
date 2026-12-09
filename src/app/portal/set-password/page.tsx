import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Logo, Mark } from '@/components/brand'
import { ThemeToggle } from '@/components/theme-toggle'
import { recentEmailSignIn } from '@/portal/auth'
import { requireAccountAccess } from '@/portal/current'
import { getPortalSettings, portalImage } from '@/portal/data'
import { hasPassword } from '@/portal/passwords'
import { SetPasswordForm } from '@/portal/set-password-form'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Choose a password' }

type Props = { searchParams: Promise<Record<string, string | undefined>> }

/**
 * Where someone lands after signing in with a temporary password (they must choose their own),
 * or after an email sign-in when they don't have a password yet (they can skip).
 */
export default async function SetPassword({ searchParams }: Props) {
  const sp = await searchParams
  const next = sp.next?.startsWith('/portal') && !sp.next.startsWith('/portal/set-password') ? sp.next : '/portal'
  const { session, name } = await requireAccountAccess()
  if (session.demo || session.preview) redirect('/portal')
  const temporary = session.method === 'temporary'
  // Only straight after a sign-in; later on, passwords are changed from the account page.
  if (!recentEmailSignIn(session)) redirect('/portal/account')
  if (!temporary && (await hasPassword(session.email))) redirect(next)
  const ps = await getPortalSettings()
  const img = portalImage(ps.signInImage, 1400, 1600)

  return (
    <div className="signin">
      <div className="signin-art dark shard-field" aria-hidden="true">
        {img && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt="" className="signin-img" />
        )}
        <div className="signin-art-inner">
          <Mark size={72} right="var(--warm-white)" />
          <p className="quote">Every version, every file, every date, in one place.</p>
        </div>
      </div>
      <main id="main" className="signin-panel">
        <div className="signin-top">
          <Link href="/" className="logo-link" aria-label="Breaking Ice Productions, home">
            <Logo className="logo-for-light" height={32} />
            <Logo tone="dark" className="logo-for-dark" height={32} />
          </Link>
          <ThemeToggle />
        </div>
        <div className="signin-body">
          <span className="eyebrow">Client portal</span>
          <SetPasswordForm email={session.email} name={name} temporary={temporary} next={next} />
        </div>
      </main>
    </div>
  )
}
