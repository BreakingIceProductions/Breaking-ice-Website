'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { MonthKey, Network, PostMetrics, PublerPiece } from '@/retainer/types'

/**
 * The month as a Publer-style calendar: each day holds little thumbnails of its posts, with network
 * badges and a dot for scheduled vs published. Click one for the full image, caption and numbers.
 */

const TZ = 'America/Edmonton'
const NET: Record<Network, { short: string; name: string }> = {
  instagram: { short: 'IG', name: 'Instagram' }, facebook: { short: 'FB', name: 'Facebook' }, linkedin: { short: 'in', name: 'LinkedIn' },
  tiktok: { short: 'TT', name: 'TikTok' }, youtube: { short: 'YT', name: 'YouTube' }, twitter: { short: 'X', name: 'X' },
  threads: { short: '@', name: 'Threads' }, pinterest: { short: 'P', name: 'Pinterest' }, google: { short: 'G', name: 'Google Business' },
  bluesky: { short: 'BS', name: 'Bluesky' }, mastodon: { short: 'M', name: 'Mastodon' }, other: { short: '•', name: 'Other' },
}
const METRICS: { key: keyof PostMetrics; label: string }[] = [
  { key: 'reach', label: 'Reach' },
  { key: 'engagement', label: 'Engagement' },
  { key: 'likes', label: 'Likes' },
  { key: 'comments', label: 'Comments' },
  { key: 'shares', label: 'Shares' },
  { key: 'saves', label: 'Saves' },
  { key: 'videoViews', label: 'Video views' },
  { key: 'linkClicks', label: 'Link clicks' },
]
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

const dayKey = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('en-CA', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })
const fmtLong = (iso: string) => new Date(iso).toLocaleString('en-CA', { timeZone: TZ, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const num = (n: number) => n.toLocaleString('en-CA')

function cover(p: PublerPiece) {
  const m = p.media?.[0]
  if (!m) return undefined
  return { src: m.kind === 'video' ? m.thumb : m.url, video: m.kind === 'video' ? m.url : undefined, many: (p.media?.length ?? 0) > 1 }
}

/** A thumbnail: the image, a video's first frame, or the caption's first words on a tinted tile. */
function Thumb({ p, size }: { p: PublerPiece; size: 'sm' | 'lg' }) {
  const c = cover(p)
  const [broken, setBroken] = useState(false)
  if (c && !broken && c.src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="rc-img" src={c.src} alt="" loading="lazy" onError={() => setBroken(true)} />
  }
  if (c?.video && !broken) {
    return <video className="rc-img" src={`${c.video}#t=0.5`} muted playsInline preload="metadata" onError={() => setBroken(true)} aria-hidden="true" />
  }
  return <span className={`rc-text-tile rc-text-${size}`}>{p.text.replace(/\s+/g, ' ').trim().slice(0, size === 'sm' ? 40 : 160) || 'No caption'}</span>
}

function Badges({ p }: { p: PublerPiece }) {
  const nets = [...new Set(p.networks.map((n) => n.network))]
  return (
    <span className="rc-badges" aria-hidden="true">
      {nets.map((n) => <span key={n} className={`rc-badge rc-net-${n}`}>{NET[n]?.short ?? '•'}</span>)}
    </span>
  )
}

export function ContentCalendar({ month, pieces, todayKey }: { month: MonthKey; pieces: PublerPiece[]; todayKey: string }) {
  const [open, setOpen] = useState<PublerPiece | null>(null)
  const byDay = useMemo(() => {
    const m = new Map<string, PublerPiece[]>()
    for (const p of [...pieces].sort((a, b) => a.at.localeCompare(b.at))) {
      const k = dayKey(p.at)
      m.set(k, [...(m.get(k) ?? []), p])
    }
    return m
  }, [pieces])

  const [y, mo] = month.split('-').map(Number)
  const days = new Date(Date.UTC(y, mo, 0)).getUTCDate()
  const lead = (new Date(Date.UTC(y, mo - 1, 1)).getUTCDay() + 6) % 7 // Monday first
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)]
  while (cells.length % 7) cells.push(null)

  const published = pieces.filter((p) => p.state === 'published').length
  const scheduled = pieces.length - published

  return (
    <div className="rc">
      <div className="rc-legend" aria-hidden="true">
        <span><i className="rc-dot rc-dot-published" /> Posted · {published}</span>
        <span><i className="rc-dot rc-dot-scheduled" /> Scheduled · {scheduled}</span>
      </div>
      <div className="rc-grid" role="grid" aria-label={`Posts in ${new Date(Date.UTC(y, mo - 1, 15)).toLocaleDateString('en-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' })}`}>
        <div className="rc-row rc-head" role="row">
          {WEEKDAYS.map((d) => <span key={d} role="columnheader" className="rc-wd">{d}</span>)}
        </div>
        {Array.from({ length: cells.length / 7 }, (_, w) => (
          <div key={w} className="rc-row" role="row">
            {cells.slice(w * 7, w * 7 + 7).map((d, i) => {
              if (d === null) return <span key={i} role="gridcell" className="rc-cell rc-empty" />
              const k = `${month}-${String(d).padStart(2, '0')}`
              const list = byDay.get(k) ?? []
              return (
                <div key={i} role="gridcell" className={`rc-cell${k === todayKey ? ' rc-today' : ''}${k < todayKey ? ' rc-past' : ''}${list.length ? ' rc-has' : ''}`}>
                  <span className="rc-daynum">{d}</span>
                  <div className="rc-posts">
                    {list.slice(0, 3).map((p) => (
                      <button key={p.id} type="button" className={`rc-post rc-${p.state}`} onClick={() => setOpen(p)} aria-label={`${p.state === 'published' ? 'Posted' : 'Scheduled'} ${fmtTime(p.at)}: ${p.text.slice(0, 60) || 'no caption'}. Open details`}>
                        <Thumb p={p} size="sm" />
                        <Badges p={p} />
                        <i className={`rc-dot rc-dot-${p.state}`} aria-hidden="true" />
                        {(p.media?.length ?? 0) > 1 && <span className="rc-multi" aria-hidden="true">{p.media!.length}</span>}
                      </button>
                    ))}
                    {list.length > 3 && <button type="button" className="rc-more" onClick={() => setOpen(list[3])}>+{list.length - 3}</button>}
                  </div>
                </div>
              )
            })}
          </div>
        ))}
      </div>
      {open && <PostDialog p={open} onClose={() => setOpen(null)} />}
    </div>
  )
}

