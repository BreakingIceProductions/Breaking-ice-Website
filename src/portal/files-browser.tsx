'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FileIcon } from './file-icon'
import {
  childFolders, COLOR_NAMES, descendants, fileDate, fmtBytes, fmtDay, fmtDur, folderStats, isCustom, latest, nameKey, pathTo, plain, REVIEW_CHIP, splitVersion, STATUS_COLORS, statusClass,
  type FolderStats, type FsFile, type FsFolder, type FsLibrary, type FsStatus, type FsVersion, type Ratio, type StatusColor,
} from './files-model'
import { isCutFile, makeStrip, readDrop, readPicked, saveStrip, STRIP_FRAMES, uploadCut, uploadToDrive, type Dropped, type UpResult } from './files-client'
import './files.css'

/**
 * The Files tab (Josh, Dec 16), Frame.io style: a folder tree, folder cards with a collage of
 * what's inside, and media cards that stack versions and scrub on hover. One component for both
 * sides: `admin` turns on Josh's controls, and the server sends the client less data, not just
 * fewer buttons (drafts and anything off their page never reach their browser).
 */

type View = { layout: 'grid' | 'list'; sort: 'new' | 'old' | 'name'; size: 's' | 'm' | 'l'; ratio: Ratio; flat: boolean }
const DEFAULT_VIEW: Record<'admin' | 'client', View> = {
  // Josh starts on newest first, so a new upload is the first card. Clients start on name.
  admin: { layout: 'grid', sort: 'new', size: 'm', ratio: 'landscape', flat: false },
  client: { layout: 'grid', sort: 'name', size: 'm', ratio: 'landscape', flat: false },
}
const DRAG_TYPE = 'application/x-bi-files'
const HIDDEN_WORD = 'Hidden from client'

export type FilesProps = {
  admin: boolean
  /** The back office's project id, or the portal's slug. */
  projectId?: string
  slug?: string
  /** Opens a video in the review room (portal: it plays under the files). */
  onOpenRoom?: (key: string) => void
  /** Opens a document for review (portal: the document viewer). */
  onOpenDoc?: (key: string) => void
  /** Where to start: a folder id, or an old Finder address (?at=videos). */
  startAt?: string | null
  /** Back office "view as client": look, never change. */
  readOnly?: boolean
  /** Bump to load the files again (after a client's own upload, say). */
  reloadKey?: number
}

const json = (method: string, url: string, body: unknown) =>
  fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ ok: r.ok, ...(await r.json().catch(() => ({}))) }))

function useView(admin: boolean) {
  const k = `bi-files-view-${admin ? 'admin' : 'client'}`
  const [view, setView] = useState<View>(DEFAULT_VIEW[admin ? 'admin' : 'client'])
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(k) ?? 'null')
      if (saved) setView((v) => ({ ...v, ...saved }))
    } catch {
      /* private window */
    }
  }, [k])
  const change = (p: Partial<View>) =>
    setView((v) => {
      const n = { ...v, ...p }
      try {
        localStorage.setItem(k, JSON.stringify(n))
      } catch {
        /* private window */
      }
      return n
    })
  return [view, change] as const
}

/* ── Icons ─────────────────────────────────────────────────────────────── */

const FolderIcon = ({ big = false }: { big?: boolean }) => (
  <svg className="fx-folder-ico" width={big ? 56 : 18} height={big ? 56 : 18} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M3 7.2A2.2 2.2 0 0 1 5.2 5h4.1c.6 0 1.1.2 1.5.6L12.2 7H18.8A2.2 2.2 0 0 1 21 9.2v8.6a2.2 2.2 0 0 1-2.2 2.2H5.2A2.2 2.2 0 0 1 3 17.8z" />
  </svg>
)
const Chevron = ({ open }: { open: boolean }) => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true" style={{ transform: open ? 'rotate(90deg)' : undefined, transition: 'transform .15s' }}>
    <path d="M9 6l6 6-6 6" />
  </svg>
)
const Dots = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
)
const Layers = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="M12 3 3 8l9 5 9-5-9-5Z" /><path d="m3 13 9 5 9-5" /></svg>
)
const Bubble = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" /></svg>
)
const Play = () => (
  <span className="fx-play" aria-hidden="true">
    <svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" strokeWidth="1.4"><circle cx="12" cy="12" r="9" /><path d="M10 8.5v7l6-3.5z" fill="currentColor" stroke="none" /></svg>
  </span>
)

/* ── Status chips and picker ───────────────────────────────────────────── */

/** The chip a file shows: Josh's label if set, else where the review stands. */
function chipFor(f: FsFile, statuses: FsStatus[], admin: boolean): { word: string; cls: string; quiet?: boolean } | null {
  if (f.label) return { word: f.label, cls: statusClass(statuses, f.label) }
  if (!f.review) return null
  const v = latest(f)
  if (v.final) return { word: 'Final', cls: STATUS_COLORS.paper }
  if (v.review === 'in-progress') return admin ? { word: 'Draft', cls: '', quiet: true } : null
  if (!v.review) return null
  const c = REVIEW_CHIP[v.review]
  // The client's words for the review state.
  const word = admin ? c.word : v.review === 'awaiting-feedback' ? 'Waiting for your feedback' : v.review === 'changes-requested' ? 'Changes in progress' : c.word
  return { word, cls: STATUS_COLORS[c.color] }
}

function StatusPicker({ value, fallback, statuses, onPick, onAdd, onRemove, name, compact = false }: {
  value: string | null
  fallback?: { word: string; cls: string; quiet?: boolean } | null
  statuses: FsStatus[]
  onPick: (label: string | null) => void
  onAdd: (name: string, color: StatusColor) => void
  onRemove: (name: string) => void
  name: string
  compact?: boolean
}) {
  const box = useRef<HTMLDetailsElement>(null)
  const [q, setQ] = useState('')
  const [color, setColor] = useState<StatusColor>('grey')
  useDismiss(box)
  const shown = statuses.filter((s) => s.name.toLowerCase().includes(q.trim().toLowerCase()))
  const exact = statuses.some((s) => s.name.toLowerCase() === q.trim().toLowerCase())
  const close = () => {
    if (box.current) box.current.open = false
    setQ('')
  }
  const cur = value ? { word: value, cls: statusClass(statuses, value), quiet: false } : fallback
  return (
    <details ref={box} className={`fx-status${compact ? ' is-compact' : ''}`} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <summary aria-label={`${name}: ${cur?.word ?? 'none'}. Change`}>
        <span className="fx-status-word">Status</span>
        {cur ? <span className={cur.quiet ? 'fx-quiet' : `fx-chip ${cur.cls}`}>{cur.word}</span> : <span className="fx-quiet">None</span>}
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </summary>
      <div className="fx-pop fx-status-pop" role="dialog" aria-label={`Status of ${name}`}>
        <input className="fx-input" placeholder="Find or add a status" value={q} maxLength={30} onChange={(e) => setQ(e.target.value)} aria-label="Find or add a status" />
        <ul className="fx-status-list">
          <li><button type="button" className="fx-menu-row" onClick={() => (onPick(null), close())}><span className="fx-quiet">No status</span>{!value && <span aria-hidden="true">✓</span>}</button></li>
          {shown.map((s) => (
            <li key={s.name} className="fx-status-li">
              <button type="button" className="fx-menu-row" onClick={() => (onPick(s.name), close())}>
                <span className={`fx-chip ${STATUS_COLORS[s.color]}`}>{s.name}</span>
                {value?.toLowerCase() === s.name.toLowerCase() && <span aria-hidden="true">✓</span>}
              </button>
              {s.custom && <button type="button" className="fx-x" aria-label={`Remove the status ${s.name}`} title="Remove this status (files keep their label)" onClick={() => onRemove(s.name)}>×</button>}
            </li>
          ))}
        </ul>
        {q.trim() && !exact && (
          <div className="fx-status-add">
            <select className="fx-input" value={color} onChange={(e) => setColor(e.target.value as StatusColor)} aria-label="Colour">
              {(Object.keys(STATUS_COLORS) as StatusColor[]).map((c) => <option key={c} value={c}>{COLOR_NAMES[c]}</option>)}
            </select>
            <button type="button" className="fx-btn fx-btn-main" onClick={() => (onAdd(q.trim(), color), onPick(q.trim()), close())}>Add “{q.trim()}”</button>
          </div>
        )}
      </div>
    </details>
  )
}

