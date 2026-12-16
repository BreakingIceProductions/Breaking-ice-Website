'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useNotify, useUndoable } from './confirm'
import { HelpTip, Reveal } from './help-tip'

export type GuestRow = {
  key?: string
  email: string
  name?: string
  /** "Through Nov 26", "Ended Nov 2" or "No end date". */
  when: string
  ended?: boolean
  /** Set in Vercel, so it can't be removed here. */
  fixed?: boolean
  /** A contractor: only their projects. */
  contractor?: boolean
  projectIds?: string[]
}
/** A booked, live project a contractor can be put on. */
export type CrewProjectOption = { id: string; title: string; org: string }

const LENGTHS = [
  [1, '1 day'],
  [3, '3 days'],
  [7, '1 week'],
  [14, '2 weeks'],
  [30, '30 days'],
  [90, '90 days'],
] as const

/** Checkboxes for the projects a contractor works on. */
function ProjectPicks({ options, picked, onChange, idBase, extra = [] }: { options: CrewProjectOption[]; picked: string[]; onChange: (ids: string[]) => void; idBase: string; extra?: { id: string; title: string }[] }) {
  const all = [...options, ...extra.filter((x) => !options.some((o) => o.id === x.id)).map((x) => ({ ...x, org: 'Archived or no longer booked' }))]
  if (!all.length) return <p className="small muted m0">No booked projects to pick from yet.</p>
  return (
    <fieldset className="stack gap-2" style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="small muted">Projects they work on</legend>
      {all.map((o) => (
        <label key={o.id} className="small a-check" htmlFor={`${idBase}-${o.id}`}>
          <input
            id={`${idBase}-${o.id}`}
            type="checkbox"
            checked={picked.includes(o.id)}
            onChange={(e) => onChange(e.target.checked ? [...picked, o.id] : picked.filter((x) => x !== o.id))}
          />
          {o.title} <span className="muted">· {o.org}</span>
        </label>
      ))}
    </fieldset>
  )
}

/** One contractor's projects and end date, changed in place. */
function ContractorEdit({ g, options, titles, onSave, busy }: { g: GuestRow; options: CrewProjectOption[]; titles: Map<string, string>; onSave: (body: Record<string, unknown>) => Promise<boolean>; busy: boolean }) {
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState(g.projectIds ?? [])
  const [until, setUntil] = useState('')
  if (!open) return <button type="button" className="linklike" disabled={busy} onClick={() => setOpen(true)}>Edit<span className="sr-only"> {g.name || g.email}</span></button>
  return (
    <form
      className="stack gap-2"
      style={{ flexBasis: '100%' }}
      onSubmit={async (e) => {
        e.preventDefault()
        if (await onSave({ action: 'projects', key: g.key, projectIds: picked, until: until || undefined })) setOpen(false)
      }}
    >
      <ProjectPicks options={options} picked={picked} onChange={setPicked} idBase={`ce-${g.key}`} extra={(g.projectIds ?? []).map((id) => ({ id, title: titles.get(id) ?? 'A project that’s gone' }))} />
      <div className="field">
        <label htmlFor={`ce-until-${g.key}`} className="small muted">New end date (leave empty to keep {g.when.toLowerCase()})</label>
        <input id={`ce-until-${g.key}`} className="input" type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
      </div>
      <div className="row-wrap">
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !picked.length}>Save</button>
        <button type="button" className="linklike small" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  )
}

/**
 * Add or remove view-only guests (look around, change nothing) and contractors (only their own projects).
 * `only` narrows the card to one kind: the Team page shows both, one card each.
 */
