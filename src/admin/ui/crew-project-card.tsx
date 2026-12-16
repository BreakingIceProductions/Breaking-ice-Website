import Link from 'next/link'
import type { CrewProject } from '@/admin/crew'
import { fmtDay, fmtRange, today } from '@/admin/dates'
import { CrewBrief } from './crew-brief'
import { CrewUpload } from './crew-upload'

const STATUS_WORD: Record<string, string> = {
  'in-progress': 'Not sent yet',
  'awaiting-feedback': 'With the client',
  'changes-requested': 'Changes requested',
  approved: 'Approved',
}

/** One project on a contractor's page. `preview` is Josh seeing it as they do: nothing can be ticked or uploaded. */
export function CrewProjectCard({ p, preview }: { p: CrewProject; preview?: boolean }) {
  const now = today()
  const coming = p.dates.filter((d) => (d.end ?? d.start) >= now)
  const titles = [...new Set(p.versions.map((v) => v.title))]
  return (
    <section className="p-card stack gap-3" aria-labelledby={`cp-${p.id}`}>
      <div className="a-card-head">
        <h2 id={`cp-${p.id}`} className="a-h2">{p.title}</h2>
        <span className="small muted">{p.org} · {p.archived ? 'Archived' : p.stage}</span>
      </div>

      {p.brief && <CrewBrief projectId={p.id} brief={p.brief} preview={preview} />}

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
        {preview ? (
          <p className="small muted m0">They see an “Upload a new cut” button here.</p>
        ) : (
          <details>
            <summary className="linklike small">Upload a new cut</summary>
            <div style={{ marginTop: 'var(--space-3)' }}>
              <CrewUpload projectId={p.id} titles={titles} />
            </div>
          </details>
        )}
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