/** A click anywhere else, or Esc, closes a <details> menu. Esc puts focus back on its button. */
function useDismiss(box: React.RefObject<HTMLDetailsElement | null>) {
  useEffect(() => {
    const shut = () => box.current && (box.current.open = false)
    const away = (e: PointerEvent) => box.current?.open && !box.current.contains(e.target as Node) && shut()
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && box.current?.open) {
        shut()
        box.current.querySelector('summary')?.focus()
      }
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => (document.removeEventListener('pointerdown', away), document.removeEventListener('keydown', esc))
  }, [box])
}

/* ── Media card ────────────────────────────────────────────────────────── */

const building = new Set<string>()

function MediaCard({ file, ratio, admin, statuses, on, picked, showPick, isNew, onSelect, onOpen, onPick, onLabel, onAddStatus, onRemoveStatus, drag }: {
  file: FsFile
  ratio: Ratio
  admin: boolean
  statuses: FsStatus[]
  on: boolean
  picked: boolean
  showPick: boolean
  isNew: boolean
  onSelect: () => void
  onOpen: () => void
  onPick: () => void
  onLabel: (l: string | null) => void
  onAddStatus: (n: string, c: StatusColor) => void
  onRemoveStatus: (n: string) => void
  drag?: React.HTMLAttributes<HTMLElement>
}) {
  const v = latest(file)
  const many = file.versions.length > 1
  const chip = chipFor(file, statuses, admin)
  const video = file.kind === 'video'
  const tags = [
    isNew && { word: 'New', cls: 'fx-tag-hot' },
    admin && file.hiddenAt ? { word: HIDDEN_WORD, cls: 'fx-tag-hot' } : admin && v.draft ? { word: 'Not sent', cls: 'fx-tag-dark' } : null,
  ].filter(Boolean) as { word: string; cls: string }[]
  const sub = [many ? v.word : file.review ? v.word : '', fmtDay(v.date), fmtBytes(v.size)].filter(Boolean).join(' · ')
  const fit = ratio === 'landscape' ? 'contain' : 'cover'

  return (
    <div className={`fx-stack${many ? ' is-many' : ''}${file.versions.length > 2 ? ' is-three' : ''}`} {...drag}>
      {many && file.versions.length > 2 && <span aria-hidden="true" className="fx-sheet fx-sheet-back" />}
      {many && <span aria-hidden="true" className="fx-sheet fx-sheet-front" />}
      <div className={`fx-card${on || picked ? ' is-on' : ''}`}>
        <button type="button" className="fx-card-hit" onClick={onSelect} onDoubleClick={onOpen} aria-pressed={on} aria-label={`${file.name}${many ? `, ${v.word} of ${file.versions.length}` : ''}. Double-click to open`}>
          <Scrub v={video ? v : undefined} ratio={ratio} admin={admin}>
            {v.poster ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={v.poster} alt="" loading="lazy" draggable={false} className={`fx-img fx-fit-${fit}`} />
            ) : video ? <Play /> : (
              <span className="fx-doc"><FileIcon kind={file.kind} ext={file.ext} size={56} /></span>
            )}
            {tags.length > 0 && <span className={`fx-tags${showPick ? ' is-inset' : ''}`}>{tags.map((t) => <span key={t.word} className={`fx-tag ${t.cls}`}>{t.word}</span>)}</span>}
            {many && (
              <span className="fx-pills"><span className="fx-tag fx-tag-dark fx-vpill" aria-label={`Version ${v.n} of ${file.versions.length}`}><Layers />v{v.n} of {file.versions.length}</span></span>
            )}
            <span className="fx-bar">
              <span className="fx-notes">{v.notes > 0 && <><Bubble /><span className={v.openNotes ? 'is-open' : ''}>{v.notes}</span><span className="sr-only"> notes{v.openNotes ? `, ${v.openNotes} open` : ''}</span></>}</span>
              <span className="fx-corner" data-corner>{video && v.duration ? fmtDur(v.duration) : file.ext}</span>
            </span>
          </Scrub>
          <span className="fx-text">
            <span className="fx-title">{file.name}</span>
            {sub && <span className="fx-sub">{sub}</span>}
            {v.changeNote && <span className="fx-change"><strong>What changed: </strong>{v.changeNote}</span>}
          </span>
        </button>
        {(admin || chip) && (
          <div className="fx-status-row">
            {admin ? (
              <StatusPicker name={file.name} value={file.label ?? null} fallback={chip && !file.label ? chip : null} statuses={statuses} onPick={onLabel} onAdd={onAddStatus} onRemove={onRemoveStatus} />
            ) : chip && (
              <span className="fx-status fx-status-ro"><span className="fx-status-word">Status</span><span className={`fx-chip ${chip.cls}`}>{chip.word}</span></span>
            )}
          </div>
        )}
      </div>
      {showPick && (
        <label className="fx-pick" title="Pick">
          <input type="checkbox" checked={picked} onChange={onPick} aria-label={`Pick ${file.name}`} />
        </label>
      )}
    </div>
  )
}

/**
 * The picture, plus the hover scrub on review cuts: moving across it shows the frame for that point
 * and a copper playhead follows. Frames come from the strip (one JPEG of 24 frames); a cut with no
 * strip yet falls back to seeking a muted copy, and Josh's browser builds the missing strip then.
 */
function Scrub({ v, ratio, admin, children }: { v?: FsVersion; ratio: Ratio; admin: boolean; children: React.ReactNode }) {
  const [armed, setArmed] = useState(false)
  const [at, setAt] = useState<number | null>(null)
  const [src, setSrc] = useState<string | null>(null)
  const [strip, setStrip] = useState<{ url: string; ratio: number } | null | undefined>(undefined)
  const [shown, setShown] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const pending = useRef<number | null>(null)
  const raf = useRef(0)
  const next = useRef(0)
  const q = v?.scrub ? `via=${v.scrub.via}&project=${encodeURIComponent(v.scrub.project)}&key=${v.scrub.key}` : ''
  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  useEffect(() => {
    if (!armed || !q) return
    let dead = false
    let made: string | null = null
    const show = (url: string) =>
      new Promise<boolean>((ok) => {
        const img = new Image()
        img.onload = () => (!dead && setStrip({ url, ratio: img.naturalWidth / STRIP_FRAMES / img.naturalHeight }), ok(true))
        img.onerror = () => ok(false)
        img.src = url
      })
    void (async () => {
      if ((v?.strip && (await show(v.strip))) || dead) return
      setStrip(null)
      // The video itself, for the fallback scrub.
      const r = await fetch(`/api/review/play?${q}`, { cache: 'no-store' }).then((x) => x.json()).catch(() => ({}))
      if (!dead && r.url) setSrc(r.url)
      if (!admin || building.has(q)) return
      building.add(q)
      try {
        const m = await fetch(`/api/files/strip?${q}&make=1`, { cache: 'no-store' })
        if (m.status !== 200) return
        const { src: from } = (await m.json()) as { src?: string }
        const blob = from ? await makeStrip(from, { crossOrigin: true }) : null
        if (!blob) return
        await saveStrip(q, blob)
        made = URL.createObjectURL(blob)
        if (!dead) await show(made)
      } finally {
        building.delete(q)
      }
    })()
    return () => {
      dead = true
      if (made) URL.revokeObjectURL(made)
    }
  }, [armed, q, v?.strip, admin])

  const seek = (frac: number) => {
    const el = video.current
    const dur = el && Number.isFinite(el.duration) && el.duration > 0 ? el.duration : v?.duration ?? 0
    if (!el || !dur || el.readyState < 1 || el.seeking) return void (pending.current = frac)
    pending.current = null
    el.currentTime = Math.min(dur - 0.05, Math.max(0, frac * dur))
  }
  const move = (e: React.PointerEvent<HTMLElement>) => {
    if (!q || e.pointerType === 'touch') return
    const r = e.currentTarget.getBoundingClientRect()
    next.current = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    setArmed(true)
    // At most one update a frame, however fast the pointer reports.
    if (!raf.current)
      raf.current = requestAnimationFrame(() => {
        raf.current = 0
        setAt(next.current)
        if (strip === null) seek(next.current)
      })
  }
  const leave = () => {
    cancelAnimationFrame(raf.current)
    raf.current = 0
    setAt(null)
    setShown(false)
  }
  const settled = () => {
    setShown(true)
    if (pending.current !== null) seek(pending.current)
  }
  const frame = strip ? Math.min(STRIP_FRAMES - 1, Math.floor((at ?? 0) * STRIP_FRAMES)) : 0

  return (
    <span className={`fx-pic fx-r-${ratio}`} onPointerMove={move} onPointerLeave={leave}>
      {children}
      {strip && at !== null && (
        <span aria-hidden="true" className="fx-strip-box">
          <span className="fx-strip" style={{ width: `min(100%, calc(100cqh * ${strip.ratio}))`, aspectRatio: String(strip.ratio), backgroundImage: `url(${strip.url})`, backgroundSize: `${STRIP_FRAMES * 100}% 100%`, backgroundPosition: `${(frame / (STRIP_FRAMES - 1)) * 100}% 0` }} />
        </span>
      )}
      {src && strip === null && (
        <video ref={video} src={src} muted playsInline preload="metadata" aria-hidden="true" onLoadedMetadata={settled} onSeeked={settled} className={`fx-scrub-video${at !== null && shown ? ' is-on' : ''}`} />
      )}
      {at !== null && q && (
        <>
          <span aria-hidden="true" className="fx-playhead" style={{ left: `calc(${at * 100}% - 1px)` }} />
          {v?.duration ? <span aria-hidden="true" className="fx-playhead-time">{fmtDur(at * v.duration)}</span> : null}
        </>
      )}
    </span>
  )
}

