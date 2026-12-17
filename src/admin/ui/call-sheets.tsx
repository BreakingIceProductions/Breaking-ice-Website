'use client'

import { useState } from 'react'
import type { CallSheet, CallSheetPerson } from '../types'
import { InlineError, saveFailed } from './confirm'

const newKey = () => Math.random().toString(36).slice(2, 12)
const dayName = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })

type Suggest = { date: string; location?: string; time?: string }
type Group = 'crew' | 'talent' | 'contacts'
const GROUPS: { key: Group; title: string; hint: string; role: string }[] = [
  { key: 'crew', title: 'Crew', hint: 'A blank call time uses the general call.', role: 'Role' },
  { key: 'talent', title: 'Talent', hint: 'Who’s on camera.', role: 'Playing / part' },
  { key: 'contacts', title: 'Contacts', hint: 'Client on set, location manager, anyone to call on the day.', role: 'Role' },
]

/**
 * The Call sheets tab: one sheet per shoot day, each with the call and wrap, where, the day's schedule, crew,
 * talent, contacts and logistics. Saved to the project; Print opens a clean page to print or save as a PDF.
 */
export function CallSheets({ projectId, initial, suggest, crewSuggest, readOnly }: { projectId: string; initial: CallSheet[]; /** Shoot days from the project's schedule, to start a sheet from. */ suggest: Suggest[]; /** People to carry over: the client's contacts. */ crewSuggest?: CallSheetPerson[]; readOnly?: boolean }) {
  const [list, setList] = useState(initial)
  const [openKey, setOpenKey] = useState<string | null>(initial[0]?._key ?? null)
  const [newDate, setNewDate] = useState(suggest.find((s) => !initial.some((c) => c.date === s.date))?.date ?? '')

  function start() {
    if (!newDate) return
    const from = suggest.find((s) => s.date === newDate)
    const last = list[list.length - 1]
    const sheet: CallSheet = {
      _key: newKey(),
      date: newDate,
      generalCall: from?.time,
      location: from?.location,
      // Contacts carry over from the last sheet, as they usually stay the same.
      contacts: last?.contacts?.map((c) => ({ ...c, _key: newKey() })) ?? crewSuggest ?? [],
      crew: [],
      talent: [],
      schedule: [],
    }
    setList((l) => [...l, sheet].sort((a, b) => a.date.localeCompare(b.date)))
    setOpenKey(sheet._key)
    setNewDate('')
  }

  return (
    <div className="stack ap-gap-4 pj-narrow">
      <section className="p-card" aria-labelledby="h-calls">
        <div className="a-card-head">
          <h2 id="h-calls" className="a-h2">Call sheets</h2>
          {list.length > 0 && <span className="sa-chip">{list.length}</span>}
        </div>
        <p className="small muted m0">One per shoot day. Print one to hand out on set, or save it as a PDF to send to the crew.</p>
        {!readOnly && (
          <div className="cs-new">
            <label className="small" htmlFor="cs-date">Shoot day</label>
            <input id="cs-date" type="date" className="input" value={newDate} onChange={(e) => setNewDate(e.target.value)} list="cs-days" />
            <datalist id="cs-days">{suggest.map((s) => <option key={s.date} value={s.date} />)}</datalist>
            <button type="button" className="btn btn-secondary btn-sm" disabled={!newDate} onClick={start}>New call sheet</button>
          </div>
        )}
        {!list.length && <p className="small muted">No call sheets yet.{suggest.length ? ' Pick a shoot day above to start one.' : ' Add a shoot day to the project schedule, or pick any date above.'}</p>}
      </section>

      {list.map((s) => (
        <Sheet key={s._key} projectId={projectId} sheet={s} open={openKey === s._key} readOnly={readOnly}
          onToggle={() => setOpenKey((k) => (k === s._key ? null : s._key))}
          onSaved={(l) => setList(l)}
          onRemoved={(l) => setList(l)} />
      ))}
    </div>
  )
}

