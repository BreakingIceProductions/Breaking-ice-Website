'use client'

import { useRouter } from 'next/navigation'
import { activityText } from '../activity-text'
import { useEffect, useId, useRef, useState } from 'react'
import { PROJECT_TYPES } from '@/sanity/portal/office-constants'
import { CONTACT_KINDS, fmtTime, LEAD_BUDGETS, LEAD_SOURCES, LOST_REASONS, webHref } from '../lead'
import { OPEN_TRACKING_NOTE, type EmailTrack } from '../email-templates-shared'
import type { LeadDetails } from '../types'
import { useNotify } from './confirm'
import { StageDialog, type Stage } from './stage-dialog'
import { HelpTip, Reveal } from './help-tip'
import { TagChips } from './tag-chips'
import { Chip } from './viz'
import { Timeline, type TimelineItem } from './viz-c'

const post = (url: string, body: unknown) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(async (r) => ({ ok: r.ok, status: r.status, data: (await r.json().catch(() => ({}))) as { sample?: boolean; message?: string; id?: string } }))
    .catch(() => ({ ok: false, status: 0, data: {} as { sample?: boolean; message?: string; id?: string } }))

const failed = (status: number) => (status === 401 ? 'This sign-in can’t change things, or it has expired.' : 'That didn’t save. Reload the page and try again.')
const SAMPLE = 'Sample data: nothing was saved.'

/* ── The four-step strip ─────────────────────────────────────────────── */

/**
 * New lead, Call booked, Quote, Signed. Clicking a step opens the usual stage preview for it.
 * Quote covers two stages: "Quote to write", or "Quoted" once a quote has gone out.
 */
export function LeadSteps({ projectId, projectTitle, stage, quoteSent }: { projectId: string; projectTitle: string; stage: string; quoteSent: boolean }) {
  const [target, setTarget] = useState<Stage | null>(null)
  const steps: (Stage & { name: string })[] = [
    { name: 'New lead', title: 'New lead', value: 'lead' },
    { name: 'Call booked', title: 'Call booked', value: 'call' },
    quoteSent || stage === 'quoted' ? { name: 'Quote', title: 'Quoted', value: 'quoted' } : { name: 'Quote', title: 'Quote to write', value: 'proposal' },
    { name: 'Signed', title: 'Onboarding', value: 'booked' },
  ]
  const at = stage === 'lead' ? 0 : stage === 'call' ? 1 : 2
  return (
    <>
      <ol className="ld-steps" aria-label={`Stage: ${steps[at].name}`}>
        {steps.map((s, i) => {
          const here = s.value === stage
          return (
            <li key={s.name} className={i < at ? 'done' : i === at ? 'current' : ''} aria-current={i === at ? 'step' : undefined}>
              <button type="button" disabled={here} onClick={() => setTarget({ title: s.title, value: s.value })}>
                <span className="dot" aria-hidden="true" />
                <span className="name">{s.name}</span>
                <span className="sr-only">{here ? ' (they are here)' : i <= at ? ' (reached). Move them here' : '. Move them here'}</span>
              </button>
            </li>
          )
        })}
      </ol>
      <StageDialog projectId={projectId} projectTitle={projectTitle} target={target} onClose={() => setTarget(null)} />
    </>
  )
}

/* ── Details that save when you leave the field ──────────────────────── */

type Patch = Partial<Record<keyof LeadDetails | 'projectType', string>>
/** Resolves true when it saved, 'sample' when sample data took it without keeping it, false when it failed. */
type Saver = (patch: Patch) => Promise<boolean | 'sample'>

/** A small "Saved" tick beside a field for a moment after it saves (the status line says it too, for screen readers). */
function useSavedTick() {
  const [on, setOn] = useState(false)
  // The word stays put while it fades out.
  const [kind, setKind] = useState<'saved' | 'sample'>('saved')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const show = (r: boolean | 'sample') => {
    if (!r) return
    setKind(r === true ? 'saved' : 'sample')
    setOn(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setOn(false), 1800)
  }
  const el = <span className={`ld-saved sc-saved${on ? ' on' : ''}`} aria-hidden="true">{kind === 'sample' ? 'Not kept' : 'Saved'}</span>
  return [show, el] as const
}

