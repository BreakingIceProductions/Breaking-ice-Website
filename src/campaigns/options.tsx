'use client'
/* eslint-disable @next/next/no-img-element -- campaign files come from a signed-in route */
import { useEffect, useRef, useState } from 'react'

type Opt = { n: number; name: string; fullUrl: string; oneUrl?: string }

/**
 * The options as big tiles on a see-through checkerboard. A toggle flips every tile between full
 * colour and one colour; clicking a tile opens it large, with arrows to step through.
 */
export function CampaignOptions({ options }: { options: Opt[] }) {
  const [mode, setMode] = useState<'full' | 'one'>('full')
  const [open, setOpen] = useState<number | null>(null)
  const hasOne = options.some((o) => o.oneUrl)
  const src = (o: Opt, m = mode) => (m === 'one' && o.oneUrl ? o.oneUrl : o.fullUrl)
  return (
    <section className="cp-opts" aria-label="Options">
      {hasOne && (
        <div className="cp-toggle" role="group" aria-label="Show">
          <button type="button" aria-pressed={mode === 'full'} onClick={() => setMode('full')}>Full colour</button>
          <button type="button" aria-pressed={mode === 'one'} onClick={() => setMode('one')}>One colour</button>
        </div>
      )}
      <ol className="cp-grid">
        {options.map((o, i) => (
          <li key={o.n}>
            <button type="button" className="cp-tile" onClick={() => setOpen(i)} aria-label={`Option ${o.n}, ${o.name}. Open large`}>
              <span className="cp-tile-art checker"><img src={src(o)} alt="" /></span>
              <span className="cp-tile-name"><span className="cp-n">{o.n}</span> {o.name}</span>
            </button>
          </li>
        ))}
      </ol>
      {open !== null && <Viewer options={options} index={open} setIndex={setOpen} src={src} />}
    </section>
  )
}

function Viewer({ options, index, setIndex, src }: { options: Opt[]; index: number; setIndex: (i: number | null) => void; src: (o: Opt, m?: 'full' | 'one') => string }) {
  const ref = useRef<HTMLDialogElement>(null)
  const o = options[index]
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setIndex((index + 1) % options.length)
      if (e.key === 'ArrowLeft') setIndex((index - 1 + options.length) % options.length)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [index, options.length, setIndex])
  useEffect(() => () => ref.current?.close(), [])
  return (
    <dialog ref={ref} className="cp-viewer" onClose={() => setIndex(null)} onClick={(e) => { if (e.target === ref.current) setIndex(null) }} aria-label={`Option ${o.n}, ${o.name}`}>
      <div className="cp-viewer-in">
        <div className="cp-viewer-top">
          <strong><span className="cp-n">{o.n}</span> {o.name}</strong>
          <button type="button" className="cp-x" onClick={() => setIndex(null)} aria-label="Close">×</button>
        </div>
        <div className="cp-viewer-pair">
          <figure><span className="cp-viewer-art checker"><img src={src(o, 'full')} alt={`${o.name}, full colour`} /></span><figcaption>Full colour</figcaption></figure>
          {o.oneUrl && <figure><span className="cp-viewer-art checker"><img src={src(o, 'one')} alt={`${o.name}, one colour`} /></span><figcaption>One colour</figcaption></figure>}
        </div>
        <div className="cp-viewer-nav">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setIndex((index - 1 + options.length) % options.length)}>← Previous</button>
          <span className="muted small">{index + 1} of {options.length}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setIndex((index + 1) % options.length)}>Next →</button>
        </div>
      </div>
    </dialog>
  )
}
