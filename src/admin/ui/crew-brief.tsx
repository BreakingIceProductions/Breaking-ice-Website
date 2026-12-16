'use client'

import '../../app/css/crew-brief.css'
import { useEffect, useMemo, useState } from 'react'
import type { CrewBriefView, CrewReference } from '@/admin/crew'
import { fmtDay } from '@/admin/dates'

/**
 * **bold**, `code` and [[K]] key caps inside a line. Key caps are for Resolve shortcuts,
 * so "press [[L]] twice" reads like the keyboard.
 */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[\[[^\]]{1,12}\]\])/g)
  return (
    <>
      {parts.map((s, i) => {
        if (s.startsWith('**') && s.endsWith('**') && s.length > 4) return <strong key={i}>{s.slice(2, -2)}</strong>
        if (s.startsWith('`') && s.endsWith('`') && s.length > 2) return <code key={i} className="cb-code">{s.slice(1, -1)}</code>
        if (s.startsWith('[[') && s.endsWith(']]')) return <kbd key={i} className="cb-key">{s.slice(2, -2)}</kbd>
        return s
      })}
    </>
  )
}

type Block = { kind: 'p' | 'ul' | 'ol' | 'note'; lines: string[] }

function parse(text: string): Block[] {
  const blocks: Block[] = []
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd()
    const kind: Block['kind'] | null = /^\s*[-•]\s+/.test(line) ? 'ul' : /^\s*\d+[.)]\s+/.test(line) ? 'ol' : /^\s*>\s?/.test(line) ? 'note' : line.trim() ? 'p' : null
    if (!kind) {
      blocks.push({ kind: 'p', lines: [] })
      continue
    }
    const body = line.replace(kind === 'ul' ? /^\s*[-•]\s+/ : kind === 'ol' ? /^\s*\d+[.)]\s+/ : kind === 'note' ? /^\s*>\s?/ : /^\s+/, '')
    const last = blocks[blocks.length - 1]
    if (last && last.kind === kind && (kind !== 'p' || last.lines.length)) last.lines.push(body)
    else blocks.push({ kind, lines: [body] })
  }
  return blocks.filter((b) => b.lines.length)
}

/**
 * Plain text from the Studio, shown with a little structure: blank lines split paragraphs,
 * "- " lines are bullets, "1. " lines are numbered steps and "> " lines are a callout.
 */
export function BriefText({ text }: { text: string }) {
  return (
    <div className="cb-text">
      {parse(text).map((b, i) =>
        b.kind === 'p' ? (
          <p key={i}>
            {b.lines.map((l, j) => (
              <span key={j}>
                {j > 0 && <br />}
                <Inline text={l} />
              </span>
            ))}
          </p>
        ) : b.kind === 'note' ? (
          <div key={i} className="cb-note">
            <span className="cb-note-icon" aria-hidden>?</span>
            <div>
              {b.lines.map((l, j) => (
                <p key={j}>
                  <Inline text={l} />
                </p>
              ))}
            </div>
          </div>
        ) : b.kind === 'ul' ? (
          <ul key={i}>
            {b.lines.map((l, j) => (
              <li key={j}>
                <Inline text={l} />
              </li>
            ))}
          </ul>
        ) : (
          <ol key={i}>
            {b.lines.map((l, j) => (
              <li key={j}>
                <Inline text={l} />
              </li>
            ))}
          </ol>
        ),
      )}
    </div>
  )
}

/** Where a reference link plays: Instagram and Vimeo embed on the page, anything else opens in a new tab. */
function embedOf(url: string): { src: string; kind: 'instagram' | 'vimeo' } | null {
  try {
    const u = new URL(url)
    const host = u.hostname.replace(/^www\./, '')
    if (host === 'instagram.com') {
      const m = /^\/(?:[\w.]+\/)?(p|reel|reels|tv)\/([\w-]+)/.exec(u.pathname)
      if (m) return { kind: 'instagram', src: `https://www.instagram.com/${m[1] === 'reels' ? 'reel' : m[1]}/${m[2]}/embed/` }
    }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const m = /\/(?:video\/)?(\d+)(?:\/([\da-f]+))?/.exec(u.pathname)
      if (m) {
        const h = m[2] ?? u.searchParams.get('h')
        return { kind: 'vimeo', src: `https://player.vimeo.com/video/${m[1]}?${h ? `h=${h}&` : ''}dnt=1&title=0&byline=0&portrait=0` }
      }
    }
  } catch {}
  return null
}

