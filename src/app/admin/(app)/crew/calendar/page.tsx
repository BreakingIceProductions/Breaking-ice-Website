import '../../../../css/admin-pages.css'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/admin/auth'
import { crewProjects, type CrewDate } from '@/admin/crew'
import { fmtDay, fmtRange, today, weekday } from '@/admin/dates'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Shoot days' }

const KIND_WORD: Record<CrewDate['kind'], string> = { shoot: 'Shoot', travel: 'Travel', meeting: 'Meeting', other: 'Date', milestone: 'Due' }

/** Only the dates of the contractor's own projects. Never Josh's Google or iCloud calendar. */
export default async function CrewCalendar() {
  const s = await requireAdmin({ crew: true })
  if (!s.contractor) redirect('/admin/calendar')
  const dates = (await crewProjects(s)).flatMap((p) => p.dates).sort((a, b) => a.start.localeCompare(b.start))
  const now = today()
  const coming = dates.filter((d) => (d.end ?? d.start) >= now)
  const past = dates.filter((d) => (d.end ?? d.start) < now).reverse()
  // Grouped by month, so a long season reads like a calendar.
  const months = new Map<string, CrewDate[]>()
  for (const d of coming) months.set(d.start.slice(0, 7), [...(months.get(d.start.slice(0, 7)) ?? []), d])

  return (
    <div className="a-page">
      <header className="a-head">
        <div className="stack ap-gap-2 ap-minw0">
          <h1 className="a-h1">Shoot days</h1>
          <p className="muted m0">Shoots, travel and due dates for your projects.</p>
        </div>
      </header>
      {!coming.length && (
        <section className="p-card">
          <p className="m0">Nothing coming up.</p>
        </section>
      )}
      {[...months].map(([month, list]) => (
        <section key={month} className="p-card stack gap-2" aria-labelledby={`m-${month}`}>
          <h2 id={`m-${month}`} className="a-h2">{fmtDay(`${month}-01`, { month: 'long', year: 'numeric' })}</h2>
          <DateList list={list} />
        </section>
      ))}
      {past.length > 0 && (
        <section className="p-card stack gap-2">
          <details>
            <summary className="linklike small">Earlier dates ({past.length})</summary>
            <DateList list={past} />
          </details>
        </section>
      )}
    </div>
  )
}

function DateList({ list }: { list: CrewDate[] }) {
  return (
    <ul className="a-doc-list">
      {list.map((d) => (
        <li key={`${d.projectId}-${d.key}`}>
          <span className="stack min0">
            <strong>{KIND_WORD[d.kind]}: {d.label}</strong>
            <span className="small muted">{d.projectTitle} · {d.org}{d.location ? ` · ${d.location}` : ''}</span>
          </span>
          <span className="small muted">{weekday(d.start)} {fmtRange(d.start, d.end)}{d.time ? ` · ${d.time}` : ''}</span>
        </li>
      ))}
    </ul>
  )
}
