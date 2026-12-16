'use client'

import '../../app/css/crew-brief.css'
import { useEffect, useState } from 'react'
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
/** Splits the brief into cards: each "## Heading" line starts a new one. */
function cardsOf(text: string): { heading?: string; body: string }[] {
  const out: { heading?: string; body: string }[] = []
  let cur: { heading?: string; lines: string[] } = { lines: [] }
  for (const line of text.split('\n')) {
    const m = /^##\s+(.+)/.exec(line)
    if (m) {
      if (cur.heading || cur.lines.join('').trim()) out.push({ heading: cur.heading, body: cur.lines.join('\n').trim() })
      cur = { heading: m[1].trim(), lines: [] }
    } else cur.lines.push(line)
  }
  if (cur.heading || cur.lines.join('').trim()) out.push({ heading: cur.heading, body: cur.lines.join('\n').trim() })
  return out
}

/** Remembers a number in this browser, per project. */
function useStored(key: string, fallback: number) {
  const [v, setV] = useState(fallback)
  useEffect(() => {
    const n = Number(localStorage.getItem(key))
    if (Number.isFinite(n) && localStorage.getItem(key) !== null) setV(n)
  }, [key])
  const set = (n: number) => {
    setV(n)
    try {
      localStorage.setItem(key, String(n))
    } catch {}
  }
  return [v, set] as const
}