function Reference({ r, n }: { r: CrewReference; n: number }) {
  const [open, setOpen] = useState(false)
  const e = embedOf(r.url)
  return (
    <figure className={`cb-ref${e?.kind === 'instagram' ? ' cb-ref-tall' : ''}`}>
      <div className="cb-ref-frame">
        {e && open ? (
          <iframe src={e.src} title={r.title} loading="lazy" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowFullScreen />
        ) : e ? (
          <button type="button" className="cb-ref-play" onClick={() => setOpen(true)} aria-label={`Play ${r.title}`}>
            <span className="cb-ref-n">{String(n).padStart(2, '0')}</span>
            <span className="cb-play" aria-hidden>▶</span>
            <span className="cb-ref-src">{e.kind === 'instagram' ? 'Instagram' : 'Vimeo'}</span>
          </button>
        ) : (
          <a className="cb-ref-play" href={r.url} target="_blank" rel="noreferrer">
            <span className="cb-ref-n">{String(n).padStart(2, '0')}</span>
            <span className="cb-play" aria-hidden>↗</span>
            <span className="cb-ref-src">Open</span>
          </a>
        )}
      </div>
      <figcaption>
        <strong>{r.title}</strong>
        {r.note && <span className="small muted">{r.note}</span>}
        <a className="text-link small" href={r.url} target="_blank" rel="noreferrer">
          Open in {e?.kind === 'instagram' ? 'Instagram' : e?.kind === 'vimeo' ? 'Vimeo' : 'a new tab'}
        </a>
      </figcaption>
    </figure>
  )
}

/** A how-to whose numbered lines become a checklist Thomas can tick through. Kept on his own browser only. */
function Walkthrough({ id, body }: { id: string; body: string }) {
  const blocks = parse(body)
  const items = blocks.filter((b) => b.kind === 'ol').flatMap((b) => b.lines)
  const storeKey = `cb-walk-${id}`
  const [ticked, setTicked] = useState<number[]>([])
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(storeKey) ?? '[]')
      if (Array.isArray(v)) setTicked(v.filter((n) => typeof n === 'number'))
    } catch {}
  }, [storeKey])
  const flip = (i: number) => {
    const next = ticked.includes(i) ? ticked.filter((n) => n !== i) : [...ticked, i]
    setTicked(next)
    try {
      localStorage.setItem(storeKey, JSON.stringify(next))
    } catch {}
  }
  if (!items.length) return <BriefText text={body} />
  const before = blocks.slice(0, blocks.findIndex((b) => b.kind === 'ol'))
  const firstOpen = items.findIndex((_, i) => !ticked.includes(i))
  return (
    <div className="stack gap-3">
      {before.length > 0 && <BriefText text={before.map((b) => b.lines.join('\n')).join('\n\n')} />}
      <div className="cb-bar" aria-hidden>
        <span style={{ width: `${(ticked.length / items.length) * 100}%` }} />
      </div>
      <ol className="cb-walk">
        {items.map((l, i) => (
          <li key={i} className={ticked.includes(i) ? 'is-done' : i === firstOpen ? 'is-now' : ''}>
            <label>
              <input type="checkbox" checked={ticked.includes(i)} onChange={() => flip(i)} />
              <span className="cb-walk-n" aria-hidden>{ticked.includes(i) ? '✓' : i + 1}</span>
              <span className="cb-walk-t">
                <Inline text={l} />
              </span>
            </label>
          </li>
        ))}
      </ol>
      <p className="small muted m0">These ticks are just for you, on this computer. Use them every time you start a new episode.</p>
    </div>
  )
}

