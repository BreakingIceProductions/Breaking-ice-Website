'use client'

import { useState } from 'react'

const MIN = 10

type Props = { email: string; name?: string; temporary: boolean; next: string }

export function SetPasswordForm({ email, name, temporary, next }: Props) {
  const [pw, setPw] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (pw.length < MIN) return setError(`Use at least ${MIN} characters.`)
    if (pw !== again) return setError('The two passwords don’t match.')
    setBusy(true)
    try {
      const r = await fetch('/api/portal/password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw }) })
      const j = await r.json().catch(() => ({}))
      if (r.ok) return window.location.assign(next)
      setError(
        j.error === 'weak' ? j.message
        : j.error === 'signed-out' || j.error === 'recent' ? 'This page timed out. Sign in again to choose your password.'
        : j.error === 'too-many' ? 'That’s a lot of tries. Wait 15 minutes and try again.'
        : 'That didn’t save. Try again in a minute.',
      )
    } catch {
      setError('We couldn’t reach the server. Check your connection and try again.')
    }
    setBusy(false)
  }

  return (
    <div className="stack signin-step" style={{ gap: 'var(--space-6)' }}>
      <h1 className="h1">{temporary ? 'Choose your password' : `Set a password${name ? `, ${name}` : ''}`}</h1>
      <p className="muted body-lg" style={{ margin: 0 }}>
        {temporary
          ? 'The password we gave you was only for getting started. Choose your own to open your portal.'
          : 'Next time, sign in with your email and this password. No waiting for an email.'}
      </p>
      <form onSubmit={save} className="stack" style={{ gap: 'var(--space-4)' }} noValidate>
        {/* Lets password managers save it under the right account. */}
        <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
        <div className="field">
          <label htmlFor="sp-new">New password</label>
          <input id="sp-new" className="input" type="password" autoComplete="new-password" minLength={MIN} value={pw} onChange={(e) => setPw(e.target.value)} aria-describedby="sp-hint" autoFocus />
          <span id="sp-hint" className="hint">At least {MIN} characters. A short phrase is easy to remember and hard to guess.</span>
        </div>
        <div className="field">
          <label htmlFor="sp-again">Type it again</label>
          <input id="sp-again" className="input" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        </div>
        {error && <p role="alert" className="err" style={{ margin: 0 }}>{error}</p>}
        <div className="btn-row">
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : temporary ? 'Save and open my portal' : 'Set password'}</button>
          {!temporary && <a className="linklike" href={next}>Skip for now</a>}
        </div>
      </form>
    </div>
  )
}