function TextField({ label, name, value, save, type = 'text', after, placeholder }: { label: string; name: keyof Patch; value?: string; save: Saver; type?: string; after?: (v: string) => React.ReactNode; placeholder?: string }) {
  const id = useId()
  const saved = useRef(value ?? '')
  const [v, setV] = useState(value ?? '')
  const [tick, tickEl] = useSavedTick()
  const blur = () => {
    const next = v.trim()
    if (next === saved.current) return
    // Remembered only once it saved, so leaving the field again after a failure retries.
    void save({ [name]: next }).then((ok) => { if (ok) saved.current = next; tick(ok) })
  }
  return (
    <div className="ld-row">
      <label htmlFor={id}>{label}</label>
      <span className="ld-control">
        <span className="ld-field">
          <input id={id} className="ld-in" type={type} value={v} placeholder={placeholder ?? 'Add'} onChange={(e) => setV(e.target.value)} onBlur={blur} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
          {tickEl}
        </span>
        {after?.(v)}
      </span>
    </div>
  )
}

/**
 * "Came in" on a project's Details: the day the lead first got in touch, so jobs entered after the fact
 * can count in Reports. Saves on leaving the field, like the lead page's fields.
 */
export function CameInField({ projectId, value }: { projectId: string; value?: string }) {
  const router = useRouter()
  const [status, setStatus] = useState('')
  const save: Saver = async (patch) => {
    setStatus('Saving…')
    const r = await post('/api/admin/lead', { projectId, patch })
    setStatus(r.ok ? (r.data.sample ? SAMPLE : '') : failed(r.status))
    if (r.ok && !r.data.sample) router.refresh()
    return r.ok ? (r.data.sample ? 'sample' : true) : false
  }
  return (
    <>
      <TextField label="Came in" name="cameIn" type="date" value={value} save={save} />
      {status && <span className="small muted" role="status">{status}</span>}
    </>
  )
}

function SelectField({ label, name, value, save, options, none }: { label: string; name: keyof Patch; value?: string; save: Saver; options: { title: string; value: string }[]; none: string }) {
  const id = useId()
  const [v, setV] = useState(value ?? '')
  const [tick, tickEl] = useSavedTick()
  return (
    <div className="ld-row">
      <label htmlFor={id}>{label}</label>
      <span className="ld-control">
        <span className="ld-field ld-field-select">
          <select id={id} className="ld-in" value={v} onChange={(e) => { setV(e.target.value); void save({ [name]: e.target.value }).then(tick) }}>
            <option value="">{none}</option>
            {options.map((o) => <option key={o.value} value={o.value}>{o.title}</option>)}
          </select>
          {tickEl}
        </span>
      </span>
    </div>
  )
}

const Fixed = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="ld-row">
    <span className="ld-label">{label}</span>
    <span className="ld-control ld-fixed">{children}</span>
  </div>
)

export type LeadContact = {
  name?: string
  email?: string
  company: string
  /** True when the name and email come from the client's contact list, which is edited in the Studio. */
  onClient: boolean
  studioHref?: string
  /** Their tags from the people list (/admin/contacts), shown read-only. */
  tags?: string[]
}

const titleOf = (list: readonly { title: string; value: string }[], v?: string) => list.find((o) => o.value === v)?.title
const dayText = (d?: string) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric' }) : undefined)

/**
 * The lead's details. They read as plain facts (only the ones that are set); Edit turns the same card into
 * the fields, which save when you leave each one. Done goes back to the facts.
 */
