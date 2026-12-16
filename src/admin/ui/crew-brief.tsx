'use client'

import { useState } from 'react'
import type { CrewBriefView } from '@/admin/crew'
import { fmtDay } from '@/admin/dates'

/** **bold** inside a line. */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return <>{parts.map((s, i) => (s.startsWith('**') && s.endsWith('**') && s.length > 4 ? <strong key={i}>{s.slice(2, -2)}</strong> : s))}</>
}

/**
 * Plain text from the Studio, shown with a little structure: blank lines split paragraphs,
 * lines starting "- " are bullets and lines starting "1. " are numbered steps.
 */
export function BriefText({ text }: { text: string }) {
  const blocks: { kind: 'p' | 'ul' | 'ol'; lines: string[] }[] = []
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd()
    const kind = /^\s*[-•]\s+/.test(line) ? 'ul' : /^\s*\d+[.)]\s+/.test(line) ? 'ol' : line.trim() ? 'p' : null
    if (!kind) {
      blocks.push({ kind: 'p', lines: [] })
      continue
    }
    const body = kind === 'ul' ? line.replace(/^\s*[-•]\s+/, '') : kind === 'ol' ? line.replace(/^\s*\d+[.)]\s+/, '') : line.trim()
    const last = blocks[blocks.length - 1]
    if (last && last.kind === kind && (kind !== 'p' || last.lines.length)) last.lines.push(body)
    else blocks.push({ kind, lines: [body] })
  }
  return (
    <div className="stack gap-2">
      {blocks
        .filter((b) => b.lines.length)
        .map((b, i) =>
          b.kind === 'p' ? (
            <p key={i} className="m0">
              {b.lines.map((l, j) => (
                <span key={j}>
                  {j > 0 && <br />}
                  <Inline text={l} />
                </span>
              ))}
            </p>
          ) : b.kind === 'ul' ? (
            <ul key={i} className="m0" style={{ paddingLeft: '1.25em' }}>
              {b.lines.map((l, j) => (
                <li key={j}>
                  <Inline text={l} />
                </li>
              ))}
            </ul>
          ) : (
            <ol key={i} className="m0" style={{ paddingLeft: '1.5em' }}>
              {b.lines.map((l, j) => (
                <li key={j} style={{ marginBottom: 'var(--space-1)' }}>
                  <Inline text={l} />
                </li>
              ))}
            </ol>
          ),
        )}
    </div>
  )
}

/** The editor's brief on a contractor's project card: the brief, steps to tick off, and how-tos. `preview` (Josh looking) shows the ticks without changing them. */
export function CrewBrief({ projectId, brief, preview }: { projectId: string; brief: CrewBriefView; preview?: boolean }) {
  const [done, setDone] = useState(() => new Set(brief.steps.filter((s) => s.done).map((s) => s.key)))
  const [msg, setMsg] = useState('')

  async function toggle(key: string, on: boolean) {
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
      setDone(done)
      setMsg('That didn’t save. Try again.')
    }
  }

  const count = brief.steps.filter((s) => done.has(s.key)).length
  return (
    <div className="stack gap-3">
      <h3 className="small m0">Your brief</h3>
      {brief.intro && <BriefText text={brief.intro} />}

      {brief.steps.length > 0 && (
        <div className="stack gap-2">
          <h3 className="small m0">
            Steps{' '}
            <span className="muted">
              · {count} of {brief.steps.length} done
            </span>
          </h3>
          <ul className="a-doc-list">
            {brief.steps.map((s, i) => (
              <li key={s.key}>
                <div
                  className="min0"
                  style={{
                    display: 'flex',
                    gap: 'var(--space-2)',
                    alignItems: 'flex-start',
                  }}
                >
                  <input id={`st-${s.key}`} type="checkbox" checked={done.has(s.key)} disabled={preview} onChange={(e) => toggle(s.key, e.target.checked)} style={{ marginTop: '0.25em' }} />
                  <div className="stack min0">
                    <label htmlFor={`st-${s.key}`} style={{ cursor: 'pointer' }}>
                      <strong style={done.has(s.key) ? { textDecoration: 'line-through', opacity: 0.6 } : undefined}>
                        {i + 1}. {s.title}
                      </strong>
                    </label>
                    {s.detail && (
                      <div className="small muted">
                        <BriefText text={s.detail} />
                      </div>
                    )}
                  </div>
                </div>
                {s.due && <span className="small muted">Due {fmtDay(s.due)}</span>}
              </li>
            ))}
          </ul>
          {msg && (
            <p className="small m0" role="alert">
              {msg}
            </p>
          )}
        </div>
      )}

      {brief.sections.map((x) => (
        <details key={x.key}>
          <summary className="linklike small">{x.heading}</summary>
          <div style={{ marginTop: 'var(--space-3)' }}>
            <BriefText text={x.body} />
          </div>
        </details>
      ))}
    </div>
  )
}