/* ── Folder card ───────────────────────────────────────────────────────── */

function FolderCard({ folder, stats, admin, over, picked, showPick, statuses, drop, drag, onOpen, onPick, onRename, onLabel, onHide, onDelete, onCopy, onAddStatus, onRemoveStatus }: {
  folder: FsFolder
  stats: FolderStats
  admin: boolean
  over: boolean
  picked: boolean
  showPick: boolean
  statuses: FsStatus[]
  drop: React.HTMLAttributes<HTMLElement>
  drag?: React.HTMLAttributes<HTMLElement>
  onOpen: () => void
  onPick: () => void
  onRename: () => void
  onLabel: (l: string | null) => void
  onHide: () => void
  onDelete: () => void
  onCopy: () => void
  onAddStatus: (n: string, c: StatusColor) => void
  onRemoveStatus: (n: string) => void
}) {
  const n = stats.items
  const lit = picked || over
  // A poster that fails to load is dropped, so a folder never shows a black collage.
  const [bad, setBad] = useState<string[]>([])
  const [a, b, c] = stats.posters.filter((x) => !bad.includes(x))
  const img = (src: string) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" loading="lazy" draggable={false} onError={() => setBad((x) => (x.includes(src) ? x : [...x, src]))} />
  )
  const menu = useRef<HTMLDetailsElement>(null)
  useDismiss(menu)
  return (
    <div className={`fx-fcard${lit ? ' is-lit' : ''}`} {...drop} {...drag}>
      <svg aria-hidden="true" viewBox="0 0 300 40" preserveAspectRatio="none" className="fx-fback">
        <path d="M0 40V12Q0 0 12 0H112C142 0 142 14 172 14H288Q300 14 300 26V40Z" />
      </svg>
      <button type="button" className="fx-ffront" onClick={onOpen} aria-label={`Open ${plain(folder.name)}`}>
        <span className="fx-collage">
          {a ? (
            <span className={`fx-col fx-col-${c ? 3 : b ? 2 : 1}`}>
              {img(a)}
              {b && (c ? <span className="fx-col-right">{img(b)}{img(c)}</span> : img(b))}
            </span>
          ) : (
            <span className="fx-col-empty"><FolderIcon big /></span>
          )}
          {(folder.label || (admin && folder.hiddenAt)) && (
            <span className="fx-fchips">
              {folder.label && <span className={`fx-chip ${statusClass(statuses, folder.label)}`}>{folder.label}</span>}
              {admin && folder.hiddenAt && <span className="fx-tag fx-tag-hot">{HIDDEN_WORD}</span>}
            </span>
          )}
        </span>
        <span className="fx-ffoot">
          <span className="fx-fname">{plain(folder.name)}</span>
          <span className="fx-fmeta">{n === 0 ? 'Empty' : `${n} ${n === 1 ? 'item' : 'items'}${stats.bytes > 0 ? ` · ${fmtBytes(stats.bytes)}` : ''}`}</span>
          {(stats.review > 0 || stats.open > 0) && (
            <span className="fx-fmeta2">{[stats.review > 0 ? `${stats.approved} of ${stats.review} approved` : '', stats.open > 0 ? `${stats.open} with notes` : ''].filter(Boolean).join(' · ')}</span>
          )}
        </span>
      </button>
      {showPick && (
        <label className="fx-pick fx-pick-folder" title="Pick">
          <input type="checkbox" checked={picked} onChange={onPick} aria-label={`Pick ${plain(folder.name)}`} />
        </label>
      )}
      {admin && folder.custom && (
        <details ref={menu} className="fx-fmenu">
          <summary aria-label={`${plain(folder.name)} options`} className="fx-icon-btn"><Dots /></summary>
          <div className="fx-pop fx-pop-up">
            <button type="button" className="fx-menu-row" onClick={onRename}>Rename</button>
            <div className="fx-menu-pad"><StatusPicker compact name={plain(folder.name)} value={folder.label ?? null} statuses={statuses} onPick={onLabel} onAdd={onAddStatus} onRemove={onRemoveStatus} /></div>
            <button type="button" className="fx-menu-row" onClick={onCopy}>Copy the client’s link</button>
            <button type="button" className="fx-menu-row" onClick={onHide}>{folder.hiddenAt ? 'Show to the client' : 'Hide from the client'}</button>
            <button type="button" className="fx-menu-row is-danger" disabled={n > 0} onClick={onDelete} title={n > 0 ? 'Move what is inside out first' : undefined}>Delete (empty folders only)</button>
          </div>
        </details>
      )}
    </div>
  )
}

/* ── View menu ─────────────────────────────────────────────────────────── */

function ViewMenu({ admin, view, ratio, clientRatio, onChange, onDefault }: { admin: boolean; view: View; ratio: Ratio; clientRatio: Ratio; onChange: (p: Partial<View>) => void; onDefault: (r: Ratio) => void }) {
  const box = useRef<HTMLDetailsElement>(null)
  useDismiss(box)
  const seg = <T extends string>(label: string, opts: [T, string][], cur: T, set: (v: T) => void) => (
    <>
      <p className="fx-mlabel">{label}</p>
      <div className="fx-seg" role="group" aria-label={label}>
        {opts.map(([k, l]) => <button key={k} type="button" aria-pressed={cur === k} onClick={() => set(k)}>{l}</button>)}
      </div>
    </>
  )
  return (
    <details ref={box} className="fx-view">
      <summary className="fx-btn">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></svg>
        View
      </summary>
      <div className="fx-pop fx-view-pop">
        {seg('Layout', [['grid', 'Grid'], ['list', 'List']], view.layout, (layout) => onChange({ layout }))}
        {seg('Order', [['new', 'Newest'], ['old', 'Oldest'], ['name', 'Name']], view.sort, (sort) => onChange({ sort }))}
        {admin && (
          <>
            {seg('Card size', [['s', 'S'], ['m', 'M'], ['l', 'L']], view.size, (size) => onChange({ size }))}
            {seg('Aspect ratio', [['landscape', 'Wide'], ['square', 'Square'], ['portrait', 'Tall']], ratio, (r) => onChange({ ratio: r }))}
            <button type="button" className="fx-btn fx-btn-block" disabled={ratio === clientRatio} onClick={() => onDefault(ratio)}>
              {ratio === clientRatio ? 'This is the shape the client sees' : 'Make this the client’s shape'}
            </button>
            <label className="fx-switch">
              <span>Flatten folders<span className="fx-hint">Show every file in the folders below</span></span>
              <input type="checkbox" checked={view.flat} onChange={(e) => onChange({ flat: e.target.checked })} />
            </label>
          </>
        )}
      </div>
    </details>
  )
}

