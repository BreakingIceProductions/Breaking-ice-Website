'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useState } from 'react'
import { byStart, categoryOf, clientCanOpen, projectLabel } from './library'
import { PortalFiles } from './portal-files'
import type { ClientProject } from './types'
import './files.css'

/**
 * The portal home's Your work (Josh, Dec 17): each project as a folder card, Frame.io style, opening onto that
 * project's Files grid. ?at= starts with the project's slug, so old links into the Finder columns still land.
 * A client with one project goes straight to its files.
 */
export function ClientFiles({ projects, demo, uploaderName, viewOnly = false }: { projects: ClientProject[]; demo: boolean; uploaderName: string; viewOnly?: boolean }) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [path, setPathState] = useState<string[]>(() => (params.get('at') ?? '').split('/').filter(Boolean).map((x) => { try { return decodeURIComponent(x) } catch { return x } }))
  const go = useCallback(
    (next: string[]) => {
      setPathState(next)
      const q = new URLSearchParams()
      if (next.length) q.set('at', next.map(encodeURIComponent).join('/'))
      router.replace(`${pathname}${q.size ? `?${q}` : ''}#work`, { scroll: false })
    },
    [pathname, router],
  )
  const sorted = [...projects].sort(byStart)
  const single = sorted.length === 1
  const open = single ? sorted[0] : path[0] ? sorted.find((p) => p.slug === path[0]) : undefined

  if (open) {
    return (
      <div className="stack" style={{ gap: 'var(--space-4)' }}>
        {!single && (
          <nav className="fxc-crumbs" aria-label="Where you are">
            <button type="button" onClick={() => go([])}>Your projects</button>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{projectLabel(open)}</span>
          </nav>
        )}
        <PortalFiles key={open.slug} project={open} demo={demo} uploaderName={uploaderName} viewOnly={viewOnly} path={path[0] === open.slug ? path.slice(1) : single ? path : []} />
      </div>
    )
  }

  return (
    <div className="fx">
      <div className="fx-main">
        <div className="fx-head">
          <nav className="fx-crumbs" aria-label="Where you are"><button type="button" aria-current="page">Your projects</button></nav>
        </div>
        <div className="fx-count"><span>{sorted.length} {sorted.length === 1 ? 'project' : 'projects'}</span></div>
        {sorted.length ? (
          <ul className="fx-grid fx-size-m fxc-grid">
            {sorted.map((p) => {
              const all = p.deliverables ?? []
              const shown = all.filter((d) => d.status !== 'in-progress' && clientCanOpen(d, all))
              const pics = [...shown]
                .filter((d) => categoryOf(d) === 'video')
                .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
                .map((d) => d.thumbUrl ?? d.vimeoThumb)
                .filter((s): s is string => Boolean(s))
                .filter((s, i, xs) => xs.indexOf(s) === i)
                .slice(0, 3)
              const titles = new Set(shown.map((d) => d.title)).size
              const waiting = shown.filter((d) => d.status === 'awaiting-feedback').length
              return (
                <li key={p.slug}>
                  <div className="fx-fcard">
                    <svg aria-hidden="true" viewBox="0 0 300 40" preserveAspectRatio="none" className="fx-fback">
                      <path d="M0 40V12Q0 0 12 0H112C142 0 142 14 172 14H288Q300 14 300 26V40Z" />
                    </svg>
                    <button type="button" className="fx-ffront" onClick={() => go([p.slug])} aria-label={`Open ${p.title}`}>
                      <span className="fx-collage"><Collage srcs={pics} /></span>
                      <span className="fx-ffoot">
                        <span className="fx-fname">{p.title}</span>
                        <span className="fx-fmeta">{titles ? `${titles} ${titles === 1 ? 'item' : 'items'}` : 'Nothing here yet'}</span>
                        {waiting > 0 && <span className="fx-fmeta2">{waiting} waiting for your feedback</span>}
                      </span>
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <div className="fx-empty-box"><p className="fx-muted">No projects yet.</p></div>
        )}
      </div>
    </div>
  )
}

function Collage({ srcs }: { srcs: string[] }) {
  const [a, b, c] = srcs
  // eslint-disable-next-line @next/next/no-img-element -- signed storage or Vimeo addresses
  const img = (s: string) => <img src={s} alt="" loading="lazy" />
  if (!a) {
    return (
      <span className="fx-col-empty">
        <svg width="56" height="56" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="fx-folder-ico"><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
      </span>
    )
  }
  return (
    <span className={`fx-col fx-col-${c ? 3 : b ? 2 : 1}`}>
      {img(a)}
      {b && (c ? <span className="fx-col-right">{img(b)}{img(c)}</span> : img(b))}
    </span>
  )
}
