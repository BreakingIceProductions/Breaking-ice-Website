'use client'

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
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

/** Publer's CDN refuses to show its files on other sites, so don't make the browser wait on them. */
const shows = (url?: string) => {
  if (!url) return false
  try { return !/(^|\.)publer\.(com|io)$/i.test(new URL(url).hostname) } catch { return false }
}

function cover(p: PublerPiece) {
  const m = p.media?.[0]
  if (!m) return undefined
  return { src: m.kind === 'video' ? m.thumb : m.url, video: m.kind === 'video' ? m.url : undefined, many: (p.media?.length ?? 0) > 1 }
}

/** A thumbnail: the image, a video's first frame, or the caption's first words on a tinted tile. */
function Thumb({ p, size }: { p: PublerPiece; size: 'sm' | 'lg' }) {
  const c = cover(p)
  const [broken, setBroken] = useState(false)
  if (c && !broken && shows(c.src)) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="rc-img" src={c.src} alt="" loading="lazy" onError={() => setBroken(true)} />
  }
  if (c?.video && !broken && shows(c.video)) {
    return <video className="rc-img" src={`${c.video}#t=0.5`} muted playsInline preload="metadata" onError={() => setBroken(true)} aria-hidden="true" />
  }
  return <span className={`rc-text-tile rc-text-${size}`}>{p.text.replace(/\s+/g, ' ').trim().slice(0, size === 'sm' ? 40 : 160) || 'No caption'}</span>
}