export function LeadFields({ projectId, contact, lead, projectType }: { projectId: string; contact: LeadContact; lead: LeadDetails; projectType?: string }) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const editBtn = useRef<HTMLButtonElement>(null)
  const firstEdit = useRef(false)
  // What the facts show: the saved values, updated as each field saves (sample data included, so the page reads true).
  const [vals, setVals] = useState<Patch>({ name: contact.name, email: contact.email, phone: lead.phone, website: lead.website, source: lead.source, projectType, budget: lead.budget, startDate: lead.startDate, callDate: lead.callDate, callTime: lead.callTime, cameIn: lead.cameIn, notes: lead.notes })
  useEffect(() => {
    if (!firstEdit.current) { firstEdit.current = true; return }
    if (!editing) editBtn.current?.focus()
  }, [editing])
  const [status, setStatus] = useState('')
  const notesSaved = useRef(lead.notes ?? '')
  const [notes, setNotes] = useState(lead.notes ?? '')
  const [firstSet] = useState(() => [projectType && 'Type', lead.budget && 'Budget', lead.startDate && 'Start date', lead.callDate && 'Call date', lead.callTime && 'Call time', lead.cameIn && 'Came in'].filter(Boolean) as string[])

  const save: Saver = async (patch) => {
    setStatus('Saving…')
    const r = await post('/api/admin/lead', { projectId, patch })
    setStatus(r.ok ? (r.data.sample ? SAMPLE : 'Saved.') : failed(r.status))
    if (r.ok) setVals((v) => ({ ...v, ...patch }))
    // The heading and "Next up" read these details too.
    if (r.ok && !r.data.sample) router.refresh()
    return r.ok ? (r.data.sample ? 'sample' : true) : false
  }

  // The project section shows what's been set; the rest wait behind "Add details". Sorted once, from the
  // first render, so a field doesn't jump out from under you while you fill it in.
  const projectFields = [
    { label: 'Type', el: <SelectField key="type" label="Type" name="projectType" value={vals.projectType} save={save} options={PROJECT_TYPES} none="Not set" /> },
    { label: 'Budget', el: <SelectField key="budget" label="Budget" name="budget" value={vals.budget} save={save} options={LEAD_BUDGETS} none="Not discussed" /> },
    { label: 'Start date', el: <TextField key="start" label="Start date" name="startDate" type="date" value={vals.startDate} save={save} /> },
    { label: 'Call date', el: <TextField key="callDate" label="Call date" name="callDate" type="date" value={vals.callDate} save={save} /> },
    { label: 'Call time', el: <TextField key="callTime" label="Call time" name="callTime" type="time" value={vals.callTime} save={save} /> },
    { label: 'Came in', el: <TextField key="cameIn" label="Came in" name="cameIn" type="date" value={vals.cameIn} save={save} /> },
  ]
  const projectSet = projectFields.filter((f) => firstSet.includes(f.label))
  const projectUnset = projectFields.filter((f) => !firstSet.includes(f.label))

  const web = webHref(vals.website)
  const facts: [string, React.ReactNode][] = [
    ['Name', vals.name],
    ['Email', vals.email && <a className="text-link-plain" href={`mailto:${vals.email}`}>{vals.email}</a>],
    ['Phone', vals.phone && <a className="text-link-plain" href={`tel:${vals.phone.replace(/[^\d+]/g, '')}`}>{vals.phone}</a>],
    ['Company', contact.company],
    ['Website', vals.website && (web ? <a className="text-link-plain" href={web} target="_blank" rel="noopener noreferrer">{vals.website}<span className="sr-only"> (opens in a new tab)</span></a> : vals.website)],
    ['Found us', titleOf(LEAD_SOURCES, vals.source)],
    ['Type', titleOf(PROJECT_TYPES, vals.projectType)],
    ['Budget', titleOf(LEAD_BUDGETS, vals.budget)],
    ['Came in', dayText(vals.cameIn)],
    ['Start date', dayText(vals.startDate)],
    ['Call', vals.callDate || vals.callTime ? [dayText(vals.callDate), vals.callTime && fmtTime(vals.callTime)].filter(Boolean).join(' · ') : undefined],
  ]
  const set = facts.filter(([, v]) => v)
  const unset = facts.filter(([, v]) => !v).map(([k]) => k.toLowerCase())

  if (!editing)
    return (
      <section className="p-card sc-facts-card" aria-labelledby="ld-h-details">
        <div className="a-card-head">
          <h2 id="ld-h-details" className="a-h2">Details</h2>
          <button ref={editBtn} type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(true)}>Edit<span className="sr-only"> details</span></button>
        </div>
        <dl className="sc-facts">
          {set.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          {contact.tags?.length ? <div><dt>Tags</dt><dd><TagChips tags={contact.tags} /></dd></div> : null}
        </dl>
        {!contact.onClient && (
          <div className="sc-chips">
            <Chip tone="warm" label={`Not on ${contact.company}’s contact list`}>Not on contact list</Chip>
            <HelpTip label="About the contact list">They can’t sign in to the portal or get its emails until they’re added to {contact.company}’s contact list in the editor.</HelpTip>
          </div>
        )}
        {vals.notes ? (
          <div className="sc-notes"><span className="a-round-label">Why now, and your notes</span><p className="m0">{vals.notes}</p></div>
        ) : null}
        {unset.length > 0 && <button type="button" className="linklike small sc-add" onClick={() => setEditing(true)}>+ Add {unset.length === 1 ? unset[0] : `${unset.length} more`}{!vals.notes && ' and notes'}<span className="sr-only">: {unset.join(', ')}</span></button>}
        <span className="sr-only" role="status">{status}</span>
      </section>
    )

  return (
    <div className="stack gap-4">
      <div className="ld-cols">
        <section className="p-card" aria-labelledby="ld-h-contact">
          <div className="a-card-head">
            <h2 id="ld-h-contact" className="a-h2">Contact</h2>
            <span className="row-wrap gap-2">
              {contact.onClient && contact.studioHref && (
                <a className="text-link small" href={contact.studioHref} target="_blank" rel="noopener noreferrer">Edit client details<span aria-hidden="true"> ↗</span><span className="sr-only"> in the editor (opens in a new tab)</span></a>
              )}
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(false)}>Done</button>
            </span>
          </div>
          <div className="ld-rows">
            {contact.onClient ? (
              <>
                <Fixed label="Name">{contact.name || '—'}</Fixed>
                <Fixed label="Email">{contact.email ? <a className="text-link-plain" href={`mailto:${contact.email}`}>{contact.email}</a> : '—'}</Fixed>
              </>
            ) : (
              <>
                <TextField label="Name" name="name" value={vals.name} save={save} />
                <TextField label="Email" name="email" type="email" value={vals.email} save={save} />
              </>
            )}
            <TextField label="Phone" name="phone" type="tel" value={vals.phone} save={save} />
            <Fixed label="Company">{contact.company}</Fixed>
            {contact.tags?.length ? <Fixed label="Tags"><TagChips tags={contact.tags} /></Fixed> : null}
            <TextField
              label="Website"
              name="website"
              value={vals.website}
              save={save}
              after={(v) => webHref(v) && <a className="text-link small" href={webHref(v)} target="_blank" rel="noopener noreferrer">Open<span className="sr-only"> their website in a new tab</span></a>}
            />
            <SelectField label="Found us" name="source" value={vals.source} save={save} options={LEAD_SOURCES} none="Not asked yet" />
          </div>
          {!contact.onClient && (
            <p className="muted small m0">Not on {contact.company}’s contact list, so they can’t sign in to the portal or get its emails. Add them to the contact list in the editor when they should.</p>
          )}
        </section>

        <section className="p-card" aria-labelledby="ld-h-project">
          <h2 id="ld-h-project" className="a-h2">The project</h2>
          {projectSet.length > 0 && <div className="ld-rows">{projectSet.map((f) => f.el)}</div>}
          {projectUnset.length > 0 && (
            <details className="ld-more">
              <summary>Add details <span className="ld-more-what">{projectUnset.map((f) => f.label.toLowerCase()).join(', ')}</span></summary>
              <div className="ld-rows">{projectUnset.map((f) => f.el)}</div>
            </details>
          )}
        </section>
      </div>

      <section className="p-card" aria-label="Notes">
        <label htmlFor="ld-notes" className="a-h2">Why now, and your notes</label>
        <textarea
          id="ld-notes"
          className="input ld-notes"
          rows={5}
          value={notes}
          placeholder="What’s driving this, in their words. Anything you want to remember for the call or the quote."
          onChange={(e) => setNotes(e.target.value)}
          onBlur={() => {
            const next = notes.trim()
            if (next === notesSaved.current) return
            void save({ notes: next }).then((ok) => { if (ok) notesSaved.current = next })
          }}
        />
      </section>

      <p className="muted small ld-hint">
        <span>Each detail saves when you leave the field.</span>
        <span role="status">{status}</span>
      </p>
    </div>
  )
}

