import '../../../css/admin-pages.css'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/admin/auth'
import { crewProjects, type CrewProject } from '@/admin/crew'
import { fmtDay, fmtRange, today } from '@/admin/dates'
import { CrewBrief } from '@/admin/ui/crew-brief'
import { CrewUpload } from '@/admin/ui/crew-upload'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'My projects' }

const STATUS_WORD: Record<string, string> = {
  'in-progress': 'Not sent yet',
  'awaiting-feedback': 'With the client',
  'changes-requested': 'Changes requested',
  approved: 'Approved',
}

/** A contractor's home: the projects they're on, their dates, cuts and galleries. Nothing about money or contacts. */
export default async function CrewHome() {
  const s = await requireAdmin({ crew: true })
  if (!s.contractor) redirect('/admin')
  const projects = await crewProjects(s)
  return (
    <div className="a-page">
      <header className="a-head">
        <div className="stack ap-gap-2 ap-minw0">
          <h1 className="a-h1">My projects</h1>
          <p className="muted m0">Hi{s.contractor.name ? ` ${s.contractor.name.split(' ')[0]}` : ''}. These are the projects you’re working on with Breaking Ice.</p>
        </div>
      </header>
      {!projects.length && (
        <section className="p-card">
          <p className="m0">No projects yet. Josh adds you to a project when it’s ready for you.</p>
        </section>
      )}
      {projects.map((p) => <ProjectCard key={p.id} p={p} />)}
    </div>
  )
}

function ProjectCard({ p }: { p: CrewProject }) {
  const now = today()
  const coming = p.dates.filter((d) => (d.end ?? d.start) >= now)
  const titles = [...new Set(p.versions.map((v) => v.title))]
  return (
    <section className="p-card stack gap-3" aria-labelledby={`cp-${p.id}`}>
      <div className="a-card-head">
        <h2 id={`cp-${p.id}`} className="a-h2">{p.title}</h2>
        <span className="small muted">{p.org} · {p.archived ? 'Archived' : p.stage}</span>
      </div>

      {p.brief && <CrewBrief projectId={p.id} brief={p.brief} />}

      <div className="stack gap-2">
        <h3 className="small m0">Dates</h3>
        {coming.length ? (
          <ul className="a-doc-list">
            {coming.map((d) => (
              <li key={d.key}>
                <span className="stack min0">
                  <strong>{d.label}</strong>
                  {d.location && <span className="small muted">{d.location}</span>}
                </span>
                <span className="small muted">{fmtRange(d.start, d.end)}{d.time ? ` · ${d.time}` : ''}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="small muted m0">{p.startDate ? `Started ${fmtDay(p.startDate)}. ` : ''}No dates coming up.</p>
        )}
      </div>

      <div className="stack gap-2">
        <h3 className="small m0">Cuts</h3>
        {p.versions.length ? (
          <ul className="a-doc-list">
            {p.versions.map((v) => (
              <li key={v.key}>
                <span className="stack min0">
                  <strong>{v.title} <span className="muted">· {v.label}</span></strong>
                  <span className="small muted">{STATUS_WORD[v.status] ?? v.status}{v.date ? ` · ${fmtDay(v.date)}` : ''}</span>
                </span>
                {v.reviewHref ? <Link className="text-link small" href={v.reviewHref}>Review room</Link> : <span className="small muted">On Vimeo</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="small muted m0">No cuts yet.</p>
        )}
        <details>
          <summary className="linklike small">Upload a new cut</summary>
          <div style={{ marginTop: 'var(--space-3)' }}>
            <CrewUpload projectId={p.id} titles={titles} />
          </div>
        </details>
      </div>

      {p.galleries.length > 0 && (
        <div className="stack gap-2">
          <h3 className="small m0">Galleries</h3>
          <ul className="a-doc-list">
            {p.galleries.map((g) => (
              <li key={g.id}>
                <span className="stack min0">
                  <strong>{g.title}</strong>
                  <span className="small muted">{g.count} {g.count === 1 ? 'photo' : 'photos'}{g.date ? ` · ${fmtDay(g.date)}` : ''}</span>
                </span>
                <Link className="text-link small" href={`/admin/galleries/${encodeURIComponent(g.id)}`}>Open</Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
