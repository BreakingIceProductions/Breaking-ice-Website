import '../../../css/admin-pages.css'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/admin/auth'
import { crewProjects } from '@/admin/crew'
import { CrewProjectCard } from '@/admin/ui/crew-project-card'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'My projects' }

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
      {projects.map((p) => <CrewProjectCard key={p.id} p={p} />)}
    </div>
  )
}