/* ── Log contact, and the activity list ──────────────────────────────── */

/** `source` (where the line came from) and `note` (one of your own notes) are for the project page, which lists more than the log. */
export type LeadLogEntry = {
  key: string
  date: string
  time?: string
  text: string
  source?: string
  note?: boolean
  /** An email sent from the composer: `text` is its subject. Opens to the body when the record kept it. */
  email?: { to: string; body?: string; track?: EmailTrack }
}

/** One sent email in the timeline: subject (opens to the body), who it went to, and whether it was opened. */
function mailItem(l: LeadLogEntry, m: NonNullable<LeadLogEntry['email']>): TimelineItem {
  const subject = <><span className="ld-mail-kind">Email</span> <strong className="ld-mail-subject">{l.text}</strong></>
  return {
    key: l.key,
    text: m.body ? (
      <details className="ld-mail">
        <summary>{subject}<span className="sr-only"> (show the email)</span></summary>
        <pre className="em-sent-body ld-mail-body">{m.body}</pre>
      </details>
    ) : (
      <span>{subject}</span>
    ),
    sub: (
      <span className="ld-mail-meta">
        <span className="ld-mail-to">To {m.to}</span>
        {m.track && (
          <span className={`ld-track is-${m.track.tone}`} title={m.track.title}>
            <span aria-hidden="true">{m.track.tone === 'opened' ? '◉' : m.track.tone === 'bounced' ? '!' : '○'}</span> {m.track.text}
          </span>
        )}
      </span>
    ),
    when: <>{l.date}{l.time && <><br />{l.time}</>}</>,
  }
}

