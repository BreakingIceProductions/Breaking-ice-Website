'use client'

import { Mark } from '@/components/brand'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useState } from 'react'
import { FilesBrowser } from '@/portal/files-browser'
import { byStart, projectLabel } from '@/portal/library'
import type { Deliverable } from '@/portal/types'
import type { LibClient, LibProject } from './library'

/**
 * Clients and their projects as folder cards, Frame.io style: Clients, then a client's projects, then the
 * project's own Files grid (the same one as the project's Files tab). The address keeps ?at=client/project/folder,
 * so old links into the Finder columns still land on the right project and folder.
 */
/** What a portal is waiting on: things for Josh, things out with the client, and whether they've opened it. Keyed by project id, or `client:<id>` for a client's total. */
export type PortalStatus = { us: number; them: number; notOpened: boolean }

export function ClientsFiles({ clients, projects, readOnly = false, status = {} }: { clients: LibClient[]; projects: LibProject[]; readOnly?: boolean; status?: Record<string, PortalStatus> }) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [path, setPathState] = useState<string[]>(() => (params.get('at') ?? '').split('/').filter(Boolean).map((x) => { try { return decodeURIComponent(x) } catch { return x } }))
  const go = useCallback(
    (next: string[]) => {
      setPathState(next)
      const q = new URLSearchParams()
      if (next.length) q.set('at', next.map(encodeURIComponent).join('/'))
      router.replace(`${pathname}${q.size ? `?${q}` : ''}`, { scroll: false })
    },
    [pathname, router],
  )

  const client = clients.find((c) => c._id === path[0])
  const mine = client ? projects.filter((p) => p.clientId === client._id).sort(byStart) : []
  const project = client && path[1] ? mine.find((p) => p.slug === path[1] || p._id === path[1]) : undefined

  if (client && project) {
    return (
      <div className="stack gap-4">
        <div className="fxc-bar">
          <nav className="fxc-crumbs" aria-label="Where you are">
            <button type="button" onClick={() => go([])}>Clients</button>
            <span aria-hidden="true">/</span>
            <button type="button" onClick={() => go([client._id])}>{client.organizationName}</button>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{projectLabel(project)}</span>
          </nav>
          <div className="btn-row">
            <Link className="btn btn-secondary btn-sm" href={`/admin/clients/${client._id}`}>Client overview</Link>
            <Link className="btn btn-secondary btn-sm" href={`/admin/projects/${project._id}`}>Open project</Link>
          </div>
        </div>
        <FilesBrowser key={project._id} admin projectId={project._id} slug={project.slug} startAt={path[2] ?? null} readOnly={readOnly} />
      </div>
    )
  }

  const cards = client
    ? mine.map((p) => ({ id: p.slug ?? p._id, name: projectLabel(p), meta: p.stageTitle, meta2: counts(p.deliverables), portal: status[p._id], posters: posters(p.deliverables) }))
    : clients.map((c) => {
        const ps = projects.filter((p) => p.clientId === c._id).sort(byStart)
        return { id: c._id, name: c.organizationName, meta: `${ps.length} ${ps.length === 1 ? 'project' : 'projects'}`, meta2: '', portal: status[`client:${c._id}`], posters: posters(ps.flatMap((p) => p.deliverables)) }
      })

  return (
    <div className="fx">
      <div className="fx-main">
        <div className="fx-head">
          <nav className="fx-crumbs" aria-label="Where you are">
            <button type="button" onClick={() => go([])} aria-current={client ? undefined : 'page'}>Clients</button>
            {client && <span><span aria-hidden="true"> / </span><button type="button" aria-current="page">{client.organizationName}</button></span>}
          </nav>
          {client && (
            <div className="fx-row">
              <Link className="fx-btn" href={`/admin/clients/${client._id}`}>Client overview</Link>
              <Link className="fx-btn fx-btn-main" href="/admin/projects/new">New project</Link>
            </div>
          )}
        </div>
        <div className="fx-count">
          <span>{cards.length} {client ? (cards.length === 1 ? 'project' : 'projects') : cards.length === 1 ? 'client' : 'clients'}</span>
          {client && !client.contacts?.length && <span className="fx-muted">No contacts yet, so nobody can sign in for this client.</span>}
        </div>
        {cards.length ? (
          <ul className="fx-grid fx-size-m fxc-grid">
            {cards.map((c) => (
              <li key={c.id}>
                <div className="fx-fcard">
                  <svg aria-hidden="true" viewBox="0 0 300 40" preserveAspectRatio="none" className="fx-fback">
                    <path d="M0 40V12Q0 0 12 0H112C142 0 142 14 172 14H288Q300 14 300 26V40Z" />
                  </svg>
                  <button type="button" className="fx-ffront" onClick={() => go(client ? [client._id, c.id] : [c.id])} aria-label={`Open ${c.name}`}>
                    <span className="fx-collage"><Collage srcs={c.posters} initials={client ? undefined : c.name} /></span>
                    <span className="fx-ffoot">
                      <span className="fx-fname">{c.name}</span>
                      <span className="fx-fmeta">{c.meta}</span>
                      {c.meta2 && <span className="fx-fmeta2">{c.meta2}</span>}
                      <PortalChips s={c.portal} />
                    </span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="fx-empty-box"><p className="fx-muted">{client ? 'No projects yet.' : 'No clients yet.'}</p></div>
        )}
      </div>
    </div>
  )
}

/** The portal's state in a few words: what's on Josh, what's out with the client, or that they haven't opened it. */
function PortalChips({ s }: { s?: PortalStatus }) {
  if (!s) return null
  const parts = [
    s.us ? <strong key="us" className="fxc-onus">{s.us} on us</strong> : null,
    s.them ? <span key="them">{s.them} on them</span> : null,
    s.notOpened ? <span key="no">Not opened yet</span> : null,
  ].filter(Boolean)
  if (!parts.length) return null
  return (
    <span className="fx-fmeta2 fxc-portal">
      <span className="sr-only">Portal: </span>
      {parts.flatMap((x, i) => (i ? [<span key={`sep${i}`} aria-hidden="true"> · </span>, x] : [x]))}
    </span>
  )
}

/** Up to three of the newest pictures: Josh's chosen thumbnails or the Vimeo ones. */
function posters(ds: Deliverable[]) {
  return [...ds]
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
    .map((d) => d.thumbUrl ?? d.vimeoThumb)
    .filter((s): s is string => Boolean(s))
    .filter((s, i, all) => all.indexOf(s) === i)
    .slice(0, 3)
}

function counts(ds: Deliverable[]) {
  if (!ds.length) return ''
  const titles = new Set(ds.map((d) => d.title)).size
  const open = ds.filter((d) => d.status === 'awaiting-feedback').length
  return [`${titles} ${titles === 1 ? 'deliverable' : 'deliverables'}`, open ? `${open} with the client` : ''].filter(Boolean).join(' · ')
}

function Collage({ srcs, initials }: { srcs: string[]; initials?: string }) {
  const [a, b, c] = srcs
  // eslint-disable-next-line @next/next/no-img-element -- signed storage or Vimeo addresses
  const img = (s: string) => <img src={s} alt="" loading="lazy" />
  if (!a) {
    return (
      <span className={`fx-col-empty${initials ? ' fxc-shards' : ''}`}>
        {initials ? (
          <span className="fxc-crest" aria-hidden="true">
            <Mark size={64} left="var(--fx-copper-fill)" right="var(--fxc-mark-right)" />
            <span className="fxc-crest-name">{initials}</span>
          </span>
        ) : (
          <svg width="56" height="56" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="fx-folder-ico"><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
        )}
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
