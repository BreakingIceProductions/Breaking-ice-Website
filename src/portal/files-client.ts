'use client'

/**
 * Browser-only helpers for the Files tab: the hover-scrub strip, folders dropped from Finder,
 * and the uploads (cuts to R2 as drafts, everything else to the project's Drive folders).
 */

import { sendResumable } from './resumable'

/* ── Scrub strip ───────────────────────────────────────────────────────── */

// 24 small frames side by side in one JPEG. Cards slide this picture under the pointer instead
// of seeking the real video on every move, which is what makes a scrub lag.
export const STRIP_FRAMES = 24
const FRAME_W = 256

export async function makeStrip(src: string, opts: { crossOrigin?: boolean } = {}): Promise<Blob | null> {
  if (typeof document === 'undefined') return null
  const v = document.createElement('video')
  if (opts.crossOrigin) v.crossOrigin = 'anonymous'
  v.muted = true
  v.playsInline = true
  v.preload = 'auto'
  const wait = (ev: string, ms: number) =>
    new Promise<boolean>((ok) => {
      const t = setTimeout(() => ok(false), ms)
      v.addEventListener(ev, () => (clearTimeout(t), ok(true)), { once: true })
      v.addEventListener('error', () => (clearTimeout(t), ok(false)), { once: true })
    })
  try {
    const loaded = wait('loadeddata', 20000)
    v.src = src
    if (!(await loaded)) return null
    const dur = v.duration
    if (!Number.isFinite(dur) || dur <= 0 || !v.videoWidth) return null
    const h = Math.max(2, Math.round((v.videoHeight / v.videoWidth) * FRAME_W))
    const c = document.createElement('canvas')
    c.width = FRAME_W * STRIP_FRAMES
    c.height = h
    const g = c.getContext('2d')
    if (!g) return null
    for (let i = 0; i < STRIP_FRAMES; i++) {
      // The middle of each slice, so the frame under the pointer is the one for that part of the cut.
      const there = wait('seeked', 20000)
      v.currentTime = Math.min(dur - 0.05, ((i + 0.5) / STRIP_FRAMES) * dur)
      if (!(await there)) return null
      g.drawImage(v, i * FRAME_W, 0, FRAME_W, h)
    }
    return await new Promise<Blob | null>((ok) => c.toBlob((b) => ok(b), 'image/jpeg', 0.7))
  } catch {
    return null
  } finally {
    v.removeAttribute('src')
    v.load()
  }
}

/** Saves a strip Josh's browser built. Never a reason to stop anything if it fails. */
export async function saveStrip(q: string, blob: Blob) {
  try {
    const r = await fetch(`/api/files/strip?${q}`, { method: 'POST' })
    const j = await r.json().catch(() => ({}))
    if (r.ok && j.url) await fetch(j.url, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: blob })
  } catch {
    /* the video scrub keeps working without it */
  }
}

/* ── Folders from Finder ───────────────────────────────────────────────── */

export type Dropped = { file: File; dirs: string[] }
export type DropRead = { items: Dropped[]; skipped: number; hasFolder: boolean }

type Entry = {
  isFile: boolean
  isDirectory: boolean
  name: string
  file?: (ok: (f: File) => void, no: (e: unknown) => void) => void
  createReader?: () => { readEntries: (ok: (e: Entry[]) => void, no: (e: unknown) => void) => void }
}

// Mac junk, hidden files and empty files are never worth an upload.
const JUNK = /^(\.|Thumbs\.db$|desktop\.ini$)/i
export const isJunk = (name: string) => JUNK.test(name)
const MAX_DEPTH = 6

const fileOf = (e: Entry) => new Promise<File | null>((ok) => (e.file ? e.file(ok, () => ok(null)) : ok(null)))

async function children(dir: Entry): Promise<Entry[]> {
  const reader = dir.createReader!()
  const all: Entry[] = []
  // readEntries gives about 100 at a time; keep asking until it comes back empty.
  for (;;) {
    const batch = await new Promise<Entry[]>((ok) => reader.readEntries(ok, () => ok([])))
    if (!batch.length) return all
    all.push(...batch)
  }
}

/** Deeper than six levels, the rest joins into one name: "Day 2 - Cam A - Card 1". */
const capDepth = (dirs: string[]) => (dirs.length <= MAX_DEPTH ? dirs : [...dirs.slice(0, MAX_DEPTH - 1), dirs.slice(MAX_DEPTH - 1).join(' - ')])

async function walk(e: Entry, dirs: string[], out: Dropped[], count: { skipped: number }) {
  if (isJunk(e.name)) return void count.skipped++
  if (e.isFile) {
    const f = await fileOf(e)
    if (!f || f.size === 0) count.skipped++
    else out.push({ file: f, dirs: capDepth(dirs) })
    return
  }
  if (!e.isDirectory) return
  for (const c of await children(e)) await walk(c, [...dirs, e.name], out, count)
}