/**
 * The log-contact form and the activity list. `simple` (the lead page) keeps the form behind a "Log contact"
 * button and draws the list as a timeline with dots; the project page keeps the open form and plain list.
 * On the lead page the timeline also holds the emails sent, with whether each was opened (`tracked` shows the note on what that means).
 */
export function LeadActivity({ projectId, today, entries, simple, tracked }: { projectId: string; today: string; entries: LeadLogEntry[]; simple?: boolean; tracked?: boolean }) {
  const router = useRouter()
  const [kind, setKind] = useState(CONTACT_KINDS[0].value)
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [all, setAll] = useState(false)
  // "Log a call" at the top of the lead page opens the form here, set to a phone call.
  const [opened, setOpened] = useState(0)
  const kindRef = useRef<HTMLSelectElement>(null)
  useEffect(() => {
    const on = () => { setKind('phone'); setOpened((n) => n + 1) }
    window.addEventListener('ld-log-call', on)
    return () => window.removeEventListener('ld-log-call', on)
  }, [])
  useEffect(() => {
    if (opened) kindRef.current?.focus()
  }, [opened])
  const first = simple ? 8 : 5
  const shown = all ? entries : entries.slice(0, first)
  const earlier = entries.length - first

  async function log(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg('')
    const r = await post('/api/admin/lead', { projectId, contact: { kind, date, note } })
    setBusy(false)
    if (!r.ok) return setMsg(r.status === 400 ? 'Pick today or an earlier date.' : failed(r.status))
    setNote('')
    setMsg(r.data.sample ? SAMPLE : 'Logged.')
    router.refresh()
  }

  const form = (
    <form onSubmit={log} className="ld-log" aria-label="Log contact">
      {!simple && <span className="a-round-label">Log contact</span>}
      <div className="ld-log-row">
        <label><span className="sr-only">Kind of contact</span>
          <select ref={kindRef} className="input" value={kind} onChange={(e) => setKind(e.target.value)}>
            {CONTACT_KINDS.map((k) => <option key={k.value} value={k.value}>{k.title}</option>)}
          </select>
        </label>
        <label><span className="sr-only">Date</span>
          <input className="input" type="date" value={date} max={today} required onChange={(e) => setDate(e.target.value)} />
        </label>
      </div>
      <label><span className="sr-only">Short note</span>
        <input className="input" value={note} maxLength={200} placeholder="Short note (optional)" onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="row-wrap">
        <button type="submit" className="btn btn-secondary btn-sm" disabled={busy}>{busy ? 'Logging…' : 'Log it'}</button>
        <span className="small muted" role="status">{msg}</span>
      </div>
    </form>
  )

  return (
    <section id="ld-activity" className="p-card ld-thread" aria-labelledby="ld-h-activity">
      {simple ? (
        <div className="a-card-head">
          <h2 id="ld-h-activity" className="a-h2">Activity</h2>
          {tracked && <HelpTip label="About “Opened”">{OPEN_TRACKING_NOTE}</HelpTip>}
        </div>
      ) : (
        <h2 id="ld-h-activity" className="a-h2">Activity</h2>
      )}
      {simple ? <Reveal key={opened} startOpen={opened > 0} className="sc-log" label={<><span aria-hidden="true">+</span> Log contact</>} openLabel="Close">{form}</Reveal> : form}

      {entries.length && simple ? (
        <Timeline label="Activity, newest first" items={shown.map((l) => (l.email ? mailItem(l, l.email) : { key: l.key, text: l.note ? l.text : activityText(l.text), sub: l.source, note: l.note, when: <>{l.date}{l.time && <><br />{l.time}</>}</> }))} />
      ) : entries.length ? (
        <ul className="a-feed ld-feed">
          {shown.map((l) => (
            <li key={l.key}>
              <span className={l.source ? 'stack' : undefined}>
                <span className={l.note ? 'a-note' : undefined}>{l.note ? l.text : activityText(l.text)}</span>
                {l.source && <span className="muted small">{l.source}</span>}
              </span>
              <span className="muted small ld-when">{l.date}{l.time && <><br />{l.time}</>}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small a-empty">Nothing logged yet.</p>
      )}
      {earlier > 0 && (
        <button type="button" className="linklike small ld-more" aria-expanded={all} onClick={() => setAll((a) => !a)}>{all ? 'Show fewer' : `Show ${earlier} earlier`}</button>
      )}
    </section>
  )
}

/* ── The lead page's actions ─────────────────────────────────────────── */

const scrollTo = (el: Element | null) => el?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })

/**
 * One row of what you can do with a lead: Reply (jumps to the reply box under their emails), Log a call (opens the
 * log form in Activity), the quote step, Start onboarding (the usual stage preview for Onboarding: it shows what will
 * run and asks first; once done the lead is a project) and any extra buttons passed in (the template composer, Mark lost).
 */
export function LeadActions({ projectId, projectTitle, canReply, quote, children }: { projectId: string; projectTitle: string; canReply: boolean; quote?: { label: string; href: string; primary?: boolean }; children?: React.ReactNode }) {
  const [target, setTarget] = useState<Stage | null>(null)
  const reply = () => {
    const box = document.getElementById('ld-thread')
    scrollTo(box)
    const input = box?.querySelector<HTMLTextAreaElement>('textarea')
    if (input) setTimeout(() => input.focus({ preventScroll: true }), 300)
  }
  const logCall = () => {
    scrollTo(document.getElementById('ld-activity'))
    window.dispatchEvent(new Event('ld-log-call'))
  }
  return (
    <div className="ld-actions" role="group" aria-label="Actions">
      {canReply && <button type="button" className="btn sa-copper btn-sm" onClick={reply}>Reply</button>}
      <button type="button" className="btn btn-secondary btn-sm" onClick={logCall}>Log a call</button>
      {quote && <a className={`btn btn-sm ${quote.primary && !canReply ? 'btn-primary' : 'btn-secondary'}`} href={quote.href}>{quote.label}</a>}
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTarget({ title: 'Onboarding', value: 'booked' })}>Start onboarding</button>
      {children}
      <StageDialog projectId={projectId} projectTitle={projectTitle} target={target} onClose={() => setTarget(null)} />
    </div>
  )
}

