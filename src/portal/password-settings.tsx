'use client'

import { useState } from 'react'

const MIN = 10

type Props = { email: string; setAt: string | null; recent: boolean }

const when = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' })

/**
 * Set, change or remove the client's password. Without the current one (or a first password),
 * they confirm it's them with an emailed code first, which reuses the normal sign-in code flow.
 */
export function PasswordSettings({ email, setAt, recent }: Props) {
  const has = Boolean(setAt)
  const [mode, setMode] = useState<'idle' | 'confirm-email' | 'code'>('idle')
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  // A first password, or a reset, needs a fresh email sign-in; a change can use the current password instead.
  const needsEmail = !recent && !has

  async function call(method: 'POST' | 'DELETE', body: Record<string, string>) {
    setBusy(true)
    setError('')
    try {
      const r = await fetch('/api/portal/password', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      setBusy(false)
      if (r.ok) return true
      setError(
        j.error === 'weak' ? j.message
        : j.error === 'confirm' ? 'Your current password doesn’t match. Forgot it? Confirm with an emailed code instead.'
        : j.error === 'recent' ? 'For safety, confirm it’s you with an emailed code first.'
        : j.error === 'too-many' ? 'That’s a lot of tries. Wait 15 minutes and try again.'
        : 'That didn’t save. Try again in a minute.',
      )
      return false
    } catch {
      setBusy(false)
      setError('We couldn’t reach the server. Check your connection and try again.')
      return false
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setDone('')
    if (next.length < MIN) return setError(`Use at least ${MIN} characters.`)
    if (next !== again) return setError('The two new passwords don’t match.')
    if (await call('POST', { password: next, current })) {
      setDone(has ? 'Password changed. We’ve emailed you a note about it.' : 'Password set. Next time, choose “Use a password instead” on the sign-in page.')
      setTimeout(() => window.location.reload(), 2500)
    }
  }

  async function remove() {
    if (!window.confirm('Remove your password? You’ll sign in with emailed links and codes only.')) return
    if (await call('DELETE', { current })) {
      setDone('Password removed.')
      setTimeout(() => window.location.reload(), 2000)
    }
  }

  async function sendCode() {
    setBusy(true)
    setError('')
    const r = await fetch('/api/portal/sign-in', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, next: '/portal/account' }) }).catch(() => null)
    setBusy(false)
    if (r?.ok) setMode('code')
    else setError(r?.status === 429 ? 'That’s a lot of tries. Wait 15 minutes, then ask again.' : 'We couldn’t send the email just now. Try again in a minute.')
  }

  async function checkCode(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const r = await fetch('/api/portal/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: code.replace(/\D/g, ''), next: '/portal/account' }) }).catch(() => null)
    if (r?.ok) return window.location.reload()
    setBusy(false)
    const j = await r?.json().catch(() => ({}))
    setError(j?.error === 'locked' || j?.error === 'expired' ? 'That code can’t be used any more. Ask for a new one.' : 'That code doesn’t match. Check the newest email from us.')
  }

  const status = has ? `You have a password, set on ${when(setAt!)}.` : 'You don’t have a password yet.'

  if (needsEmail || mode !== 'idle') {
    return (
      <section className="stack" style={{ gap: 'var(--space-4)', maxWidth: 480 }} aria-labelledby="pw-h">
        <h2 id="pw-h" className="h3">{has ? 'Reset your password' : 'Set a password'}</h2>
        <p className="muted" style={{ margin: 0 }}>{status} First, confirm it’s you: we’ll email a 6-digit code to <strong>{email}</strong>.</p>
        {mode === 'code' ? (
          <form onSubmit={checkCode} className="stack" style={{ gap: 'var(--space-4)' }} noValidate>
            <div className="field">
              <label htmlFor="pw-code">Code from the email</label>
              <input id="pw-code" className="input code-input" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ''))} />
            </div>
            {error && <p role="alert" className="err" style={{ margin: 0 }}>{error}</p>}
            <div className="btn-row">
              <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Checking…' : 'Confirm'}</button>
              <button type="button" className="linklike" onClick={sendCode} disabled={busy}>Send a new code</button>
            </div>
          </form>
        ) : (
          <>
            {error && <p role="alert" className="err" style={{ margin: 0 }}>{error}</p>}
            <div className="btn-row">
              <button type="button" className="btn btn-primary" onClick={sendCode} disabled={busy}>{busy ? 'Sending…' : 'Email me a code'}</button>
              {has && <button type="button" className="linklike" onClick={() => { setMode('idle'); setError('') }}>I know my current password</button>}
            </div>
          </>
        )}
      </section>
    )
  }

  return (
    <section className="stack" style={{ gap: 'var(--space-4)', maxWidth: 480 }} aria-labelledby="pw-h">
      <h2 id="pw-h" className="h3">{has ? 'Change your password' : 'Set a password'}</h2>
      <p className="muted" style={{ margin: 0 }}>{status}</p>
      <form onSubmit={save} className="stack" style={{ gap: 'var(--space-4)' }} noValidate>
        {/* Lets password managers file the new password under the right account. */}
        <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
        {has && !recent && (
          <div className="field">
            <label htmlFor="pw-current">Current password</label>
            <input id="pw-current" className="input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
            <button type="button" className="linklike small" style={{ justifySelf: 'start' }} onClick={() => { setMode('confirm-email'); setError('') }}>Forgot it? Confirm with an emailed code</button>
          </div>
        )}
        <div className="field">
          <label htmlFor="pw-new">{has ? 'New password' : 'Password'}</label>
          <input id="pw-new" className="input" type="password" autoComplete="new-password" minLength={MIN} value={next} onChange={(e) => setNext(e.target.value)} aria-describedby="pw-hint" />
          <span id="pw-hint" className="hint">At least {MIN} characters. A short phrase is easy to remember and hard to guess.</span>
        </div>
        <div className="field">
          <label htmlFor="pw-again">Type it again</label>
          <input id="pw-again" className="input" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        </div>
        {error && <p role="alert" className="err" style={{ margin: 0 }}>{error}</p>}
        {done && <p role="status" className="notice" style={{ margin: 0 }}>{done}</p>}
        <div className="btn-row">
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : has ? 'Change password' : 'Set password'}</button>
          {has && <button type="button" className="btn btn-secondary" onClick={remove} disabled={busy}>Remove password</button>}
        </div>
      </form>
    </section>
  )
}