/** Call inside the drop event, before any await: browsers empty the drop once the event ends. */
export function readDrop(dt: DataTransfer): Promise<DropRead> {
  const entries: Entry[] = []
  const loose: File[] = []
  for (const it of [...dt.items]) {
    if (it.kind !== 'file') continue
    const e = (it as DataTransferItem & { webkitGetAsEntry?: () => Entry | null }).webkitGetAsEntry?.() ?? null
    if (e) entries.push(e)
    else {
      const f = it.getAsFile()
      if (f) loose.push(f)
    }
  }
  return (async () => {
    const items: Dropped[] = loose.filter((f) => f.size > 0 && !isJunk(f.name)).map((file) => ({ file, dirs: [] }))
    const count = { skipped: loose.length - items.length }
    for (const e of entries) await walk(e, [], items, count)
    return { items, skipped: count.skipped, hasFolder: entries.some((e) => e.isDirectory) }
  })()
}

/** The "Add a folder" picker: the browser lists every file with its path. */
export function readPicked(list: FileList | null): DropRead {
  const items: Dropped[] = []
  let skipped = 0
  for (const file of [...(list ?? [])]) {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name
    const parts = rel.split('/')
    if (file.size === 0 || parts.some(isJunk)) {
      skipped++
      continue
    }
    items.push({ file, dirs: capDepth(parts.slice(0, -1)) })
  }
  return { items, skipped, hasFolder: items.some((i) => i.dirs.length > 0) }
}

/* ── Uploads ───────────────────────────────────────────────────────────── */

export const isCutFile = (f: File) => /\.(mp4|mov|m4v)$/i.test(f.name) || f.type === 'video/mp4' || f.type === 'video/quicktime'

const post = (url: string, body: unknown) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ ok: r.ok, ...(await r.json().catch(() => ({}))) }))

type Meta = { duration: number; width: number; height: number }

function readMeta(file: File): Promise<Meta | null> {
  return new Promise((ok) => {
    const url = URL.createObjectURL(file)
    const v = document.createElement('video')
    v.preload = 'metadata'
    v.muted = true
    v.onloadedmetadata = () => {
      URL.revokeObjectURL(url)
      ok(Number.isFinite(v.duration) && v.videoWidth ? { duration: v.duration, width: v.videoWidth, height: v.videoHeight } : null)
    }
    v.onerror = () => (URL.revokeObjectURL(url), ok(null))
    v.src = url
  })
}

function grabThumb(file: File, duration: number): Promise<Blob | null> {
  return new Promise((ok) => {
    const url = URL.createObjectURL(file)
    const v = document.createElement('video')
    v.preload = 'auto'
    v.muted = true
    v.playsInline = true
    let done = false
    const end = (b: Blob | null) => {
      if (done) return
      done = true
      URL.revokeObjectURL(url)
      ok(b)
    }
    setTimeout(() => end(null), 15_000)
    v.onloadedmetadata = () => (v.currentTime = Math.min(Math.max(0.5, Math.min(duration * 0.1, 3)), Math.max(0, duration - 0.1)))
    v.onseeked = () => {
      try {
        const c = document.createElement('canvas')
        c.width = 1280
        c.height = Math.round((1280 * v.videoHeight) / Math.max(1, v.videoWidth)) || 720
        c.getContext('2d')?.drawImage(v, 0, 0, c.width, c.height)
        c.toBlob((b) => end(b), 'image/jpeg', 0.82)
      } catch {
        end(null)
      }
    }
    v.onerror = () => end(null)
    v.src = url
  })
}

function putPart(url: string, blob: Blob, onBytes: (n: number) => void, track: (x: XMLHttpRequest) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    track(xhr)
    xhr.open('PUT', url)
    xhr.upload.onprogress = (e) => onBytes(e.loaded)
    xhr.onload = () => {
      const etag = xhr.getResponseHeader('ETag')
      if (xhr.status >= 200 && xhr.status < 300 && etag) resolve(etag)
      else reject(new Error(`status-${xhr.status}`))
    }
    xhr.onerror = () => reject(new Error('network'))
    xhr.onabort = () => reject(new Error('aborted'))
    xhr.send(blob)
  })
}

export type UpResult = { ok: true; id: string; sample?: boolean } | { ok: false; error: string }
export type UpCtl = { onBytes: (sent: number) => void; cancelled: () => boolean; track: (x: XMLHttpRequest) => void }

/**
 * A cut for review: straight to R2 in parts, saved as a draft (the client can't see it until Send).
 * The title decides the stack: an existing title adds a version, a new one starts a new video.
 * Its scrub strip is built from the file on disk while it uploads.
 */