/* ── Is this a new version? ────────────────────────────────────────────── */

type Choice = { versionOf: string } | { fresh: string }
type AskEntry = { file: File; target: string | null; stacks: { id: string; name: string; next: number }[] }

function VersionAsk({ entries, folderName, onGo, onCancel }: { entries: AskEntry[]; folderName: string; onGo: (c: Map<File, Choice>) => void; onCancel: () => void }) {
  const [picks, setPicks] = useState<Record<number, string>>(() => Object.fromEntries(entries.map((e, i) => [i, e.stacks.find((s) => nameKey(s.name) === nameKey(e.file.name))?.id ?? ''])))
  const go = (allNew = false) => {
    const out = new Map<File, Choice>()
    entries.forEach((e, i) => {
      const id = allNew ? '' : picks[i]
      const s = e.stacks.find((x) => x.id === id)
      out.set(e.file, s ? { versionOf: s.name } : { fresh: splitVersion(e.file.name).base })
    })
    onGo(out)
  }
  return (
    <div role="group" aria-label="Is this a new version?" className="fx-ask">
      <p className="fx-ask-h">Is this a new version?</p>
      <p className="fx-muted">Pick a video to add a version to, or keep it as a new video. New uploads stay drafts until you press Send.</p>
      <ul className="fx-ask-list">
        {entries.map((e, i) => (
          <li key={i}>
            <span className="fx-ask-name" title={e.file.name}>{e.file.name}</span>
            <select className="fx-input" value={picks[i]} onChange={(ev) => setPicks((p) => ({ ...p, [i]: ev.target.value }))} aria-label={`What ${e.file.name} is`}>
              {e.stacks.map((s) => <option key={s.id} value={s.id}>New version of {s.name} (Version {s.next})</option>)}
              <option value="">New video ({splitVersion(e.file.name).base}) in {folderName}</option>
            </select>
          </li>
        ))}
      </ul>
      <div className="fx-row">
        <button type="button" className="fx-btn fx-btn-main" onClick={() => go()}>{entries.length === 1 ? 'Save upload' : `Save ${entries.length} uploads`}</button>
        {entries.length > 3 && <button type="button" className="fx-btn" onClick={() => go(true)}>Save all {entries.length} as new videos</button>}
        <button type="button" className="fx-btn" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  )
}

/* ── The browser ───────────────────────────────────────────────────────── */

type Up = { key: string; name: string; size: number; sent: number; state: 'queued' | 'up' | 'done' | 'error'; note?: string }
type Job = { key: string; file: File; target: string | null; title?: string }

