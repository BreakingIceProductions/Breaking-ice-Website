import { recentEmailSignIn } from '@/portal/auth'
import { requireAccess } from '@/portal/current'
import { PasswordSettings } from '@/portal/password-settings'
import { passwordStatus } from '@/portal/passwords'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Password and sign-in' }

export default async function Account() {
  const { session } = await requireAccess()
  const off = Boolean(session.demo || session.preview)
  const status = off ? null : await passwordStatus(session.email)
  // A temporary password from Josh isn't theirs yet: they choose one here as if they had none.
  const setAt = status?.state === 'set' ? status.setAt : null

  return (
    <div className="wrap p-home">
      <section className="p-hello">
        <span className="eyebrow">Your account</span>
        <h1 className="h1">Password and sign-in</h1>
        <p className="body-lg muted" style={{ margin: 0 }}>
          Sign in with your email and password. If you forget it, we can email a code to <strong>{session.email}</strong>, or Breaking Ice can give you a temporary one.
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