export async function uploadCut(projectId: string, file: File, title: string, ctl: UpCtl): Promise<UpResult> {
  const meta = await readMeta(file)
  if (!meta) return { ok: false, error: 'This file won’t play in a browser (often ProRes). Export an H.264 MP4 or MOV for review.' }
  const s = await post('/api/admin/r2/start', { projectId, title, name: file.name, size: file.size, type: file.type })
  if (!s.ok) return { ok: false, error: s.error === 'not-configured' ? 'Review storage isn’t set up yet.' : s.error === 'too-big' ? 'Over 100 GB.' : 'Couldn’t start the upload.' }
  const id = `d:video:${title.trim().toLowerCase()}`
  if (s.sample) {
    for (let i = 1; i <= 20 && !ctl.cancelled(); i++) (await new Promise((r) => setTimeout(r, 60)), ctl.onBytes((file.size * i) / 20))
    return { ok: true, id, sample: true }
  }
  const strip = makeStrip(URL.createObjectURL(file))
  const thumb = (async () => {
    const blob = await grabThumb(file, meta.duration)
    if (!blob) return undefined
    const r = await post('/api/admin/r2/thumb', { projectId, objectKey: s.objectKey, uploadId: s.uploadId })
    if (!r.ok || !r.url) return undefined
    return (await fetch(r.url, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: blob })).ok ? (r.key as string) : undefined
  })().catch(() => undefined)

  const total = Math.ceil(file.size / s.partSize)
  const todo = Array.from({ length: total }, (_, i) => i + 1)
  const parts: Record<number, string> = {}
  const progress: Record<number, number> = {}
  const report = () => ctl.onBytes(Object.values(progress).reduce((a, b) => a + b, 0))
  let failed = ''
  const worker = async () => {
    while (todo.length && !failed && !ctl.cancelled()) {
      const n = todo.shift()!
      const blob = file.slice((n - 1) * s.partSize, Math.min(file.size, n * s.partSize))
      for (let attempt = 0; ; attempt++) {
        try {
          const u = await post('/api/admin/r2/parts', { projectId, objectKey: s.objectKey, uploadId: s.uploadId, parts: [n] })
          if (!u.ok || !u.urls?.[n]) throw new Error('presign')
          parts[n] = await putPart(u.urls[n], blob, (b) => ((progress[n] = b), report()), ctl.track)
          progress[n] = blob.size
          report()
          break
        } catch {
          if (ctl.cancelled()) return
          progress[n] = 0
          if (attempt >= 4) return void (failed = 'A piece kept failing. Check the connection and try again.')
          await new Promise((r) => setTimeout(r, Math.min(20_000, 1000 * 2 ** attempt)))
        }
      }
    }
  }
  await Promise.all([worker(), worker(), worker()])
  if (ctl.cancelled() || failed) {
    await post('/api/admin/r2/abort', { projectId, objectKey: s.objectKey, uploadId: s.uploadId }).catch(() => {})
    return { ok: false, error: failed || 'Cancelled.' }
  }
  const done = await post('/api/admin/r2/complete', {
    projectId, objectKey: s.objectKey, uploadId: s.uploadId, deliverableKey: s.deliverableKey,
    parts: Object.entries(parts).map(([n, etag]) => ({ n: Number(n), etag })),
    title, send: false, thumbKey: await thumb, fps: 23.976, playable: true,
    durationSec: meta.duration, width: meta.width, height: meta.height,
  })
  if (!done.ok) return { ok: false, error: 'Uploaded, but couldn’t add the version.' }
  const b = await strip
  if (b) await saveStrip(`via=admin&project=${encodeURIComponent(projectId)}&key=${s.deliverableKey}`, b)
  return { ok: true, id }
}

/** Anything else: into the project's Drive folder (Reference Assets, Final Files, or Documents as a draft for review). */
export async function uploadToDrive(projectId: string, file: File, folder: 'Reference Assets' | 'Final Files' | 'Documents', ctl: UpCtl): Promise<UpResult> {
  const s = await post('/api/admin/upload', { projectId, folder, name: file.name, size: file.size, type: file.type })
  if (s.demo) {
    for (let i = 1; i <= 10 && !ctl.cancelled(); i++) (await new Promise((r) => setTimeout(r, 50)), ctl.onBytes((file.size * i) / 10))
    return { ok: true, id: 'g:sample', sample: true }
  }
  if (!s.ok || !s.sessionUrl) return { ok: false, error: s.error === 'too-big' ? 'Too big for Drive uploads here.' : s.error === 'not-configured' ? 'Drive isn’t connected yet.' : 'Couldn’t start the upload.' }
  const r = await sendResumable({ file, session: s.sessionUrl, from: 0, cancelled: ctl.cancelled, onProgress: (n) => ctl.onBytes(n), onPause: () => {}, onXhr: ctl.track })
  if (!r.ok || !r.id) return { ok: false, error: r.ok ? 'Uploaded, but Drive didn’t say where.' : r.reason === 'cancelled' ? 'Cancelled.' : 'The upload stopped. Try again.' }
  await post('/api/admin/upload-complete', { projectId, folder, files: [{ id: r.id, name: file.name }], send: false })
  const title = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()
  return { ok: true, id: folder === 'Documents' ? `d:document:${title.toLowerCase()}` : `g:${r.id}` }
}
