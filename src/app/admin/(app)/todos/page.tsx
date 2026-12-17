import '../../../css/admin-simple-a.css'
import Link from 'next/link'
import { requireAdmin } from '@/admin/auth'
import { getPersonalTodos, listProjects } from '@/admin/data'
import { Todos } from '@/admin/ui/todos'
import { Segments } from '@/admin/ui/graphics'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'To-do' }

/**
 * Everything to do in one place: a Personal list (yours alone, copied in from TickTick once) and every project's
 * client to-dos, which the client also sees and ticks on their portal.
 */
export default async function TodoPage() {
  const admin = await requireAdmin()
  const [personal, projects] = await Promise.all([getPersonalTodos(), listProjects()])
  const withTodos = projects
    .filter((p) => !p.archived && (p.office.todos ?? []).length > 0)
    .sort((a, b) => (b.office.todos ?? []).filter((t) => !t.done).length - (a.office.todos ?? []).filter((t) => !t.done).length)
  const today = new Date().toLocaleDateString('en-CA')
  const late = personal.filter((t) => !t.done && t.due && t.due < today).length
  const openPersonal = personal.filter((t) => !t.done).length
  const openClient = withTodos.reduce((n, p) => n + (p.office.todos ?? []).filter((t) => !t.done).length, 0)
  return (
    <div className="a-page">
      <header className="a-head">
        <div className="stack ap-gap-2 ap-minw0">
          <h1 className="a-h1">To-do</h1>
          <p className="muted m0">Your own list on the left, never shown to a client. Each project&rsquo;s to-dos on the right; the client sees and ticks those on their portal.</p>
        </div>
        <span className="sa-chips">
          <span className="sa-chip">{openPersonal} personal open</span>
          {late > 0 && <span className="sa-chip is-bad">{late} overdue</span>}
          <span className="sa-chip">{openClient} on client projects</span>
        </span>
      </header>
      <div className="td-page">
        <Todos personal compact initial={personal} readOnly={Boolean(admin.viewOnly)} title="Personal" headingId="h-personal" intro={<p className="small muted m0">Only you see these. Add a due date and overdue ones turn red.</p>} />
        <div className="stack ap-gap-4">
          {withTodos.length ? withTodos.map((p) => {
            const list = p.office.todos ?? []
            const done = list.filter((t) => t.done).length
            return (
              <Todos
                key={p._id}
                compact
                projectId={p._id}
                initial={list}
                readOnly={Boolean(admin.viewOnly)}
                headingId={`h-td-${p._id}`}
                title={<Link className="text-link" href={`/admin/projects/${encodeURIComponent(p._id)}?tab=todo`}>{p.client.organizationName} · {p.title}</Link>}
                intro={<Segments total={list.length} done={done} label={`${done} of ${list.length} done`} />}
              />
            )
          }) : (
            <section className="p-card"><h2 className="a-h2">Client to-dos</h2><p className="small muted m0">No project has to-dos yet. Add them on a project&rsquo;s To-do tab.</p></section>
          )}
        </div>
      </div>
    </div>
  )
}
