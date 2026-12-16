import '../../../../css/admin-pages.css'
import { notFound } from 'next/navigation'
import { requireAdmin } from '@/admin/auth'
import { crewProjects } from '@/admin/crew'
import { fmtDate } from '@/admin/dates'
import { listGuests } from '@/admin/guests'
import { CrewProjectCard } from '@/admin/ui/crew-project-card'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Contractor portal' }

type Props = { params: Promise<{ key: string }> }

/** A contractor's "My projects" page as they see it, for Josh. Read only: no ticks, no uploads. */
export default async function ContractorPortal({ params }: Props) {
  const admin = await requireAdmin()
  const { key } = await params
  const g = (await listGuests()).find((x) => x._key === key && x.role === 'contractor')
  if (!g) notFound()
  const who = g.name || g.email
  const projects = await crewProjects({ email: g.email, contractor: { projectIds: g.projectIds ?? [], ...(g.name && { name: g.name }) } })
  const ended = g.until <= new Date().toISOString()
  return (
    <div className="a-page">
      <section className="p-card" aria-label="About this preview">
        <p className="m0">
          <strong>You’re seeing {who}’s portal.</strong>{' '}
          <span className="muted">
            {ended ? `Their access ended ${fmtDate(g.until)}.` : `Access through ${fmtDate(g.until)}.`} Ticks and uploads are turned off here{admin.viewOnly ? '' : '; change their projects on the Contractors page'}.
          </span>
        </p>
      </section>
      <header className="a-head">
        <div className="stack ap-gap-2 ap-minw0">
          <h1 className="a-h1">My projects</h1>
          <p className="muted m0">Hi{g.name ? ` ${g.name.split(' ')[0]}` : ''}. These are the projects you’re working on with Breaking Ice.</p>
        </div>
      </header>
      {!projects.length && (
        <section className="p-card">
          <p className="m0">No projects yet. Josh adds you to a project when it’s ready for you.</p>
        </section>
      )}
      {projects.map((p) => <CrewProjectCard key={p.id} p={p} preview />)}
    </div>
  )
}