function Sheet({ projectId, sheet, open, readOnly, onToggle, onSaved, onRemoved }: { projectId: string; sheet: CallSheet; open: boolean; readOnly?: boolean; onToggle: () => void; onSaved: (l: CallSheet[]) => void; onRemoved: (l: CallSheet[]) => void }) {
  const [s, setS] = useState(sheet)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState(sheet.updatedAt ? '' : 'Not saved yet')
  const set = (patch: Partial<CallSheet>) => { setS((x) => ({ ...x, ...patch })); setMsg('Unsaved changes') }
  const crewCount = (s.crew ?? []).length

  async function post(body: Record<string, unknown>) {
    setBusy(true)
    setError('')
    const r = await fetch('/api/admin/call-sheets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, ...body }) }).catch(() => null)
    setBusy(false)
    const data = r?.ok ? await r.json().catch(() => null) : null
    if (!data?.ok) { setError(saveFailed(r?.status)); return null }
    return data.callSheets as CallSheet[]
  }
  async function save() {
    const l = await post({ sheet: s })
    if (l) { setMsg('Saved'); onSaved(l.some((x) => x._key === s._key) ? l : [...l, s]) }
  }
  async function remove() {
    if (!window.confirm(`Delete the call sheet for ${dayName(s.date)}? This can’t be undone.`)) return
    const l = await post({ remove: s._key })
    if (l) onRemoved(l.filter((x) => x._key !== s._key))
  }

  const field = (k: keyof CallSheet, label: string, opts: { type?: string; area?: boolean; wide?: boolean; placeholder?: string } = {}) => {
    const id = `cs-${s._key}-${k}`
    const v = (s[k] as string | undefined) ?? ''
    return (
      <div className={`cs-field${opts.wide ? ' is-wide' : ''}`}>
        <label htmlFor={id} className="small">{label}</label>
        {opts.area
          ? <textarea id={id} className="input" rows={3} value={v} readOnly={readOnly} placeholder={opts.placeholder} onChange={(e) => set({ [k]: e.target.value })} />
          : <input id={id} type={opts.type ?? 'text'} className="input" value={v} readOnly={readOnly} placeholder={opts.placeholder} onChange={(e) => set({ [k]: e.target.value })} />}
      </div>
    )
  }

  return (
    <section className="p-card cs-sheet" aria-labelledby={`cs-h-${s._key}`}>
      <button type="button" className="cs-head" aria-expanded={open} onClick={onToggle}>
        <strong id={`cs-h-${s._key}`}>{dayName(s.date)}</strong>
        <span className="small muted">{s.generalCall ? `call ${s.generalCall}` : 'no call time yet'} · {crewCount} crew{s.location ? ` · ${s.location}` : ''}</span>
        <span aria-hidden="true" className="cs-caret">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div className="stack ap-gap-4">
          <div className="cs-grid">
            {field('date', 'Shoot date', { type: 'date' })}
            {field('generalCall', 'General call', { type: 'time' })}
            {field('wrap', 'Estimated wrap', { type: 'time' })}
            {field('location', 'Location')}
            {field('address', 'Address', { wide: true })}
            {field('parking', 'Parking and load-in', { wide: true, area: true })}
            {field('weather', 'Weather, sunrise and sunset', { placeholder: 'e.g. −18°C, clear · sunrise 9:58 · sunset 3:40' })}
            {field('hospital', 'Nearest hospital')}
          </div>

          <fieldset className="cs-block">
            <legend className="eyebrow">Schedule</legend>
            <ul className="cs-rows">
              {(s.schedule ?? []).map((r, i) => (
                <li key={r._key} className="cs-row cs-row-2">
                  <input aria-label={`Time, line ${i + 1}`} type="time" className="input" value={r.time ?? ''} readOnly={readOnly} onChange={(e) => set({ schedule: s.schedule!.map((x) => (x._key === r._key ? { ...x, time: e.target.value } : x)) })} />
                  <input aria-label={`What happens, line ${i + 1}`} className="input" value={r.text} readOnly={readOnly} placeholder="Shots, setups, a move, lunch" onChange={(e) => set({ schedule: s.schedule!.map((x) => (x._key === r._key ? { ...x, text: e.target.value } : x)) })} />
                  {!readOnly && <button type="button" className="linklike small" onClick={() => set({ schedule: s.schedule!.filter((x) => x._key !== r._key) })}>Remove<span className="sr-only"> line {i + 1}</span></button>}
                </li>
              ))}
            </ul>
            {!readOnly && <button type="button" className="linklike small" onClick={() => set({ schedule: [...(s.schedule ?? []), { _key: newKey(), text: '' }] })}>Add a line</button>}
          </fieldset>

          {GROUPS.map((g) => {
            const rows = (s[g.key] ?? []) as CallSheetPerson[]
            const put = (rows: CallSheetPerson[]) => set({ [g.key]: rows } as Partial<CallSheet>)
            const edit = (key: string, patch: Partial<CallSheetPerson>) => put(rows.map((x) => (x._key === key ? { ...x, ...patch } : x)))
            return (
              <fieldset key={g.key} className="cs-block">
                <legend className="eyebrow">{g.title}</legend>
                <p className="small muted m0">{g.hint}</p>
                <ul className="cs-rows">
                  {rows.map((r, i) => (
                    <li key={r._key} className="cs-row cs-row-5">
                      <input aria-label={`${g.title} ${i + 1} name`} className="input" placeholder="Name" value={r.name} readOnly={readOnly} onChange={(e) => edit(r._key, { name: e.target.value })} />
                      <input aria-label={`${g.title} ${i + 1} ${g.role.toLowerCase()}`} className="input" placeholder={g.role} value={r.role ?? ''} readOnly={readOnly} onChange={(e) => edit(r._key, { role: e.target.value })} />
                      {g.key !== 'contacts' ? <input aria-label={`${g.title} ${i + 1} call time`} type="time" className="input" value={r.call ?? ''} readOnly={readOnly} onChange={(e) => edit(r._key, { call: e.target.value })} /> : <span />}
                      <input aria-label={`${g.title} ${i + 1} phone`} className="input" placeholder="Phone" value={r.phone ?? ''} readOnly={readOnly} onChange={(e) => edit(r._key, { phone: e.target.value })} />
                      <input aria-label={`${g.title} ${i + 1} email`} type="email" className="input" placeholder="Email" value={r.email ?? ''} readOnly={readOnly} onChange={(e) => edit(r._key, { email: e.target.value })} />
                      {!readOnly && <button type="button" className="linklike small" onClick={() => put(rows.filter((x) => x._key !== r._key))}>Remove<span className="sr-only"> {r.name || `${g.title} ${i + 1}`}</span></button>}
                    </li>
                  ))}
                </ul>
                {!readOnly && <button type="button" className="linklike small" onClick={() => put([...rows, { _key: newKey(), name: '' }])}>Add someone</button>}
              </fieldset>
            )
          })}

          <fieldset className="cs-block">
            <legend className="eyebrow">Logistics</legend>
            <div className="cs-grid">
              {field('meals', 'Meals and catering', { area: true })}
              {field('radios', 'Walkie channels')}
              {field('wardrobe', 'Wardrobe', { area: true })}
              {field('gear', 'Gear', { area: true })}
              {field('notes', 'Notes', { area: true, wide: true })}
            </div>
          </fieldset>

          {error && <InlineError>{error}</InlineError>}
          <div className="btn-row">
            {!readOnly && <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save call sheet'}</button>}
            {sheet.updatedAt && <a className="btn btn-secondary btn-sm" href={`/admin/call-sheet/${encodeURIComponent(projectId)}/${encodeURIComponent(s._key)}`} target="_blank" rel="noopener noreferrer">Print or save as PDF<span className="sr-only"> (opens in a new tab)</span></a>}
            {!readOnly && sheet.updatedAt && <button type="button" className="linklike small" disabled={busy} onClick={remove}>Delete</button>}
            <span className="small muted" role="status">{msg}</span>
          </div>
        </div>
      )}
    </section>
  )
}
