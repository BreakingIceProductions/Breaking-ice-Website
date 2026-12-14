import '../../../../../css/admin-pages.css'
import '../../../../../css/admin-simple-a.css'
import '../../../../../css/admin-simple-b.css'
import '../../../../../css/admin-simple-d.css'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { crewCan, getAdminSession, requireAdmin } from '@/admin/auth'
import { CrewUpload } from '@/admin/ui/crew-upload'
import { Breadcrumb } from '@/admin/ui/breadcrumb'
import { getProject } from '@/admin/data'
import { ShareControl } from '@/admin/ui/share-control'
import { categoryOf, groupDeliverables, needsVimeoPreview, versionLabel, versionPath } from '@/portal/library'
import { ReviewRoom } from '@/portal/review-room'

type Props = { params: Promise<{ projectId: string; deliverableKey: string }> }

export async function generateMetadata({ params }: Props) {
  const { projectId, deliverableKey } = await params
  // Only someone who may open this room learns the version's name from the tab title.
  const s = await getAdminSession({ crew: true })
  if (!s || !crewCan(s, decodeURIComponent(projectId))) return { title: 'Review room' }
  const p = await getProject(decodeURIComponent(projectId))
  const d = p?.deliverables.find((x) => x._key === decodeURIComponent(deliverableKey))
  return { title: d ? `${d.title} · ${versionLabel(d)}` : 'Review room' }
}

/**
 * The owner's side of the review room: every comment, replies, mark done, and the guest link.
 * A contractor on the project sees the cut and the client's notes and can upload the next version;
 * they can mark notes resolved, but no share link, no emails, no replies, nothing about the client's account.
 */
export default async function AdminReview({ params }: Props) {
  const admin = await requireAdmin({ crew: true })
  const { projectId, deliverableKey } = await params
  if (!crewCan(admin, decodeURIComponent(projectId))) redirect('/admin/crew')
  const p = await getProject(decodeURIComponent(projectId))
  const d = p?.deliverables.find((x) => x._key === decodeURIComponent(deliverableKey))
  if (!p || !d) notFound()
  const finder = `/admin/clients?at=${[p.client._id, p.slug ?? p._id, ...versionPath(d)].map(encodeURIComponent).join('/')}`
  const projectHref = `/admin/projects/${encodeURIComponent(p._id)}?tab=portal`
  // Every version of this deliverable, oldest first, for the room's version stepper.
  const siblings = groupDeliverables(p.deliverables, { includeInProgress: true })[categoryOf(d)].find((g) => g.versions.some((v) => v._key === d._key))?.versions ?? [d]
  const versions = siblings.map((v) => ({ key: v._key, label: versionLabel(v), href: `/admin/review/${encodeURIComponent(p._id)}/${encodeURIComponent(v._key)}` }))

  if (admin.contractor) {
    return (
      <div className="a-page">
        <Breadcrumb trail={[{ label: 'My projects', href: '/admin/crew' }]} />
        <header className="a-head">
          <div className="stack ap-gap-2 ap-minw0">
            <h1 className="a-h1">{d.title} <span className="muted">· {versionLabel(d)}</span></h1>
            <p className="muted m0">Review room · {p.client.organizationName} · {p.title}</p>
          </div>
        </header>
        {d.host === 'r2' && !needsVimeoPreview(d) ? (
          <ReviewRoom
            via="admin"
            project={p._id}
            deliverableKey={d._key}
            title={d.title}
            versionLabel={versionLabel(d)}
            fps={d.fps ?? 23.976}
            duration={d.durationSec}
            status={d.status}
            readOnly
            canMarkDone
            note={d.notes}
            crumbs={[p.client.organizationName, p.title]}
            backHref="/admin/crew"
            versions={versions}
          />
        ) : (
          <section className="p-card">
            <p className="m0">This version has no review room here. Ask Josh for the notes.</p>
          </section>
        )}
        <section className="p-card stack gap-3" aria-labelledby="crew-up-h">
          <h2 id="crew-up-h" className="a-h2">Upload the next version</h2>
          <CrewUpload projectId={p._id} fixedTitle={d.title} />
        </section>
      </div>
    )
  }

  return (
    <div className="a-page">
      <Breadcrumb trail={[{ label: 'Projects', href: '/admin/pipeline' }, { label: p.title, href: projectHref }]} />
      <header className="a-head">
        <div className="stack ap-gap-2 ap-minw0">
          <h1 className="a-h1">{d.title} <span className="muted">· {versionLabel(d)}</span></h1>
          <p className="muted m0">Review room · {p.client.organizationName} · {p.title}</p>
        </div>
        <div className="pj-head-side">
          <Link className="btn btn-secondary btn-sm" href={finder}>Open in Clients</Link>
        </div>
      </header>

      {needsVimeoPreview(d) ? (
        <p className="muted">This file won’t play in a browser (often ProRes), so it has no review room. The client downloads it from the portal{d.vimeoState === 'ready' && d.vimeoUrl ? <>, and the preview is <a href={d.vimeoUrl} target="_blank" rel="noopener noreferrer">its copy on Vimeo ↗</a></> : ''}.</p>
      ) : d.host === 'r2' ? (
        <>
          <ReviewRoom
            via="admin"
            project={p._id}
            deliverableKey={d._key}
            title={d.title}
            versionLabel={versionLabel(d)}
            fps={d.fps ?? 23.976}
            duration={d.durationSec}
            status={d.status}
            readOnly={Boolean(admin.viewOnly)}
            note={d.notes}
            crumbs={[p.client.organizationName, p.title]}
            backHref={projectHref}
            versions={versions}
          />
          <ShareControl projectId={p._id} deliverableKey={d._key} share={d.share} viewOnly={Boolean(admin.viewOnly)} />
        </>
      ) : (
        <section className="p-card">
          <p className="m0">This version plays on Vimeo, so its comments are on Vimeo’s review page.</p>
          {(d.vimeoReview ?? d.shareUrl) && <p className="m0"><a className="text-link" href={(d.vimeoReview ?? d.shareUrl)!} target="_blank" rel="noopener noreferrer">Open it on Vimeo ↗</a></p>}
        </section>
      )}
    </div>
  )
}