/* ── Archive, with a reason ──────────────────────────────────────────── */

export function LeadArchive({ projectId, name, label = 'Archive' }: { projectId: string; name: string; /** The menu button's text. */ label?: string }) {
  const router = useRouter()
  const menu = useRef<HTMLDetailsElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [reason, setReason] = useState<(typeof LOST_REASONS)[number] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const notify = useNotify()

  useEffect(() => {
    const d = dialog.current
    if (reason && d && !d.open) d.showModal()
  }, [reason])

  // The menu closes on a click outside it or on Escape.
  useEffect(() => {
    const close = (e: Event) => {
      const m = menu.current
      if (!m?.open) return
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !m.contains(e.target as Node)) m.open = false
    }
    document.addEventListener('click', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('click', close)
      document.removeEventListener('keydown', close)
    }
  }, [])

  async function archive() {
    if (!reason) return
    setBusy(true)
    setError('')
    const noted = await post('/api/admin/lead', { projectId, patch: { lostReason: reason.value } })
    const r = noted.ok ? await post('/api/admin/archive', { projectId, ...(reason.declined ? { declined: true } : { archived: true }) }) : noted
    setBusy(false)
    if (!r.ok) return setError(failed(r.status))
    dialog.current?.close()
    if (r.data.sample) return notify(SAMPLE)
    router.push('/admin/pipeline')
    router.refresh()
  }

  return (
    <>
      <details className="ld-menu" ref={menu}>
        <summary className="btn btn-secondary btn-sm">{label}</summary>
        <ul aria-label="Why it’s being archived">
          {LOST_REASONS.map((r) => (
            <li key={r.value}>
              <button type="button" onClick={() => { if (menu.current) menu.current.open = false; setReason(r) }}>{r.title}</button>
            </li>
          ))}
        </ul>
      </details>

      <dialog ref={dialog} className="a-dialog" aria-labelledby="ld-archive-h" onClose={(e) => { if (e.target !== e.currentTarget) return; setReason(null); setError('') }}>
        {reason && (
          <div className="a-dialog-body">
            <span className="eyebrow">Archive · {reason.title}</span>
            <h2 id="ld-archive-h" className="a-h2 a-h2-lg">Archive {name}?</h2>
            <p className="small m0">
              They leave the board and stop counting in your pipeline and reminders. Nothing is sent to them, and you can bring them back from Won and lost leads under the Pipeline board.
              {reason.declined && ' This one counts as declined in your win rate.'}
            </p>
            {error && <p className="err" role="alert">{error}</p>}
            <div className="btn-row a-dialog-actions">
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={archive}>{busy ? 'Archiving…' : 'Archive'}</button>
            </div>
          </div>
        )}
      </dialog>
    </>
  )
}