export function FilesBrowser({ admin, projectId = '', slug = '', onOpenRoom, onOpenDoc, startAt = null, readOnly = false, reloadKey = 0 }: FilesProps) {
  const canEdit = admin && !readOnly
  const [lib, setLib] = useState<FsLibrary | null>(null)
  const [failed, setFailed] = useState(false)
  const [at, setAt] = useState<string | null>(() => (startAt === 'videos' || startAt === 'documents' || startAt === 'assets' || startAt === 'finals' || isCustom(startAt) ? startAt : null))
  const [sel, setSel] = useState<string | null>(null)
  const [selV, setSelV] = useState<number | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [over, setOver] = useState<string | null>(null)
  const [dropAll, setDropAll] = useState(false)
  const [toast, setToast] = useState('')
  const [ups, setUps] = useState<Up[]>([])
  const [ask, setAsk] = useState<{ entries: AskEntry[]; rest: Job[] } | null>(null)
  const [sending, setSending] = useState<string[] | null>(null)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [view, setView] = useView(admin)
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const fileInput = useRef<HTMLInputElement>(null)
  const dirInput = useRef<HTMLInputElement>(null)
  const xhrs = useRef(new Set<XMLHttpRequest>())
  const stop = useRef(false)

  const src = admin ? `/api/files?via=admin&projectId=${encodeURIComponent(projectId)}` : `/api/files?via=portal&project=${encodeURIComponent(slug)}`
  const load = useCallback(async () => {
    try {
      const r = await fetch(src, { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok || !j.library) throw new Error()
      setLib(j.library)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [src])
  useEffect(() => void load(), [load, reloadKey])

  const say = (t: string) => {
    setToast(t)
    window.setTimeout(() => setToast((x) => (x === t ? '' : x)), 6000)
  }
  const act = async (body: Record<string, unknown>, done?: string) => {
    const r = await json('POST', '/api/files', { projectId, ...body })
    if (!r.ok) say(r.error === 'not-empty' ? 'That folder isn’t empty. Move what is inside out first.' : 'That didn’t save. Try again.')
    else if (done) say(done)
    await load()
    return r
  }

  const ratio = admin ? view.ratio : lib?.ratio ?? 'landscape'
  const folders = lib?.folders ?? []
  const statuses = lib?.statuses ?? []
  const crumbs = pathTo(folders, at)
  const here = at ? folders.find((f) => f.id === at) : undefined
  // A folder that went away (deleted, or hidden from the client) falls back to the top.
  useEffect(() => {
    if (lib && at && !here) setAt(null)
  }, [lib, at, here])

  const sorter = (a: FsFile, b: FsFile) =>
    view.sort === 'name' ? a.name.localeCompare(b.name, undefined, { numeric: true }) : view.sort === 'old' ? fileDate(a).localeCompare(fileDate(b)) : fileDate(b).localeCompare(fileDate(a))
  const inside = useMemo(() => (at ? descendants(folders, at) : null), [folders, at])
  const shownFolders = view.flat ? [] : childFolders(folders, at)
  const shownFiles = (lib?.files ?? [])
    .filter((f) => (view.flat ? !inside || inside.has(f.folderId) : at !== null && f.folderId === at))
    .sort(sorter)
  const statsOf = useCallback((id: string) => folderStats(lib ?? { folders: [], files: [] }, id), [lib])
  const allBytes = shownFiles.reduce((n, f) => n + (latest(f).size ?? 0), 0) + shownFolders.reduce((n, f) => n + statsOf(f.id).bytes, 0)
  const selected = sel ? lib?.files.find((f) => f.id === sel) : undefined
  const pickable = [...shownFiles.map((f) => f.id), ...shownFolders.filter((f) => f.custom).map((f) => f.id)]

  const open1 = (f: FsFile, v = latest(f)) => {
    const o = v.open
    if (!o) return v.download ? void (window.location.href = v.download) : say('Nothing to open yet.')
    if (o.kind === 'room') return onOpenRoom?.(o.key)
    if (o.kind === 'doc') return onOpenDoc?.(o.key)
    if (o.external) window.open(o.href, '_blank', 'noopener')
    else window.location.href = o.href
  }
  const togglePick = (id: string) =>
    setPicked((p) => {
      const n = new Set(p)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  /* ── Uploads ── */

  const runJobs = async (jobs: Job[]) => {
    if (!jobs.length) return
    stop.current = false
    setUps((u) => [...u.filter((x) => x.state !== 'done'), ...jobs.map((j) => ({ key: j.key, name: j.file.name, size: j.file.size, sent: 0, state: 'queued' as const }))])
    const set = (key: string, p: Partial<Up>) => setUps((u) => u.map((x) => (x.key === key ? { ...x, ...p } : x)))
    const queue = [...jobs]
    let sample = false
    const moved: { id: string; to: string }[] = []
    // Two upload slots shared by every file: 40 files in 12 folders still go two at a time.
    const slot = async () => {
      while (queue.length && !stop.current) {
        const j = queue.shift()!
        set(j.key, { state: 'up' })
        const ctl = { onBytes: (n: number) => set(j.key, { sent: n }), cancelled: () => stop.current, track: (x: XMLHttpRequest) => xhrs.current.add(x) }
        const root = pathTo(folders, j.target)[0]?.id
        let r: UpResult
        if (isCutFile(j.file)) r = await uploadCut(projectId, j.file, j.title ?? splitVersion(j.file.name).base, ctl)
        else r = await uploadToDrive(projectId, j.file, root === 'finals' ? 'Final Files' : root === 'documents' || (root === 'videos' && /\.(pdf|docx?|pptx?|key|pages)$/i.test(j.file.name)) ? 'Documents' : 'Reference Assets', ctl)
        if (r.ok) {
          sample ||= Boolean(r.sample)
          if (j.target && isCustom(j.target) && !r.sample) moved.push({ id: r.id, to: j.target })
          set(j.key, { state: 'done', sent: j.file.size })
          setFresh((s) => new Set([...s, r.id]))
        } else set(j.key, { state: 'error', note: r.error })
      }
    }
    await Promise.all([slot(), slot()])
    // Files dropped on one of Josh's folders: one move per folder, nothing moves in storage.
    const byFolder = new Map<string, string[]>()
    for (const m of moved) byFolder.set(m.to, [...(byFolder.get(m.to) ?? []), m.id])
    for (const [to, list] of byFolder) await json('POST', '/api/files', { projectId, action: 'move', ids: list, folderId: to })
    if (sample) say('Sample mode: the uploads ran, but nothing was saved.')
    await load()
  }

  /** Files going somewhere. Cuts into a folder with videos in it ask first: a new version, or a new video? */
  const upload = (items: Dropped[], target: string | null, fromFolder = false) => {
    if (!canEdit || !items.length) return
    const jobs: Job[] = items.map((it, i) => ({ key: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`, file: it.file, target }))
    const cuts = jobs.filter((j) => isCutFile(j.file))
    if (fromFolder || !cuts.length || !lib) return void runJobs(jobs)
    const pool = target ? lib.files.filter((f) => descendants(folders, target).has(f.folderId)) : lib.files
    const stacks = pool.filter((f) => f.review && f.kind === 'video').map((f) => ({ id: f.id, name: f.name, next: f.versions.length + 1 }))
    if (!stacks.length) return void runJobs(jobs)
    setAsk({ entries: cuts.map((j) => ({ file: j.file, target, stacks })), rest: jobs.filter((j) => !isCutFile(j.file)) })
  }

  /** A folder from Finder: each folder in it becomes one of Josh's folders, under the open one. */
  const uploadTree = async (items: Dropped[], target: string | null) => {
    const ids = new Map<string, string | null>([['', target]])
    for (const it of items) {
      for (let d = 1; d <= it.dirs.length; d++) {
        const k = it.dirs.slice(0, d).join('/')
        if (ids.has(k)) continue
        const r = await json('POST', '/api/files', { projectId, action: 'folder-new', parentId: ids.get(it.dirs.slice(0, d - 1).join('/')) ?? null, name: it.dirs[d - 1] })
        ids.set(k, r.ok ? r.id : target)
      }
    }
    await load()
    const groups = new Map<string | null, Dropped[]>()
    for (const it of items) {
      const t = ids.get(it.dirs.join('/')) ?? target
      groups.set(t, [...(groups.get(t) ?? []), it])
    }
    const jobs: Job[] = []
    for (const [t, list] of groups) for (const it of list) jobs.push({ key: `${Date.now()}-${jobs.length}`, file: it.file, target: t })
    await runJobs(jobs)
  }

  const onDropFiles = (e: React.DragEvent, target: string | null) => {
    e.preventDefault()
    e.stopPropagation()
    setDropAll(false)
    setOver(null)
    if (!canEdit) return
    const internal = e.dataTransfer.getData(DRAG_TYPE)
    if (internal) {
      const { files, folders: fs } = JSON.parse(internal) as { files: string[]; folders: string[] }
      if (files.length) void act({ action: 'move', ids: files, folderId: target }, `Moved ${files.length} ${files.length === 1 ? 'file' : 'files'}.`)
      for (const f of fs) if (f !== target) void act({ action: 'folder-move', id: f, parentId: target })
      setPicked(new Set())
      return
    }
    // Read everything now: the drop empties once this event ends.
    void readDrop(e.dataTransfer).then((r) => {
      if (r.skipped) say(`Skipped ${r.skipped} hidden or empty ${r.skipped === 1 ? 'file' : 'files'}.`)
      if (r.hasFolder) void uploadTree(r.items, target)
      else upload(r.items, target)
    })
  }
  const dropOn = (id: string | null): React.HTMLAttributes<HTMLElement> =>
    canEdit
      ? {
          onDragOver: (e) => (e.preventDefault(), e.stopPropagation(), setOver(id ?? 'root')),
          onDragLeave: () => setOver((o) => (o === (id ?? 'root') ? null : o)),
          onDrop: (e) => onDropFiles(e, id),
        }
      : {}
  const dragOf = (kind: 'file' | 'folder', id: string): React.HTMLAttributes<HTMLElement> =>
    canEdit
      ? {
          draggable: true,
          onDragStart: (e) => {
            // Dragging a picked card takes the whole picked group with it.
            const group = picked.has(id) ? [...picked] : [id]
            const fs = group.filter((x) => !isCustom(x))
            const ds = group.filter((x) => isCustom(x))
            if (kind === 'folder' && !ds.includes(id)) ds.push(id)
            e.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ files: fs, folders: ds }))
            e.dataTransfer.effectAllowed = 'move'
          },
        }
      : {}

  /* ── Picked actions ── */

  const pickedFiles = (lib?.files ?? []).filter((f) => picked.has(f.id))
  const pickedFolders = folders.filter((f) => picked.has(f.id))
  const allHidden = pickedFiles.length + pickedFolders.length > 0 && pickedFiles.every((f) => f.hiddenAt) && pickedFolders.every((f) => f.hiddenAt)
  const drafts = (files: FsFile[]) => files.flatMap((f) => f.versions.filter((v) => v.draft).map((v) => v.key))

  const setHidden = async (hidden: boolean) => {
    if (pickedFiles.length) await json('POST', '/api/files', { projectId, action: 'hide', ids: pickedFiles.map((f) => f.id), hidden })
    for (const f of pickedFolders) await json('POST', '/api/files', { projectId, action: 'folder-hide', id: f.id, hidden })
    say(hidden ? 'Hidden from the client. Nothing was deleted.' : 'Back on the client’s page.')
    await load()
  }

  const remove = async (files: FsFile[], fs: FsFolder[]) => {
    const full = fs.filter((f) => statsOf(f.id).items > 0 || folders.some((x) => x.parentId === f.id))
    const n = files.length + fs.length - full.length
    if (!n) return say('Those folders aren’t empty. Move what is inside out first.')
    const ok = window.confirm(
      `Delete ${n} ${n === 1 ? 'item' : 'items'}? This can’t be undone. It removes every version, every note, and the copy the client sees. Files in Drive go to Drive’s trash.${full.length ? ` ${full.length} ${full.length === 1 ? 'folder has' : 'folders have'} files inside and will stay.` : ''}`,
    )
    if (!ok) return
    const tasks: (() => Promise<unknown>)[] = []
    for (const f of files) for (const v of f.versions) tasks.push(() => (f.review ? json('DELETE', '/api/admin/version', { projectId, key: v.key }) : json('DELETE', '/api/admin/files', { projectId, fileId: v.key })))
    for (const f of fs.filter((x) => !full.includes(x))) tasks.push(() => json('POST', '/api/files', { projectId, action: 'folder-delete', id: f.id }))
    // Three at a time.
    const run = async () => {
      while (tasks.length) await tasks.shift()!()
    }
    await Promise.all([run(), run(), run()])
    setPicked(new Set())
    setSel(null)
    say(lib?.sample ? 'Sample mode: nothing was deleted.' : `Deleted ${n} ${n === 1 ? 'item' : 'items'}.`)
    await load()
  }

  const addStatus = (name: string, color: StatusColor) => void act({ action: 'status-add', name, color })
  const removeStatus = (name: string) => void act({ action: 'status-remove', name }, `Removed “${name}” from the list. Files keep their label.`)
  const labelFiles = (ids: string[], label: string | null) => void act({ action: 'label', ids, label })

  const newFolder = async () => {
    const name = window.prompt('Name the new folder', '')?.trim()
    if (!name) return
    const r = await act({ action: 'folder-new', parentId: at, name })
    if (r.ok) setFresh((s) => new Set([...s, r.id as string]))
  }

  /* ── Render ── */

  if (failed && !lib) return <div className="fx fx-empty-box"><p>Couldn’t load the files. <button type="button" className="fx-link" onClick={load}>Try again</button></p></div>
  if (!lib) return <div className="fx fx-empty-box" aria-busy="true"><p className="fx-muted">Loading files…</p></div>

  const hasPanel = Boolean(selected)
  const grid = `fx-grid fx-size-${admin ? view.size : 'm'}${hasPanel ? ' has-panel' : ''}`
  const count = `${shownFiles.length} ${shownFiles.length === 1 ? 'asset' : 'assets'}${shownFolders.length ? ` · ${shownFolders.length} ${shownFolders.length === 1 ? 'folder' : 'folders'}` : ''}${allBytes ? ` · ${fmtBytes(allBytes)}` : ''}`
  const showPick = canEdit
  const allPicked = pickable.length > 0 && pickable.every((id) => picked.has(id))
  const upActive = ups.filter((u) => u.state === 'queued' || u.state === 'up')
  const upTotal = ups.reduce((n, u) => n + u.size, 0)
  const upSent = ups.reduce((n, u) => n + (u.state === 'done' ? u.size : u.sent), 0)
  const homeName = (id: string | null) => (id ? plain(folders.find((f) => f.id === id)?.name ?? '') : 'All files')
  const pathName = (f: FsFolder) => pathTo(folders, f.id).map((x) => plain(x.name)).join(' / ')
  const sendable = drafts(pickedFiles.length ? pickedFiles : selected ? [selected] : [])

  return (
    <div
      className={`fx${dropAll ? ' is-dropping' : ''}`}
      onDragOver={canEdit ? (e) => (e.preventDefault(), !e.dataTransfer.types.includes(DRAG_TYPE) && setDropAll(true)) : undefined}
      onDragLeave={canEdit ? (e) => e.currentTarget === e.target && setDropAll(false) : undefined}
      onDrop={canEdit ? (e) => onDropFiles(e, at) : undefined}
    >
      {/* Tree: wide boxes only. On narrow ones the folders show as cards. */}
      <nav className="fx-tree" aria-label="Folders">
        <div className={`fx-trow${at === null ? ' is-on' : ''}${over === 'root' ? ' is-over' : ''}`} {...dropOn(null)}>
          <span className="fx-tchev" />
          <button type="button" onClick={() => (setAt(null), setSel(null))}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="m21 17-5-5-9 8" /></svg>
            <span className="fx-tname">All files</span>
            <span className="fx-tcount">{lib.files.length}</span>
          </button>
        </div>
        <Tree folders={folders} parent={null} depth={0} at={at} over={over} open={open} admin={admin} crumbs={crumbs} statsOf={statsOf}
          onOpen={(id) => (setAt(id), setSel(null), setPicked(new Set()))} onToggle={(id) => setOpen((o) => ({ ...o, [id]: !o[id] }))} dropOn={dropOn} />
      </nav>

      <div className="fx-main">
        <div className="fx-head">
          <nav className="fx-crumbs" aria-label="Where you are">
            <button type="button" onClick={() => setAt(null)} aria-current={at === null ? 'page' : undefined}>All files</button>
            {crumbs.map((f) => (
              <span key={f.id}><span aria-hidden="true"> / </span><button type="button" onClick={() => setAt(f.id)} aria-current={f.id === at ? 'page' : undefined}>{plain(f.name)}</button></span>
            ))}
          </nav>
          <div className="fx-tools">
            <ViewMenu admin={admin} view={view} ratio={ratio} clientRatio={lib.ratio} onChange={setView} onDefault={(r) => void act({ action: 'ratio', ratio: r }, 'Saved. Clients now see this shape.')} />
            {canEdit && <button type="button" className="fx-btn" onClick={newFolder}>New folder</button>}
            {canEdit && (
              <button type="button" className="fx-btn" disabled={!sendable.length} onClick={() => setSending(sendable)} title={sendable.length ? undefined : 'Pick a draft to send'}>
                Send{sendable.length ? ` ${sendable.length}` : ''}
              </button>
            )}
            {canEdit && (
              <details className="fx-add">
                <summary className="fx-btn fx-btn-main">Add files</summary>
                <div className="fx-pop fx-add-pop">
                  <button type="button" className="fx-menu-row" onClick={() => fileInput.current?.click()}>Add files</button>
                  <button type="button" className="fx-menu-row" onClick={() => dirInput.current?.click()}>Add a folder</button>
                  <p className="fx-hint fx-menu-pad">Or drop files or whole folders anywhere here. Cuts go up as drafts.</p>
                </div>
              </details>
            )}
            <input ref={fileInput} type="file" multiple hidden onChange={(e) => (upload([...(e.target.files ?? [])].map((file) => ({ file, dirs: [] })), at), (e.target.value = ''))} />
            <input ref={dirInput} type="file" hidden multiple {...({ webkitdirectory: '' } as Record<string, string>)} onChange={(e) => {
              const r = readPicked(e.target.files)
              e.target.value = ''
              if (r.skipped) say(`Skipped ${r.skipped} hidden or empty ${r.skipped === 1 ? 'file' : 'files'}.`)
              void uploadTree(r.items, at)
            }} />
          </div>
        </div>

        <div className="fx-count">
          {showPick && pickable.length > 0 && (
            <input type="checkbox" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(pickable))} aria-label="Pick everything here" />
          )}
          <span>{count}</span>
          {lib.sample && <span className="fx-tag fx-tag-dark">Sample data</span>}
          {!lib.drive && <span className="fx-muted">Drive isn’t connected, so Reference Assets and Final Files can’t list.</span>}
        </div>

        {canEdit && picked.size > 0 && (
          <div className="fx-pickbar" role="toolbar" aria-label="Picked items">
            <strong>{picked.size} picked</strong>
            <select className="fx-input" value="" onChange={(e) => {
              const to = e.target.value === '__top' ? null : e.target.value
              if (!e.target.value) return
              if (pickedFiles.length) void act({ action: 'move', ids: pickedFiles.map((f) => f.id), folderId: to }, `Moved to ${homeName(to)}.`)
              for (const f of pickedFolders) if (f.id !== to) void act({ action: 'folder-move', id: f.id, parentId: to })
              setPicked(new Set())
            }} aria-label="Move to">
              <option value="">Move to…</option>
              {pickedFolders.length > 0 && <option value="__top">Top level</option>}
              {folders.map((f) => <option key={f.id} value={f.id}>{pathName(f)}</option>)}
            </select>
            {pickedFiles.length > 0 && (
              <StatusPicker compact name={`${pickedFiles.length} picked`} value={null} statuses={statuses} onPick={(l) => labelFiles(pickedFiles.map((f) => f.id), l)} onAdd={addStatus} onRemove={removeStatus} />
            )}
            {!allPicked && <button type="button" className="fx-btn" onClick={() => setPicked(new Set(pickable))}>Pick all {pickable.length}</button>}
            <button type="button" className="fx-btn" onClick={() => setPicked(new Set())}>Clear</button>
            <button type="button" className="fx-btn" onClick={() => void setHidden(!allHidden)}>{allHidden ? 'Show to the client' : 'Hide from the client'}</button>
            <button type="button" className="fx-btn is-danger" onClick={() => void remove(pickedFiles, pickedFolders)}>Delete</button>
          </div>
        )}

        {ask && (
          <VersionAsk
            entries={ask.entries}
            folderName={homeName(ask.entries[0]?.target ?? null) === 'All files' ? 'Videos' : homeName(ask.entries[0]?.target ?? null)}
            onCancel={() => setAsk(null)}
            onGo={(choices) => {
              const jobs: Job[] = ask.entries.map((e, i) => {
                const c = choices.get(e.file)
                return { key: `${Date.now()}-v${i}`, file: e.file, target: e.target, title: c && 'versionOf' in c ? c.versionOf : c?.fresh }
              })
              setAsk(null)
              void runJobs([...jobs, ...ask.rest])
            }}
          />
        )}

        {ups.length > 0 && (
          <div className="fx-progress" role="status">
            <span>{upActive.length ? `Uploading ${upActive.length} of ${ups.length} · ${Math.round((upSent / Math.max(1, upTotal)) * 100)}% · keep this tab open while big files copy` : `${ups.filter((u) => u.state === 'done').length} uploaded${ups.some((u) => u.state === 'error') ? ` · ${ups.filter((u) => u.state === 'error').length} failed` : ''}`}</span>
            <span className="fx-meter"><span style={{ width: `${(upSent / Math.max(1, upTotal)) * 100}%` }} /></span>
            {ups.filter((u) => u.state === 'error').slice(0, 3).map((u) => <span key={u.key} className="fx-err">{u.name}: {u.note}</span>)}
            <button type="button" className="fx-link" onClick={() => {
              if (upActive.length) {
                stop.current = true
                for (const x of xhrs.current) x.abort()
                xhrs.current.clear()
              }
              setUps([])
            }}>{upActive.length ? 'Cancel' : 'Clear'}</button>
          </div>
        )}

        <div className={`fx-body${hasPanel ? ' has-panel' : ''}`}>
          <div className="fx-gridpane" onClick={(e) => e.target === e.currentTarget && setSel(null)}>
            {shownFolders.length === 0 && shownFiles.length === 0 ? (
              <div className="fx-empty">
                <FolderIcon big />
                <p>{at ? 'Nothing in this folder yet.' : 'No files yet.'}{canEdit ? ' Drop files here or use Add files.' : ''}</p>
              </div>
            ) : view.layout === 'list' ? (
              <ul className="fx-list">
                {shownFolders.map((f) => {
                  const s = statsOf(f.id)
                  return (
                    <li key={f.id} className={over === f.id ? 'is-over' : ''} {...dropOn(f.id)}>
                      {showPick && f.custom ? <input type="checkbox" checked={picked.has(f.id)} onChange={() => togglePick(f.id)} aria-label={`Pick ${plain(f.name)}`} /> : showPick ? <span className="fx-list-gap" /> : null}
                      <button type="button" className="fx-list-row" onClick={() => setAt(f.id)}>
                        <span className="fx-list-thumb fx-list-folder"><FolderIcon big /></span>
                        <span className="fx-list-text"><span className="fx-title">{plain(f.name)}</span><span className="fx-sub">{s.items ? `${s.items} ${s.items === 1 ? 'item' : 'items'}` : 'Empty'}</span></span>
                        {f.label && <span className={`fx-chip ${statusClass(statuses, f.label)}`}>{f.label}</span>}
                        {admin && f.hiddenAt && <span className="fx-tag fx-tag-hot">{HIDDEN_WORD}</span>}
                      </button>
                    </li>
                  )
                })}
                {shownFiles.map((f) => {
                  const v = latest(f)
                  const chip = chipFor(f, statuses, admin)
                  return (
                    <li key={f.id} className={sel === f.id ? 'is-on' : ''} {...dragOf('file', f.id)}>
                      {showPick && <input type="checkbox" checked={picked.has(f.id)} onChange={() => togglePick(f.id)} aria-label={`Pick ${f.name}`} />}
                      <button type="button" className="fx-list-row" onClick={() => (setSel(f.id), setSelV(null))} onDoubleClick={() => open1(f)}>
                        <span className="fx-list-thumb">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {v.poster ? <img src={v.poster} alt="" loading="lazy" /> : <FileIcon kind={f.kind} ext={f.ext} size={30} />}
                        </span>
                        <span className="fx-list-text">
                          <span className="fx-title">{f.name}</span>
                          <span className="fx-sub">{[f.review || f.versions.length > 1 ? v.word : '', f.versions.length > 1 ? `${f.versions.length} versions` : '', fmtDay(v.date), fmtBytes(v.size)].filter(Boolean).join(' · ')}</span>
                        </span>
                        {admin && f.hiddenAt ? <span className="fx-tag fx-tag-hot">{HIDDEN_WORD}</span> : admin && v.draft ? <span className="fx-tag fx-tag-dark">Not sent</span> : null}
                        {chip && !chip.quiet && <span className={`fx-chip ${chip.cls}`}>{chip.word}</span>}
                      </button>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <>
                {shownFolders.length > 0 && (
                  <ul className={grid} aria-label="Folders">
                    {shownFolders.map((f) => (
                      <li key={f.id}>
                        <FolderCard
                          folder={f}
                          stats={statsOf(f.id)}
                          admin={canEdit}
                          over={over === f.id}
                          picked={picked.has(f.id)}
                          showPick={showPick && Boolean(f.custom)}
                          statuses={statuses}
                          drop={dropOn(f.id)}
                          drag={f.custom ? dragOf('folder', f.id) : undefined}
                          onOpen={() => (setAt(f.id), setSel(null), setPicked(new Set()))}
                          onPick={() => togglePick(f.id)}
                          onRename={() => {
                            const name = window.prompt('Rename the folder', f.name)?.trim()
                            if (name && name !== f.name) void act({ action: 'folder-rename', id: f.id, name })
                          }}
                          onLabel={(label) => void act({ action: 'folder-label', id: f.id, label })}
                          onHide={() => void act({ action: 'folder-hide', id: f.id, hidden: !f.hiddenAt }, f.hiddenAt ? 'Back on the client’s page.' : 'Hidden from the client, with everything inside.')}
                          onDelete={() => void remove([], [f])}
                          onCopy={() => {
                            const url = `${window.location.origin}/portal/${slug}?at=${encodeURIComponent(f.id)}#work`
                            void navigator.clipboard?.writeText(url).then(() => say('Link copied. It opens this folder once the client is signed in.'), () => say(url))
                          }}
                          onAddStatus={addStatus}
                          onRemoveStatus={removeStatus}
                        />
                      </li>
                    ))}
                  </ul>
                )}
                {shownFiles.length > 0 && (
                  <ul className={grid} aria-label="Files">
                    {shownFiles.map((f) => (
                      <li key={f.id}>
                        <MediaCard
                          file={f}
                          ratio={ratio}
                          admin={canEdit}
                          statuses={statuses}
                          on={sel === f.id}
                          picked={picked.has(f.id)}
                          showPick={showPick}
                          isNew={fresh.has(f.id)}
                          onSelect={() => (setSel(f.id), setSelV(null))}
                          onOpen={() => open1(f)}
                          onPick={() => togglePick(f.id)}
                          onLabel={(l) => labelFiles([f.id], l)}
                          onAddStatus={addStatus}
                          onRemoveStatus={removeStatus}
                          drag={dragOf('file', f.id)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>

          {selected && (
            <SidePanel
              file={selected}
              at={selV}
              onAt={setSelV}
              admin={canEdit}
              statuses={statuses}
              where={homeName(selected.folderId)}
              onClose={() => setSel(null)}
              onOpen={(v) => open1(selected, v)}
              onHide={() => void act({ action: 'hide', ids: [selected.id], hidden: !selected.hiddenAt }, selected.hiddenAt ? 'Back on the client’s page.' : 'Hidden from the client. Nothing was deleted.')}
              onDelete={() => void remove([selected], [])}
              onSend={(keys) => setSending(keys)}
              onLabel={(l) => labelFiles([selected.id], l)}
              onAddStatus={addStatus}
              onRemoveStatus={removeStatus}
            />
          )}
        </div>
      </div>

      {sending && (
        <SendBox
          count={sending.length}
          onCancel={() => setSending(null)}
          onSend={async (note) => {
            const r = await json('POST', '/api/files', { projectId, action: 'send', keys: sending, note })
            setSending(null)
            setPicked(new Set())
            say(!r.ok ? 'Couldn’t send. Try again.' : r.sample ? 'Sample mode: nothing was sent.' : `Sent ${r.sent}. The client’s email goes out after the usual hold.`)
            await load()
          }}
        />
      )}

      {dropAll && canEdit && (
        <div className="fx-drop" aria-hidden="true">
          <p>Drop to add to <strong>{homeName(at)}</strong></p>
          <p className="fx-muted">{at ? 'Cuts go up as drafts. Everything else goes to the project’s Drive folder.' : 'Cuts go to Videos as drafts. Everything else goes to Reference Assets.'}</p>
        </div>
      )}
      <div className="fx-toast" role="status" aria-live="polite">{toast && <span>{toast}</span>}</div>
    </div>
  )
}

function Tree({ folders, parent, depth, at, over, open, admin, crumbs, statsOf, onOpen, onToggle, dropOn }: {
  folders: FsFolder[]
  parent: string | null
  depth: number
  at: string | null
  over: string | null
  open: Record<string, boolean>
  admin: boolean
  crumbs: FsFolder[]
  statsOf: (id: string) => FolderStats
  onOpen: (id: string) => void
  onToggle: (id: string) => void
  dropOn: (id: string | null) => React.HTMLAttributes<HTMLElement>
}) {
  const list = childFolders(folders, parent)
  if (!list.length) return null
  return (
    <ul className="fx-tlist" role={depth ? 'group' : undefined}>
      {list.map((f) => {
        const kids = folders.some((x) => x.parentId === f.id)
        // Every folder on the way to the open one opens by itself.
        const expanded = open[f.id] ?? crumbs.some((c) => c.id === f.id)
        return (
          <li key={f.id}>
            <div className={`fx-trow${at === f.id ? ' is-on' : ''}${over === f.id ? ' is-over' : ''}`} style={{ paddingLeft: 26 + depth * 18 }} {...dropOn(f.id)}>
              {kids ? <button type="button" className="fx-tchev" aria-expanded={expanded} aria-label={`${expanded ? 'Close' : 'Open'} ${plain(f.name)}`} onClick={() => onToggle(f.id)}><Chevron open={expanded} /></button> : <span className="fx-tchev" />}
              <button type="button" onClick={() => onOpen(f.id)} aria-current={at === f.id ? 'page' : undefined}>
                <FolderIcon />
                <span className="fx-tname">{plain(f.name)}</span>
                {admin && f.hiddenAt && <span className="fx-thidden">Hidden</span>}
                <span className="fx-tcount">{statsOf(f.id).items}</span>
              </button>
            </div>
            {kids && expanded && <Tree folders={folders} parent={f.id} depth={depth + 1} at={at} over={over} open={open} admin={admin} crumbs={crumbs} statsOf={statsOf} onOpen={onOpen} onToggle={onToggle} dropOn={dropOn} />}
          </li>
        )
      })}
    </ul>
  )
}

function SidePanel({ file, at, onAt, admin, statuses, where, onClose, onOpen, onHide, onDelete, onSend, onLabel, onAddStatus, onRemoveStatus }: {
  file: FsFile
  at: number | null
  onAt: (i: number | null) => void
  admin: boolean
  statuses: FsStatus[]
  where: string
  onClose: () => void
  onOpen: (v: FsVersion) => void
  onHide: () => void
  onDelete: () => void
  onSend: (keys: string[]) => void
  onLabel: (l: string | null) => void
  onAddStatus: (n: string, c: StatusColor) => void
  onRemoveStatus: (n: string) => void
}) {
  const i = at ?? file.versions.length - 1
  const v = file.versions[i] ?? latest(file)
  const chip = chipFor(file, statuses, admin)
  const ref = useRef<HTMLElement>(null)
  useEffect(() => ref.current?.focus(), [file.id])
  return (
    <aside ref={ref} tabIndex={-1} className="fx-panel" aria-label={`${file.name} details`} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="fx-panel-top">
        <button type="button" className="fx-btn fx-back" onClick={onClose}>← Files</button>
        <button type="button" className="fx-icon-btn fx-close" onClick={onClose} aria-label="Close">×</button>
      </div>
      <button type="button" className="fx-panel-pic" onClick={() => onOpen(v)} aria-label={`Open ${file.name}, ${v.word}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {v.poster ? <img src={v.poster} alt="" /> : file.kind === 'video' ? <Play /> : <span className="fx-doc"><FileIcon kind={file.kind} ext={file.ext} size={72} /></span>}
      </button>
      <div className="fx-chips">
        {chip && !chip.quiet && <span className={`fx-chip ${chip.cls}`}>{chip.word}</span>}
        {admin && v.draft && <span className="fx-tag fx-tag-dark">Not sent</span>}
        {admin && v.older && <span className="fx-tag fx-tag-dark">Older: client can’t open it</span>}
        {admin && file.hiddenAt && <span className="fx-tag fx-tag-hot">{HIDDEN_WORD}</span>}
      </div>
      <h3 className="fx-panel-title">{file.name}</h3>
      <p className="fx-sub">{[v.word, fmtDay(v.date), fmtBytes(v.size), v.duration ? fmtDur(v.duration) : '', where].filter(Boolean).join(' · ')}</p>
      {v.changeNote && <p className="fx-change"><strong>What changed: </strong>{v.changeNote}</p>}
      {file.uploadedBy && <p className="fx-sub">From {file.uploadedBy}</p>}
      <div className="fx-row">
        {v.open && <button type="button" className="fx-btn fx-btn-main" onClick={() => onOpen(v)}>{v.open.kind === 'room' || (admin && file.kind === 'video') ? 'Watch and comment' : 'Open'}{v.open.kind === 'link' && v.open.external ? ' ↗' : ''}</button>}
        {v.download && <a className="fx-btn" href={v.download} {...(admin ? { target: '_blank', rel: 'noopener noreferrer' } : { download: '' })}>Download</a>}
      </div>
      {file.versions.length > 1 && (
        <div className="fx-versions">
          <p className="fx-mlabel">Versions</p>
          <ol>
            {[...file.versions].reverse().map((x) => {
              const idx = file.versions.indexOf(x)
              return (
                <li key={x.key}>
                  <button type="button" aria-pressed={idx === i} onClick={() => onAt(idx)}>
                    <span>{x.word}</span>
                    <span className="fx-muted">{fmtDay(x.date)}</span>
                    {admin && x.draft && <span className="fx-tag fx-tag-dark">Not sent</span>}
                    {x.openNotes > 0 && <span className="fx-open-notes">{x.openNotes} open</span>}
                  </button>
                </li>
              )
            })}
          </ol>
        </div>
      )}
      {admin && (
        <div className="fx-only">
          <p className="fx-mlabel">Only you see this</p>
          <StatusPicker name={file.name} value={file.label ?? null} fallback={chip && !file.label ? chip : null} statuses={statuses} onPick={onLabel} onAdd={onAddStatus} onRemove={onRemoveStatus} />
          {file.versions.some((x) => x.draft) && <button type="button" className="fx-btn fx-btn-main fx-btn-block" onClick={() => onSend(file.versions.filter((x) => x.draft).map((x) => x.key))}>Send to the client</button>}
          <div className="fx-row">
            <button type="button" className="fx-btn" onClick={onHide}>{file.hiddenAt ? 'Show to the client' : 'Hide from the client'}</button>
            <button type="button" className="fx-btn is-danger" onClick={onDelete}>Delete</button>
          </div>
        </div>
      )}
    </aside>
  )
}

function SendBox({ count, onSend, onCancel }: { count: number; onSend: (note: string) => Promise<void>; onCancel: () => void }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])
  return (
    <dialog ref={ref} className="fx-dialog" onClose={onCancel}>
      <h3 className="fx-panel-title">Send {count === 1 ? 'this draft' : `${count} drafts`} to the client</h3>
      <p className="fx-muted">It shows in their portal now. Their usual “new version” email follows after the hold, unless that version’s email is switched off.</p>
      <label className="fx-mlabel" htmlFor="fx-note">What changed (optional, two lines)</label>
      <textarea id="fx-note" className="fx-input" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="fx-row">
        <button type="button" className="fx-btn fx-btn-main" disabled={busy} onClick={async () => (setBusy(true), await onSend(note.trim()))}>{busy ? 'Sending…' : 'Send'}</button>
        <button type="button" className="fx-btn" onClick={onCancel}>Cancel</button>
      </div>
    </dialog>
  )
}
