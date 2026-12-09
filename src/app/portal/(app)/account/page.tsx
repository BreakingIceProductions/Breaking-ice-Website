import { recentEmailSignIn } from '@/portal/auth'
import { requireAccess } from '@/portal/current'
import { PasswordSettings } from '@/portal/password-settings'
import { passwordSetAt } from '@/portal/passwords'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Password and sign-in' }

export default async function Account() {
  const { session } = await requireAccess()
  const off = Boolean(session.demo || session.preview)
  const setAt = off ? null : await passwordSetAt(session.email)

  return (
    <div className="wrap p-home">
      <section className="p-hello">
        <span className="eyebrow">Your account</span>
        <h1 className="h1">Password and sign-in</h1>
        <p className="body-lg muted" style={{ margin: 0 }}>
          You can always sign in with a link or code emailed to <strong>{session.email}</strong>. A password is optional: set one if you’d rather not wait for an email.
        </p>
      </section>
      {off ? (
        <p className="notice" role="status">{session.preview ? 'Passwords are the client’s own, so they can’t be set while viewing as a client.' : 'Passwords are off in the sample project.'}</p>
      ) : (
        <PasswordSettings email={session.email} setAt={setAt} recent={recentEmailSignIn(session)} />
      )}
    </div>
  )
}