/** The editor's brief on a contractor's project card. `preview` (Josh looking) shows the ticks without changing them. */
export function CrewBrief({ projectId, brief, preview }: { projectId: string; brief: CrewBriefView; preview?: boolean }) {
  const [done, setDone] = useState(() => new Set(brief.steps.filter((s) => s.done).map((s) => s.key)))
  const [msg, setMsg] = useState('')
  const firstOpen = brief.steps.find((s) => !done.has(s.key))?.key
  const [openStep, setOpenStep] = useState<string | undefined>(firstOpen)
  const [tab, setTab] = useState(0)

  async function toggle(key: string, on: boolean) {
    if (preview) return
    const before = done
    const next = new Set(done)
    if (on) next.add(key)
    else next.delete(key)
    setDone(next)
    setMsg('')
    if (on) setOpenStep(brief.steps.find((s) => !next.has(s.key))?.key)
    const r = await fetch('/api/admin/crew-step', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ projectId, key, done: on }),
    }).catch(() => null)
    if (!r?.ok) {
      setDone(before)
      setMsg('That didn’t save. Try again.')
    }
  }

  const count = brief.steps.filter((s) => done.has(s.key)).length
  const pct = brief.steps.length ? Math.round((count / brief.steps.length) * 100) : 0
  const nowStep = brief.steps.find((s) => s.key === firstOpen)
  const nowIndex = nowStep ? brief.steps.indexOf(nowStep) : -1
  const tabs = useMemo(() => brief.sections, [brief.sections])

  return (
    <div className="cb">
      {brief.steps.length > 0 && (
        <div className="cb-hero">
          <div className="cb-ring" style={{ ['--pct' as string]: `${pct}%` }} aria-label={`${count} of ${brief.steps.length} steps done`}>
            <span>{count}/{brief.steps.length}</span>
          </div>
          <div className="stack min0 gap-1">
            <span className="cb-eyebrow">{nowStep ? `Up next · step ${nowIndex + 1}` : 'All steps done'}</span>
            <strong className="cb-hero-title">{nowStep ? nowStep.title : 'Nice work. Josh will take it from here.'}</strong>
            {nowStep?.due && <span className="small muted">Due {fmtDay(nowStep.due)}</span>}
          </div>
          {nowStep && (
            <a className="cb-btn" href={`#st-${nowStep.key}`} onClick={() => setOpenStep(nowStep.key)}>
              Go to it
            </a>
          )}
        </div>
      )}

      {brief.references.length > 0 && (
        <section className="stack gap-2">
          <h3 className="cb-h">Watch these first</h3>
          <div className="cb-refs">
            {brief.references.map((r, i) => (
              <Reference key={r.key} r={r} n={i + 1} />
            ))}
          </div>
        </section>
      )}

      {brief.intro && (
        <section className="stack gap-2">
          <h3 className="cb-h">The brief</h3>
          <BriefText text={brief.intro} />
        </section>
      )}

      {brief.steps.length > 0 && (
        <section className="stack gap-2">
          <h3 className="cb-h">
            Milestones <span className="muted">· {count} of {brief.steps.length} done</span>
          </h3>
          <ol className="cb-steps">
            {brief.steps.map((s, i) => {
              const isDone = done.has(s.key)
              const isOpen = openStep === s.key
              return (
                <li key={s.key} id={`st-${s.key}`} className={`cb-step${isDone ? ' is-done' : ''}${s.key === firstOpen ? ' is-now' : ''}`}>
                  <span className="cb-dot" aria-hidden>{isDone ? '✓' : i + 1}</span>
                  <div className="cb-step-body">
                    <button type="button" className="cb-step-head" aria-expanded={isOpen} onClick={() => setOpenStep(isOpen ? undefined : s.key)}>
                      <strong>{s.title}</strong>
                      <span className="small muted">
                        {s.due ? `Due ${fmtDay(s.due)}` : ''}
                        <span className="cb-chev" aria-hidden>{isOpen ? '−' : '+'}</span>
                      </span>
                    </button>
                    {isOpen && (
                      <div className="cb-step-detail">
                        {s.detail && <BriefText text={s.detail} />}
                        <label className="cb-check">
                          <input type="checkbox" checked={isDone} disabled={preview} onChange={(e) => toggle(s.key, e.target.checked)} />
                          {isDone ? 'Done' : 'Mark this step done'}
                        </label>
                      </div>
                    )}
                  </div>
                </li>
              )
            })}
          </ol>
          {msg && (
            <p className="small m0" role="alert">
              {msg}
            </p>
          )}
        </section>
      )}

      {tabs.length > 0 && (
        <section className="stack gap-2">
          <div className="cb-tabs" role="tablist">
            {tabs.map((x, i) => (
              <button key={x.key} type="button" role="tab" aria-selected={tab === i} className={tab === i ? 'is-on' : ''} onClick={() => setTab(i)}>
                {x.heading}
              </button>
            ))}
          </div>
          {tabs[tab] && (
            <div role="tabpanel" className="cb-panel">
              <Walkthrough key={tabs[tab].key} id={`${projectId}-${tabs[tab].key}`} body={tabs[tab].body} />
            </div>
          )}
        </section>
      )}
    </div>
  )
}
