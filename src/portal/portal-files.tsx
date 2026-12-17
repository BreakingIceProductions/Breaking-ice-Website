'use client'

import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { fileKind } from './file-icon'
import { FilesBrowser } from './files-browser'
import { categoryOf, clientCanOpen, groupDeliverables, inReviewRoom, versionLabel } from './library'
import { DocLightbox, FeedbackButtons, FeedbackList } from './review-ui'
import { ReviewRoom } from './review-room'
import type { ClientProject } from './types'
import { Uploader } from './uploader'

/**
 * The client's Files (Josh, Dec 16): the Frame.io-style grid in place of the Finder columns.
 * A cut opens in the review room under the files; a document opens in the viewer, with
 * Approve and Ask for changes while it waits for them. Clients can still send us files.
 */
export function PortalFiles({ project, demo, uploaderName, viewOnly = false, path }: { project: ClientProject; demo: boolean; uploaderName: string; viewOnly?: boolean; path?: string[] }) {
  const params = useSearchParams()
  // Old addresses (?at=videos/…) and folder links (?at=cf_…) open that folder. The portal home passes its own path.
  const at = path ?? (params.get('at') ?? '').split('/').filter(Boolean).map(decodeURIComponent)
  const startAt = at[0] || null
  const all = project.deliverables ?? []
  // Email links name a version (?at=videos/<title>/<key>): it opens straight away, in the room or the viewer.
  const linked = at[2] ? all.find((d) => d._key === at[2] && clientCanOpen(d, all)) : undefined
  const [room, setRoom] = useState<string | null>(linked && inReviewRoom(linked) ? linked._key : null)
  const [doc, setDoc] = useState<string | null>(linked && categoryOf(linked) === 'document' && linked.fileUrl ? linked._key : null)
  const [sharing, setSharing] = useState(false)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    if (linked && inReviewRoom(linked)) document.getElementById('review-room')?.scrollIntoView({ block: 'start' })
    // Only for the address the page opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const r = room ? all.find((d) => d._key === room && clientCanOpen(d, all)) : undefined
  const roomVersions = r ? (groupDeliverables(all, { includeInProgress: true })[categoryOf(r)].find((g) => g.versions.some((v) => v._key === r._key))?.versions ?? [r]).filter((v) => clientCanOpen(v, all)) : []
  const d = doc ? all.find((x) => x._key === doc && clientCanOpen(x, all)) : undefined
  const base = d ? `/api/portal/review/${d._key}?project=${encodeURIComponent(project.slug)}` : ''

  return (
    <div className="stack" style={{ gap: 'var(--space-4)' }}>
      <FilesBrowser
        admin={false}
        slug={project.slug}
        startAt={startAt}
        reloadKey={reload}
        onOpenRoom={(key) => {
          setRoom(key)
          requestAnimationFrame(() => document.getElementById('review-room')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
        }}
        onOpenDoc={setDoc}
      />

      {!viewOnly && (
        <div className="stack" style={{ gap: 'var(--space-2)' }}>
          {sharing ? (
            <>
              <p className="muted small" style={{ margin: 0 }}>Logos, photos, scripts, music: anything useful for the project. It lands in Reference Assets.</p>
              <Uploader
                compact
                start={async (file) => {
                  const res = await fetch('/api/portal/upload', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: project.slug, name: file.name, size: file.size, type: file.type }) })
                  return res.json().catch(() => ({ error: 'failed' }))
                }}
                onDone={async (done) => {
                  if (!demo) await fetch('/api/portal/upload-complete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: project.slug, files: done.map((f) => ({ name: f.name, size: f.size })) }) }).catch(() => {})
                  setReload((n) => n + 1)
                }}
              />
            </>
          ) : (
            <p style={{ margin: 0 }}><button type="button" className="btn btn-secondary btn-sm" onClick={() => setSharing(true)}>Send us files</button></p>
          )}
        </div>
      )}

      {r && (
        <section id="review-room" className="p-room p-anchor" aria-labelledby="room-h">
          <h3 id="room-h" className="sr-only">Review room: {r.title}, {versionLabel(r)}</h3>
          <ReviewRoom
            key={r._key}
            via="portal"
            project={project.slug}
            deliverableKey={r._key}
            title={r.title}
            versionLabel={versionLabel(r)}
            fps={r.fps ?? 23.976}
            duration={r.durationSec}
            status={r.status}
            canDecide={!viewOnly}
            readOnly={viewOnly}
            note={r.notes}
            crumbs={[project.client?.organizationName ?? '', project.title]}
            versions={roomVersions.map((v) => ({ key: v._key, label: versionLabel(v) }))}
            onVersion={setRoom}
          />
        </section>
      )}

      {d && (
        <DocLightbox
          open
          onClose={() => setDoc(null)}
          src={`${base}&mode=view`}
          download={`${base}&mode=download`}
          kind={fileKind({ name: d.fileName })}
          title={d.title}
          meta={[versionLabel(d), d.date].filter(Boolean).join(' · ')}
        >
          {d.notes && <p className="deliv-note">{d.notes}</p>}
          <FeedbackList items={d.feedback} title="Notes on this version" you={uploaderName} />
          {d.status === 'awaiting-feedback' && !viewOnly && <FeedbackButtons project={project.slug} deliverable={d._key} title={`${d.title}, ${versionLabel(d)}`} />}
        </DocLightbox>
      )}
    </div>
  )
}