/* ── New lead form ───────────────────────────────────────────────────── */

export function LeadForm() {
  const router = useRouter()
  const [f, setF] = useState({ name: '', email: '', phone: '', company: '', title: '', projectType: '', budget: '', source: '', notes: '' })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ text: string; bad?: boolean; field?: 'email' } | null>(null)
  const msgRef = useRef<HTMLParagraphElement>(null)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((s) => ({ ...s, [k]: e.target.value }))
  const defaultTitle = `${f.company.trim() || f.name.trim() || 'Company'} project`
  const badEmail = { text: 'That email doesn’t look right. Check it and try again.', bad: true, field: 'email' as const }
  // "More details" opens by itself when a saved draft brings anything back into it.
  const more = useRef<HTMLDetailsElement>(null)
  const extra = Boolean(f.phone || f.title || f.projectType || f.budget || f.source || f.notes)
  useEffect(() => { if (extra && more.current) more.current.open = true }, [extra])

  // An error is announced and focused, so it's never missed below the fold.
  useEffect(() => { if (msg?.bad) msgRef.current?.focus() }, [msg])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    // Email can be left empty, but one that's there has to look like an address (the same check the server makes).
    const email = f.email.trim()
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setMsg(badEmail)
    setBusy(true)
    setMsg(null)
    const r = await post('/api/admin/lead/new', f)
    if (r.ok && r.data.id) return router.push(`/admin/leads/${encodeURIComponent(r.data.id)}`)
    setBusy(false)
    setMsg(r.ok ? { text: SAMPLE } : { text: r.data.message || failed(r.status), bad: true })
  }

  return (
    <form onSubmit={submit} className="p-card ld-form">
      <div className="ld-form-grid">
        <div className="field"><label htmlFor="nl-name">Name</label><input id="nl-name" className="input" required maxLength={120} autoComplete="off" value={f.name} onChange={set('name')} /></div>
        <div className="field"><label htmlFor="nl-email">Email <span className="muted">(optional)</span></label><input id="nl-email" className="input" type="email" maxLength={200} autoComplete="off" value={f.email} onChange={set('email')}
          // A malformed address gets the message below instead of the browser's bubble.
          onInvalid={(e) => { if (e.currentTarget.validity.typeMismatch) { e.preventDefault(); setMsg(badEmail) } }}
          aria-invalid={msg?.bad && msg.field === 'email' ? true : undefined} aria-describedby={msg?.bad && msg.field === 'email' ? 'nl-msg' : undefined} /></div>
        <div className="field"><label htmlFor="nl-company">Company</label><input id="nl-company" className="input" required maxLength={160} autoComplete="off" value={f.company} onChange={set('company')} /></div>
      </div>
      <details className="sc-more" ref={more}>
        <summary>More details</summary>
        <div className="ld-form-grid">
          <div className="field"><label htmlFor="nl-phone">Phone <span className="muted">(optional)</span></label><input id="nl-phone" className="input" type="tel" maxLength={40} autoComplete="off" value={f.phone} onChange={set('phone')} /></div>
          <div className="field"><label htmlFor="nl-title">Project title</label><input id="nl-title" className="input" maxLength={160} placeholder={defaultTitle} value={f.title} onChange={set('title')} /></div>
          <div className="field"><label htmlFor="nl-type">Type</label>
            <select id="nl-type" className="input" value={f.projectType} onChange={set('projectType')}><option value="">Not set</option>{PROJECT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.title}</option>)}</select>
          </div>
          <div className="field"><label htmlFor="nl-budget">Budget range</label>
            <select id="nl-budget" className="input" value={f.budget} onChange={set('budget')}><option value="">Not discussed</option>{LEAD_BUDGETS.map((b) => <option key={b.value} value={b.value}>{b.title}</option>)}</select>
          </div>
          <div className="field"><label htmlFor="nl-source">Found us</label>
            <select id="nl-source" className="input" value={f.source} onChange={set('source')}><option value="">Not asked yet</option>{LEAD_SOURCES.map((s) => <option key={s.value} value={s.value}>{s.title}</option>)}</select>
          </div>
          <div className="field ld-form-wide"><label htmlFor="nl-notes">Notes</label><textarea id="nl-notes" className="input ld-notes" rows={4} maxLength={6000} value={f.notes} onChange={set('notes')} /></div>
        </div>
      </details>
      {msg && <p id="nl-msg" ref={msgRef} tabIndex={-1} className={`m0 ${msg.bad ? 'err' : 'small'}`} role={msg.bad ? 'alert' : 'status'}>{msg.text}</p>}
      <div className="btn-row sc-form-foot">
        <button type="submit" className="btn sa-copper" disabled={busy}>{busy ? 'Adding…' : 'Add lead'}</button>
        <a className="btn btn-secondary" href="/admin/pipeline">Cancel</a>
        <HelpTip label="About adding a lead">Adding a lead sends them nothing. A company you already have is matched by its name or by this email; otherwise a new client is made with this one contact. Leave the project title empty to call it “{defaultTitle}”.</HelpTip>
      </div>
    </form>
  )
}