export function GuestsCard({ guests, signInUrl, canEdit, projects = [], projectTitles = {}, only }: { guests: GuestRow[]; signInUrl: string; canEdit: boolean; projects?: CrewProjectOption[]; /** Titles of every project a contractor is on, archived ones too. */ projectTitles?: Record<string, string>; only?: 'viewer' | 'contractor' }) {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [days, setDays] = useState(only === 'contractor' ? 90 : 14)
  const [role, setRole] = useState<'viewer' | 'contractor'>(only ?? 'viewer')
  const [until, setUntil] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const titles = new Map([...Object.entries(projectTitles), ...projects.map((p) => [p.id, p.title] as [string, string])])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [copied, setCopied] = useState(false)
  const [hidden, setHidden] = useState<string[]>([])
  const notify = useNotify()
  const later = useUndoable()

  // Removing hides the guest at once and offers Undo; they're signed out once the Undo has passed.
  function remove(g: GuestRow) {
    const key = g.key ?? g.email
    setHidden((h) => [...h, key])
    later(`guest-${key}`, {
      text: `Removed ${g.name || g.email}. They’re signed out in a few seconds.`,
      restore: () => setHidden((h) => h.filter((x) => x !== key)),
      commit: () =>
        void fetch('/api/admin/guests', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'remove', key: g.key }) })
          .then((r) => (r.ok ? router.refresh() : Promise.reject(new Error(String(r.status)))))
          .catch(() => {
            setHidden((h) => h.filter((x) => x !== key))
            notify({ text: `${g.name || g.email} wasn’t removed. Check your connection and try again.`, tone: 'error', retry: () => remove(g) })
          }),
    })
  }

  async function send(body: Record<string, unknown>) {
    setBusy(true)
    setMsg('')
    const r = await fetch('/api/admin/guests', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    const j = r ? await r.json().catch(() => ({})) : {}
    setBusy(false)
    if (!r?.ok) {
      setMsg(j.message || 'That didn’t save. Reload the page and try again.')
      return false
    }
    if (body.action === 'add') {
      setEmail('')
      setName('')
      setUntil('')
      setPicked([])
      setMsg('Added. Send them the sign-in link; they enter their own email there.')
    }
    if (body.action === 'projects') setMsg('Saved.')
    router.refresh()
    return true
  }

  const shown = guests.filter((g) => !hidden.includes(g.key ?? g.email) && (!only || (only === 'contractor') === Boolean(g.contractor)))
  const kind = only === 'contractor' ? 'contractors' : only === 'viewer' ? 'guests' : 'guests or contractors'

  async function copy() {
    try {
      await navigator.clipboard.writeText(signInUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setMsg(`Copy this link: ${signInUrl}`)
    }
  }

  return (
    <section className="p-card" aria-labelledby={`h-guests-${only ?? "all"}`}>
      <div className="a-card-head">
        <h2 id={`h-guests-${only ?? "all"}`} className="a-h2">{only === 'contractor' ? 'Contractors' : only === 'viewer' ? 'View-only guests' : 'Guests and contractors'}</h2>
        <button type="button" className="linklike small" onClick={copy}>{copied ? 'Copied' : 'Copy sign-in link'}</button>
      </div>
      <p className="sa-chips sd-tips m0">
        <span className="sa-chip">Ends on its own</span>
        <HelpTip label={`About ${kind}`}>Everyone signs in with their own email. View-only guests see every page and can’t change anything. Contractors see only the projects you pick: dates, cuts, client notes and galleries, never money, contacts or emails. They can upload cuts and photos, but can’t send anything to the client. Removing someone signs them out within seconds (you can undo it first), and access ends by itself on the date shown.</HelpTip>
      </p>

      <ul className="a-doc-list">
        {shown.map((g) => (
          <li key={g.key ?? g.email}>
            <span className="stack min0">
              <strong>{g.name || g.email}{!only && <span className="small muted"> · {g.contractor ? 'Contractor' : 'View only'}</span>}</strong>
              {g.name && <span className="small muted">{g.email}</span>}
              {g.contractor && (
                <span className="small muted">
                  {(g.projectIds ?? []).length
                    ? (g.projectIds ?? []).map((id, n) => (
                        <span key={id}>
                          {n > 0 && ', '}
                          {titles.has(id) ? <Link className="text-link" href={`/admin/projects/${encodeURIComponent(id)}`}>{titles.get(id)}</Link> : 'A project that’s gone'}
                        </span>
                      ))
                    : 'No projects'}
                </span>
              )}
            </span>
            <span className="row-wrap small">
              <span className={g.ended ? 'a-urgent' : 'muted'}>{g.when}</span>
              {g.contractor && g.key && <Link className="text-link" href={`/admin/contractors/${g.key}`}>See their portal<span className="sr-only"> ({g.name || g.email})</span></Link>}
              {g.contractor && canEdit && !g.ended && <ContractorEdit g={g} options={projects} titles={titles} onSave={send} busy={busy} />}
              {g.fixed ? <span className="muted">Set in Vercel</span> : canEdit && <button type="button" className="linklike" disabled={busy} onClick={() => remove(g)}>Remove<span className="sr-only"> {g.name || g.email}</span></button>}
            </span>
          </li>
        ))}
        {!shown.length && <li className="muted small">No {kind} right now.</li>}
      </ul>

      {canEdit && (
        <Reveal label={only === 'contractor' ? '+ Contractor' : only === 'viewer' ? '+ Guest' : '+ Guest or contractor'} openLabel="Close" className="sd-guest-reveal">
        <form
          className="g-form"
          onSubmit={(e) => {
            e.preventDefault()
            send({ action: 'add', email, name, days, role, ...(until && { until }), ...(role === 'contractor' && { projectIds: picked }) })
          }}
        >
          {!only && <div className="field g-short">
            <label htmlFor="g-role">Access</label>
            <select id="g-role" className="input" value={role} onChange={(e) => setRole(e.target.value === 'contractor' ? 'contractor' : 'viewer')}>
              <option value="viewer">View only</option>
              <option value="contractor">Contractor</option>
            </select>
          </div>}
          <div className="field g-wide"><label htmlFor="g-email">Email</label><input id="g-email" className="input" type="email" required placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div className="field"><label htmlFor="g-name">Name (optional)</label><input id="g-name" className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="field g-short">
            <label htmlFor="g-days">For</label>
            <select id="g-days" className="input" value={until ? 'date' : days} onChange={(e) => {
              if (e.target.value === 'date') return setUntil(new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10))
              setUntil('')
              setDays(Number(e.target.value))
            }}>
              {LENGTHS.map(([n, label]) => <option key={n} value={n}>{label}</option>)}
              <option value="date">Until a date</option>
            </select>
          </div>
          {until && (
            <div className="field g-short">
              <label htmlFor="g-until">Last day</label>
              <input id="g-until" className="input" type="date" required value={until} onChange={(e) => setUntil(e.target.value)} />
            </div>
          )}
          {role === 'contractor' && (
            <div className="field" style={{ flexBasis: '100%' }}>
              <ProjectPicks options={projects} picked={picked} onChange={setPicked} idBase="g-pick" />
            </div>
          )}
          <button type="submit" className="btn btn-primary" disabled={busy || (role === 'contractor' && !picked.length)}>{busy ? 'Saving…' : role === 'contractor' ? 'Add contractor' : 'Add guest'}</button>
        </form>
        </Reveal>
      )}
      <p className="small muted m0 status-line" role="status">{msg}</p>
    </section>
  )
}
