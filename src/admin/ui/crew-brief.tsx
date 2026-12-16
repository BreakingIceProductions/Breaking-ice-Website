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
/**
 * The editor's brief on a contractor's project card, as pages: an overview first (the brief, the
 * reference videos and every milestone at a glance), then one milestone at a time in detail, with
 * the tips and the Resolve how-to beside it. `preview` (Josh looking) shows the ticks without changing them.
 */
export function CrewBrief({ projectId, brief, preview }: { projectId: string; brief: CrewBriefView; preview?: boolean }) {
  const [done, setDone] = useState(() => new Set(brief.steps.filter((s) => s.done).map((s) => s.key)))
  const [msg, setMsg] = useState('')
  // -1 is the overview; 0..n-1 are the milestones.
  const [page, setPage] = useState(-1)
  const [tab, setTab] = useState(() => Math.max(0, brief.sections.findIndex((x) => /tip/i.test(x.heading))))
  const steps = brief.steps
  const firstOpen = steps.findIndex((s) => !done.has(s.key))
  const count = steps.filter((s) => done.has(s.key)).length

  async function toggle(key: string, on: boolean) {
    if (preview) return false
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
      return false
    }
    return true
  }

  const go = (n: number) => {
    setPage(n)
    setMsg('')
    if (typeof window !== 'undefined') document.getElementById(`cb-${projectId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  async function finish(i: number) {
    const ok = await toggle(steps[i].key, true)
    if (ok || preview) go(i + 1 < steps.length ? i + 1 : -1)
  }

  const step = page >= 0 ? steps[page] : undefined
  const isDone = step ? done.has(step.key) : false

  return (
    <div className="cb" id={`cb-${projectId}`}>
      {steps.length > 0 && (
        <nav className="cb-stepper" aria-label="Brief pages">
          <button type="button" className={page === -1 ? 'is-on' : ''} onClick={() => go(-1)}>
            Overview
          </button>
          {steps.map((s, i) => (
            <button
              key={s.key}
              type="button"
              className={`${page === i ? 'is-on' : ''}${done.has(s.key) ? ' is-done' : ''}${i === firstOpen ? ' is-now' : ''}`}
              onClick={() => go(i)}
              aria-label={`Step ${i + 1}: ${s.title}${done.has(s.key) ? ' (done)' : ''}`}
            >
              {done.has(s.key) ? '✓' : i + 1}
            </button>
          ))}
          <span className="cb-stepper-count small muted">
            {count} of {steps.length} done
          </span>
        </nav>
      )}

      {page === -1 ? (
        <div className="cb-overview">
          <div className="cb-hero">
            <div className="cb-ring" style={{ ['--pct' as string]: `${steps.length ? (count / steps.length) * 100 : 0}%` }} aria-hidden>
              <span>
                {count}/{steps.length}
              </span>
            </div>
            <div className="stack min0 gap-1">
              <span className="cb-eyebrow">{firstOpen >= 0 ? (count ? 'Pick up where you left off' : 'Start here') : 'All steps done'}</span>
              <strong className="cb-hero-title">{firstOpen >= 0 ? `Step ${firstOpen + 1}: ${steps[firstOpen].title}` : 'Nice work. Josh will take it from here.'}</strong>
            </div>
            {firstOpen >= 0 && (
              <button type="button" className="cb-btn" onClick={() => go(firstOpen)}>
                {count ? 'Continue' : 'Start step 1'} →
              </button>
            )}
          </div>

          {brief.intro && (
            <section className="stack gap-2">
              <h3 className="cb-h">The brief</h3>
              <BriefText text={brief.intro} />
            </section>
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

          {steps.length > 0 && (
            <section className="stack gap-2">
              <h3 className="cb-h">The steps at a glance</h3>
              <ol className="cb-glance">
                {steps.map((s, i) => (
                  <li key={s.key} className={`${done.has(s.key) ? 'is-done' : ''}${i === firstOpen ? ' is-now' : ''}`}>
                    <button type="button" onClick={() => go(i)}>
                      <span className="cb-dot" aria-hidden>{done.has(s.key) ? '✓' : i + 1}</span>
                      <strong>{s.title}</strong>
                      <span className="small muted">{s.due ? `Due ${fmtDay(s.due)}` : done.has(s.key) ? 'Done' : i === firstOpen ? 'Up next' : ''}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      ) : step ? (
        <div className="cb-focus">
          <article className="cb-card">
            <span className="cb-eyebrow">
              Step {page + 1} of {steps.length}
              {isDone ? ' · done' : ''}
            </span>
            <h3 className="cb-card-title">{step.title}</h3>
            {step.due && <span className="small muted">Due {fmtDay(step.due)}</span>}
            {step.detail && <BriefText text={step.detail} />}
            {msg && (
              <p className="small m0" role="alert">
                {msg}
              </p>
            )}
            <div className="cb-card-nav">
              <button type="button" className="cb-btn-quiet" onClick={() => go(page - 1)}>
                ← {page === 0 ? 'Overview' : 'Back'}
              </button>
              {isDone ? (
                <>
                  <button type="button" className="cb-btn-quiet" disabled={preview} onClick={() => toggle(step.key, false)}>
                    Not done yet
                  </button>
                  <button type="button" className="cb-btn" onClick={() => go(page + 1 < steps.length ? page + 1 : -1)}>
                    {page + 1 < steps.length ? 'Next step →' : 'Back to overview'}
                  </button>
                </>
              ) : (
                <button type="button" className="cb-btn" onClick={() => finish(page)} title={preview ? 'Thomas ticks this; your preview just moves on' : undefined}>
                  {page + 1 < steps.length ? 'Done, next step →' : 'Done, finish'}
                </button>
              )}
            </div>
          </article>

          {brief.sections.length > 0 && (
            <aside className="cb-side" aria-label="Tips and how-tos">
              <div className="cb-tabs" role="tablist">
                {brief.sections.map((x, i) => (
                  <button key={x.key} type="button" role="tab" aria-selected={tab === i} className={tab === i ? 'is-on' : ''} onClick={() => setTab(i)}>
                    {x.heading}
                  </button>
                ))}
              </div>
              {brief.sections[tab] && (
                <div role="tabpanel" className="cb-panel">
                  <Walkthrough key={brief.sections[tab].key} id={`${projectId}-${brief.sections[tab].key}`} body={brief.sections[tab].body} />
                </div>
              )}
            </aside>
          )}
        </div>
      ) : null}
    </div>
  )
}