/** The walkthrough: one step per page, the instruction on the left, its tips on the right, arrows below. */
function Guide({ projectId, guide, at, setAt, onClose }: { projectId: string; guide: CrewBriefView['guide']; at: number; setAt: (n: number) => void; onClose: () => void }) {
  const i = Math.min(Math.max(at, 0), guide.length - 1)
  const g = guide[i]
  const prev = guide[i - 1]
  const next = guide[i + 1]
  const top = () => document.getElementById(`cb-${projectId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const go = (n: number) => {
    setAt(n)
    top()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return
      if (e.key === 'ArrowRight' && i + 1 < guide.length) setAt(i + 1)
      if (e.key === 'ArrowLeft' && i > 0) setAt(i - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [i, guide.length, setAt])

  return (
    <div className="cb-guide">
      <div className="cb-guide-top">
        <button type="button" className="cb-link" onClick={onClose}>
          ← Back to overview
        </button>
        <span className="cb-guide-count">
          Step {i + 1} <span className="muted">of {guide.length}</span>
        </span>
      </div>
      <div className="cb-bar" aria-hidden>
        <span style={{ width: `${((i + 1) / guide.length) * 100}%` }} />
      </div>

      <div className="cb-guide-grid">
        <article className="cb-do" aria-live="polite">
          {g.where && <span className="cb-eyebrow">{g.where}</span>}
          <h3 className="cb-do-title">{g.title}</h3>
          <BriefText text={g.body} />
          {g.checkpoint && (
            <div className="cb-checkpoint">
              <span className="cb-checkpoint-icon" aria-hidden>
                ⬆
              </span>
              <div>
                <strong>Checkpoint</strong>
                <p>{g.checkpoint}</p>
              </div>
            </div>
          )}
        </article>

        <aside className="cb-tips" aria-label="Tips for this step">
          <div className="cb-tips-card">
            <span className="cb-tips-head">
              <span className="cb-bulb" aria-hidden>
                ✦
              </span>
              Tips for this step
            </span>
            {g.tips ? <BriefText text={g.tips} /> : <p className="muted m0">Nothing extra here. Take your time.</p>}
          </div>
          <p className="cb-stuck">
            <strong>Stuck?</strong> Ask Claude to explain any word or menu you don’t know.
          </p>
        </aside>
      </div>

      <nav className="cb-arrows" aria-label="Walkthrough steps">
        <button type="button" className="cb-arrow" onClick={() => go(i - 1)} disabled={!prev} aria-label={prev ? `Back to step ${i}: ${prev.title}` : 'Back'}>
          <span className="cb-arrow-icon" aria-hidden>
            ←
          </span>
          <span className="cb-arrow-label">
            <span className="muted small">Back</span>
            <span>{prev ? prev.title : ' '}</span>
          </span>
        </button>
        <div className="cb-dots">
          {guide.map((x, n) => (
            <button key={x.key} type="button" className={n === i ? 'is-on' : n < i ? 'is-past' : ''} onClick={() => go(n)} aria-label={`Step ${n + 1}: ${x.title}`} aria-current={n === i ? 'step' : undefined} />
          ))}
        </div>
        {next ? (
          <button type="button" className="cb-arrow cb-arrow-next" onClick={() => go(i + 1)} aria-label={`Next, step ${i + 2}: ${next.title}`}>
            <span className="cb-arrow-label">
              <span className="small cb-next-word">Next</span>
              <span>{next.title}</span>
            </span>
            <span className="cb-arrow-icon" aria-hidden>
              →
            </span>
          </button>
        ) : (
          <button type="button" className="cb-arrow cb-arrow-next" onClick={onClose}>
            <span className="cb-arrow-label">
              <span className="small cb-next-word">All done</span>
              <span>Back to overview</span>
            </span>
            <span className="cb-arrow-icon" aria-hidden>
              ✓
            </span>
          </button>
        )}
      </nav>
    </div>
  )
}

/**
 * The editor's brief on a contractor's project card. An overview first (the job, the reference
 * videos, the milestones to tick off), then the walkthrough one step per page.
 * `preview` (Josh looking) shows the ticks without changing them.
 */
export function CrewBrief({ projectId, brief, preview }: { projectId: string; brief: CrewBriefView; preview?: boolean }) {
  const [done, setDone] = useState(() => new Set(brief.steps.filter((s) => s.done).map((s) => s.key)))
  const [msg, setMsg] = useState('')
  const [open, setOpen] = useState(false)
  const [at, setAt] = useStored(`cb-guide-${projectId}`, 0)
  const steps = brief.steps
  const count = steps.filter((s) => done.has(s.key)).length
  const nextMilestone = steps.findIndex((s) => !done.has(s.key))
  const guide = brief.guide

  async function toggle(key: string, on: boolean) {
    if (preview) return
    const before = done
    const next = new Set(done)
    if (on) next.add(key)
    else next.delete(key)
    setDone(next)
    setMsg('')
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

  const show = (v: boolean) => {
    setOpen(v)
    document.getElementById(`cb-${projectId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  if (open && guide.length) {
    return (
      <div className="cb" id={`cb-${projectId}`}>
        <Guide projectId={projectId} guide={guide} at={at} setAt={setAt} onClose={() => show(false)} />
      </div>
    )
  }

  const cards = brief.intro ? cardsOf(brief.intro) : []
  const resume = Math.min(Math.max(at, 0), Math.max(guide.length - 1, 0))

  return (
    <div className="cb" id={`cb-${projectId}`}>
      <div className="cb-start">
        {guide.length > 0 && (
          <button type="button" className="cb-start-main" onClick={() => show(true)}>
            <span className="cb-eyebrow">{at > 0 ? 'Pick up where you left off' : 'Start here'}</span>
            <strong>{at > 0 ? `Step ${resume + 1}: ${guide[resume].title}` : 'Open the step-by-step walkthrough'}</strong>
            <span className="small muted">
              {guide.length} short steps in DaVinci Resolve, one at a time{at > 0 ? '' : ', with tips for each'}
            </span>
            <span className="cb-start-go" aria-hidden>
              →
            </span>
          </button>
        )}
        {steps.length > 0 && (
          <div className="cb-start-side">
            <div className="cb-ring" style={{ ['--pct' as string]: `${(count / steps.length) * 100}%` }} aria-hidden>
              <span>
                {count}/{steps.length}
              </span>
            </div>
            <div className="stack min0 gap-1">
              <span className="cb-eyebrow">Milestones</span>
              <span className="small">{nextMilestone >= 0 ? `Next: ${steps[nextMilestone].title}` : 'All done'}</span>
            </div>
          </div>
        )}
      </div>

      {cards.length > 0 && (
        <div className="cb-cards">
          {cards.map((c, n) =>
            !c.heading && c.body.startsWith('>') ? (
              <div key={n} className="cb-info-wide">
                <BriefText text={c.body} />
              </div>
            ) : (
              <section key={n} className={`cb-info${!c.heading ? ' cb-info-lead' : ''}`}>
                {c.heading && <h3 className="cb-h">{c.heading}</h3>}
                <BriefText text={c.body} />
              </section>
            ),
          )}
        </div>
      )}

      {brief.references.length > 0 && (
        <section className="cb-block">
          <h3 className="cb-h">Watch these first</h3>
          <div className="cb-refs">
            {brief.references.map((r, n) => (
              <Reference key={r.key} r={r} n={n + 1} />
            ))}
          </div>
        </section>
      )}

      {steps.length > 0 && (
        <section className="cb-block">
          <h3 className="cb-h">
            Milestones <span className="cb-h-note">Tick each one off when it’s uploaded to the review room</span>
          </h3>
          <ol className="cb-miles">
            {steps.map((s, n) => {
              const isDone = done.has(s.key)
              return (
                <li key={s.key} className={`${isDone ? 'is-done' : ''}${n === nextMilestone ? ' is-now' : ''}`}>
                  <label>
                    <input type="checkbox" checked={isDone} disabled={preview} onChange={(e) => toggle(s.key, e.target.checked)} />
                    <span className="cb-dot" aria-hidden>
                      {isDone ? '✓' : n + 1}
                    </span>
                    <span className="cb-miles-text">
                      <strong>{s.title}</strong>
                      {s.detail && <span className="small muted">{s.detail}</span>}
                    </span>
                    {s.due && <span className="small muted">Due {fmtDay(s.due)}</span>}
                  </label>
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

      {brief.sections.map((x) => (
        <details key={x.key} className="cb-more">
          <summary>{x.heading}</summary>
          <div className="cb-more-body">
            <Walkthrough id={`${projectId}-${x.key}`} body={x.body} />
          </div>
        </details>
      ))}
    </div>
  )
}