/** The official embed for a live Instagram or Facebook post (Publer's own images can't be shown off Publer). */
function embedOf(p: PublerPiece): { src: string; network: 'instagram' | 'facebook' } | undefined {
  if (p.state !== 'published') return undefined
  for (const n of p.networks) {
    if (n.network !== 'instagram' || !n.link) continue
    const m = n.link.match(/instagram\.com\/(?:[^/]+\/)?(p|reel|tv)\/([\w-]+)/)
    if (m) return { src: `https://www.instagram.com/${m[1]}/${m[2]}/embed/`, network: 'instagram' }
  }
  for (const n of p.networks) {
    if (n.network !== 'facebook' || !n.link || !/^https:\/\/(www\.|m\.)?facebook\.com\//.test(n.link)) continue
    return { src: `https://www.facebook.com/plugins/post.php?href=${encodeURIComponent(n.link)}&show_text=false&width=500`, network: 'facebook' }
  }
  return undefined
}

function Badges({ p }: { p: PublerPiece }) {
  const nets = [...new Set(p.networks.map((n) => n.network))]
  return (
    <span className="rc-badges" aria-hidden="true">
      {nets.map((n) => <span key={n} className={`rc-badge rc-net-${n}`}>{NET[n]?.short ?? '•'}</span>)}
    </span>
  )
}

/** A post card like Publer's calendar: accounts, time, an image strip, three lines of caption, status. */
function Card({ p, onOpen }: { p: PublerPiece; onOpen: () => void }) {
  const c = cover(p)
  const [broken, setBroken] = useState(false)
  const nets = [...new Map(p.networks.map((n) => [`${n.network}|${n.accountName ?? ''}`, n])).values()]
  return (
    <button type="button" className={`rc-pc rc-${p.state}`} onClick={onOpen} aria-label={`${p.state === 'published' ? 'Posted' : 'Scheduled'} ${fmtTime(p.at)}: ${p.text.slice(0, 60) || 'no caption'}. Open details`}>
      <span className="rc-pc-top">
        <span className="rc-avatars" aria-hidden="true">
          {nets.map((n) => <span key={`${n.network}${n.accountName}`} className={`rc-avatar rc-net-${n.network}`} title={n.accountName}>{NET[n.network]?.short ?? '•'}</span>)}
        </span>
        {nets.length === 1 && nets[0].accountName && <span className="rc-pc-acct">{nets[0].accountName}</span>}
      </span>
      <span className="rc-pc-time"><ClockIcon /> {fmtTime(p.at)}{c && (broken || !shows(c.src)) && <span className="rc-pc-media" title={c.video ? 'Video' : 'Photo'}>{c.video ? <PlayIcon /> : <PhotoIcon />}{(p.media?.length ?? 0) > 1 ? p.media!.length : ''}</span>}</span>
      {c?.src && !broken && shows(c.src) && <Polaroids p={p} onFail={() => setBroken(true)} />}
      <span className="rc-pc-text">{p.text.trim() || 'No caption'}</span>
      <span className={`rc-pc-status rc-status-${p.state}`}>{p.state === 'published' ? <CheckIcon /> : <CalIcon />}<span>{p.state === 'published' ? 'Posted' : 'Scheduled'}</span></span>
    </button>
  )
}

/** Up to three images as overlapping, slightly tilted prints (like the Photos card on the site). */
function Polaroids({ p, onFail }: { p: PublerPiece; onFail: () => void }) {
  const list = (p.media ?? []).map((m) => (m.kind === 'video' ? m.thumb : m.url)).filter((u): u is string => shows(u)).slice(0, 3)
  if (!list.length) return null
  const tilt = list.length === 1 ? [-2] : list.length === 2 ? [-6, 5] : [-8, 1, 7]
  return (
    <span className={`rc-pol rc-pol-${list.length}`} aria-hidden="true">
      {list.map((u, i) => (
        <span key={u} className="rc-pol-print" style={{ '--r': `${tilt[i]}deg`, '--i': i } as CSSProperties}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={u} alt="" loading="lazy" decoding="async" onError={i === 0 ? onFail : undefined} />
        </span>
      ))}
      {(p.media?.length ?? 0) > 3 && <span className="rc-pol-more">+{p.media!.length - 3}</span>}
      {p.media?.[0]?.kind === 'video' && <span className="rc-pol-play"><PlayIcon /></span>}
    </span>
  )
}

const PlayIcon = () => <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M6.5 5.5v5l4-2.5z" fill="currentColor" /></svg>
const PhotoIcon = () => <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" /><circle cx="5.5" cy="6.5" r="1.3" fill="currentColor" /><path d="M2.5 12l3.5-3.5 2.5 2.5 2-2 3 3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /></svg>
const ClockIcon = () => <svg width="11" height="11" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M8 4.5V8l2.5 1.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
const CheckIcon = () => <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="currentColor" /><path d="M4.8 8.2l2.1 2.1 4.3-4.5" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
const CalIcon = () => <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true"><rect x="1.8" y="2.8" width="12.4" height="11.4" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M1.8 6.5h12.4M5 1.5v2.6M11 1.5v2.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>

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

  const accounts = useMemo(() => {
    const m = new Map<string, { key: string; network: Network; name: string; count: number }>()
    for (const p of pieces) for (const n of p.networks) {
      const key = `${n.network}|${n.accountName ?? ''}`
      const a = m.get(key) ?? { key, network: n.network, name: n.accountName || NET[n.network]?.name || 'Other', count: 0 }
      a.count++
      m.set(key, a)
    }
    return [...m.values()].sort((x, y) => x.network.localeCompare(y.network) || x.name.localeCompare(y.name))
  }, [pieces])
  const [hidden, setHidden] = useState<Set<string>>(() => new Set())
  const visible = (p: PublerPiece) => !hidden.size || p.networks.some((n) => !hidden.has(`${n.network}|${n.accountName ?? ''}`))
  const toggle = (k: string) => setHidden((h) => { const n = new Set(h); if (n.has(k)) n.delete(k); else n.add(k); return n })
  const shown = pieces.filter(visible)
  const published = shown.filter((p) => p.state === 'published').length
  const scheduled = shown.length - published

  return (
    <div className="rc">
      <div className="rc-layout">
        <aside className="rc-side" aria-label="Show posts from">
          <p className="rc-side-h">Accounts</p>
          <ul>
            {accounts.map((a) => {
              const on = !hidden.has(a.key)
              return (
                <li key={a.key}>
                  <button type="button" className={`rc-acct${on ? ' on' : ''}`} aria-pressed={on} onClick={() => toggle(a.key)}>
                    <span className={`rc-avatar rc-net-${a.network}`} aria-hidden="true">{NET[a.network]?.short ?? '•'}</span>
                    <span className="rc-acct-name">{a.name}<small>{NET[a.network]?.name}</small></span>
                    <span className="rc-acct-n">{a.count}</span>
                  </button>
                </li>
              )
            })}
          </ul>
          {hidden.size > 0 && <button type="button" className="rc-side-all" onClick={() => setHidden(new Set())}>Show all</button>}
          <div className="rc-legend" aria-hidden="true">
            <span><i className="rc-dot rc-dot-published" /> Posted · {published}</span>
            <span><i className="rc-dot rc-dot-scheduled" /> Scheduled · {scheduled}</span>
          </div>
        </aside>
        <div className="rc-scroll">
          <div className="rc-grid" role="grid" aria-label={`Posts in ${new Date(Date.UTC(y, mo - 1, 15)).toLocaleDateString('en-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' })}`}>
            <div className="rc-row rc-head" role="row">
              {WEEKDAYS.map((d) => <span key={d} role="columnheader" className="rc-wd">{d}</span>)}
            </div>
            {Array.from({ length: cells.length / 7 }, (_, w) => (
              <div key={w} className="rc-row" role="row">
                {cells.slice(w * 7, w * 7 + 7).map((d, i) => {
                  if (d === null) return <span key={i} role="gridcell" className="rc-cell rc-empty" />
                  const k = `${month}-${String(d).padStart(2, '0')}`
                  const list = (byDay.get(k) ?? []).filter(visible)
                  return (
                    <div key={i} role="gridcell" className={`rc-cell${k === todayKey ? ' rc-today' : ''}${k < todayKey ? ' rc-past' : ''}${list.length ? ' rc-has' : ''}`}>
                      <span className="rc-daynum">{new Date(Date.UTC(y, mo - 1, d)).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' })}</span>
                      {list.map((p) => <Card key={p.id} p={p} onOpen={() => setOpen(p)} />)}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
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
  const embed = embedOf(p)
  const media = embed ? [] : (p.media ?? [])
  const m = media[i]
  const [broken, setBroken] = useState(false)
  const shown = METRICS.filter((x) => typeof p.metrics?.[x.key] === 'number')
  return (
    <dialog ref={ref} className="rc-dialog" onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose() }} aria-label="Post details">
      <div className="rc-dlg">
        <div className="rc-dlg-media">
          {embed ? (
            <iframe src={embed.src} title={`The post on ${embed.network === 'instagram' ? 'Instagram' : 'Facebook'}`} className={`rc-dlg-embed rc-dlg-embed-${embed.network}`} loading="lazy" allow="encrypted-media" />
          ) : m && !broken && shows(m.url) ? (
            m.kind === 'video' ? (
              <video src={m.url} poster={m.thumb} controls playsInline className="rc-dlg-img" onError={() => setBroken(true)} />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={m.url} alt={`Image ${i + 1} of the post`} className="rc-dlg-img" onError={() => setBroken(true)} />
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