/** Horizontal strip of the next posts, with thumbnails. Same dialog on click. */
export function UpcomingStrip({ pieces }: { pieces: PublerPiece[] }) {
  const [open, setOpen] = useState<PublerPiece | null>(null)
  return (
    <>
      <ol className="rc-strip">
        {pieces.map((p) => (
          <li key={p.id}>
            <button type="button" className="rc-card" onClick={() => setOpen(p)}>
              <span className="rc-card-media"><Thumb p={p} size="lg" /><Badges p={p} /></span>
              <span className="rc-card-when">{new Date(p.at).toLocaleDateString('en-CA', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' })} · {fmtTime(p.at)}</span>
              <span className="rc-card-text">{p.text.replace(/\s+/g, ' ').trim().slice(0, 90) || 'No caption'}</span>
            </button>
          </li>
        ))}
      </ol>
      {open && <PostDialog p={open} onClose={() => setOpen(null)} />}
    </>
  )
}

/** Top posts as tiles with a bar for engagement, not a table. */
export function TopPosts({ pieces }: { pieces: PublerPiece[] }) {
  const [open, setOpen] = useState<PublerPiece | null>(null)
  const key: keyof PostMetrics = pieces.some((p) => typeof p.metrics?.engagement === 'number') ? 'engagement' : 'reach'
  const top = [...pieces].filter((p) => typeof p.metrics?.[key] === 'number').sort((a, b) => (b.metrics![key] ?? 0) - (a.metrics![key] ?? 0)).slice(0, 6)
  const max = Math.max(1, ...top.map((p) => p.metrics![key] ?? 0))
  if (!top.length) return null
  return (
    <>
      <ol className="rc-top">
        {top.map((p, i) => (
          <li key={p.id}>
            <button type="button" className="rc-top-card" onClick={() => setOpen(p)}>
              <span className="rc-top-rank" aria-hidden="true">{i + 1}</span>
              <span className="rc-top-media"><Thumb p={p} size="lg" /><Badges p={p} /></span>
              <span className="rc-top-body">
                <span className="rc-top-num"><strong>{num(p.metrics![key] ?? 0)}</strong> {key === 'engagement' ? 'engagements' : 'reached'}</span>
                <span className="rc-top-bar" aria-hidden="true"><span style={{ width: `${Math.round(((p.metrics![key] ?? 0) / max) * 100)}%` }} /></span>
                {key === 'engagement' && typeof p.metrics?.reach === 'number' && <span className="rc-top-sub">{num(p.metrics.reach)} reached</span>}
              </span>
            </button>
          </li>
        ))}
      </ol>
      {open && <PostDialog p={open} onClose={() => setOpen(null)} />}
    </>
  )
}

function PostDialog({ p, onClose }: { p: PublerPiece; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [i, setI] = useState(0)
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
    return () => d?.close()
  }, [])
  const media = p.media ?? []
  const m = media[i]
  const shown = METRICS.filter((x) => typeof p.metrics?.[x.key] === 'number')
  return (
    <dialog ref={ref} className="rc-dialog" onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose() }} aria-label="Post details">
      <div className="rc-dlg">
        <div className="rc-dlg-media">
          {m ? (
            m.kind === 'video' ? (
              <video src={m.url} poster={m.thumb} controls playsInline className="rc-dlg-img" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={m.url} alt={`Image ${i + 1} of the post`} className="rc-dlg-img" />
            )
          ) : (
            <span className="rc-text-tile rc-text-lg">{p.text.slice(0, 200) || 'No caption'}</span>
          )}
          {media.length > 1 && (
            <div className="rc-dlg-dots">
              {media.map((_, j) => (
                <button key={j} type="button" className={j === i ? 'on' : ''} onClick={() => setI(j)} aria-label={`Show item ${j + 1} of ${media.length}`} aria-pressed={j === i} />
              ))}
            </div>
          )}
        </div>
        <div className="rc-dlg-side">
          <div className="rc-dlg-top">
            <span className={`pill rt-pill rt-pill-${p.state}`}>{p.state === 'published' ? 'Posted' : 'Scheduled'}</span>
            <button type="button" className="rc-close" onClick={onClose} aria-label="Close">×</button>
          </div>
          <time dateTime={p.at} className="rc-dlg-when">{fmtLong(p.at)}</time>
          <ul className="rc-dlg-nets">
            {p.networks.map((n) => (
              <li key={n.postId}>
                {n.link && p.state === 'published' ? (
                  <a href={n.link} target="_blank" rel="noopener noreferrer" className="rc-dlg-net"><span className={`rc-badge rc-net-${n.network}`}>{NET[n.network]?.short}</span>{NET[n.network]?.name ?? 'Other'} <span aria-hidden="true">↗</span><span className="sr-only"> (opens the live post)</span></a>
                ) : (
                  <span className="rc-dlg-net"><span className={`rc-badge rc-net-${n.network}`}>{NET[n.network]?.short}</span>{NET[n.network]?.name ?? 'Other'}</span>
                )}
              </li>
            ))}
          </ul>
          {shown.length > 0 && (
            <dl className="rc-dlg-metrics">
              {shown.map((x) => (
                <div key={x.key}><dt>{x.label}</dt><dd>{num(p.metrics![x.key]!)}</dd></div>
              ))}
              {typeof p.metrics?.engagementRate === 'number' && <div><dt>Engagement rate</dt><dd>{p.metrics.engagementRate}%</dd></div>}
            </dl>
          )}
          {p.state === 'published' && !shown.length && <p className="rc-dlg-note">Numbers show up a day or two after a post goes out.</p>}
          <p className="rc-dlg-caption">{p.text || 'No caption'}</p>
        </div>
      </div>
    </dialog>
  )
}
