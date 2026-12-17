import { notFound } from 'next/navigation'
import { requireAdmin } from '@/admin/auth'
import { getProject } from '@/admin/data'
import type { CallSheetPerson } from '@/admin/types'
import { PrintButton } from './print-button'

type Props = { params: Promise<{ id: string; key: string }> }

export const metadata = { title: 'Call sheet' }

const dayName = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
const time = (t?: string) => {
  if (!t) return ''
  const [h, m] = t.split(':').map(Number)
  if (Number.isNaN(h)) return t
  return new Date(2000, 0, 1, h, m || 0).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' })
}

function People({ title, rows, call, fallback }: { title: string; rows?: CallSheetPerson[]; call?: boolean; fallback?: string }) {
  if (!rows?.length) return null
  return (
    <section className="cs-p-block">
      <h2>{title}</h2>
      <table>
        <thead><tr><th>Name</th><th>Role</th>{call && <th>Call</th>}<th>Phone</th><th>Email</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r._key}><td>{r.name}</td><td>{r.role}</td>{call && <td>{time(r.call || fallback)}</td>}<td>{r.phone}</td><td>{r.email}</td></tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

/** A call sheet laid out for paper: print it, or save it as a PDF from the print dialog. */
export default async function CallSheetPrint({ params }: Props) {
  await requireAdmin()
  const { id, key } = await params
  const p = await getProject(id)
  const s = p?.office.callSheets?.find((x) => x._key === key)
  if (!p || !s) notFound()
  const facts = [
    ['General call', time(s.generalCall)],
    ['Estimated wrap', time(s.wrap)],
    ['Location', s.location],
    ['Address', s.address],
    ['Parking and load-in', s.parking],
    ['Weather', s.weather],
    ['Nearest hospital', s.hospital],
  ].filter(([, v]) => v)
  const logistics = [
    ['Meals and catering', s.meals],
    ['Walkie channels', s.radios],
    ['Wardrobe', s.wardrobe],
    ['Gear', s.gear],
    ['Notes', s.notes],
  ].filter(([, v]) => v)
  return (
    <main className="cs-print">
      <PrintButton />
      <header className="cs-p-head">
        <p className="cs-p-kicker">Breaking Ice Productions · Call sheet</p>
        <h1>{p.title}</h1>
        <p className="cs-p-sub">{p.client.organizationName} · {dayName(s.date)}</p>
      </header>
      {facts.length > 0 && (
        <dl className="cs-p-facts">
          {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      )}
      {(s.schedule ?? []).length > 0 && (
        <section className="cs-p-block">
          <h2>Schedule</h2>
          <table><tbody>{s.schedule!.map((r) => <tr key={r._key}><td className="cs-p-time">{time(r.time)}</td><td>{r.text}</td></tr>)}</tbody></table>
        </section>
      )}
      <People title="Crew" rows={s.crew} call fallback={s.generalCall} />
      <People title="Talent" rows={s.talent} call fallback={s.generalCall} />
      <People title="Contacts" rows={s.contacts} />
      {logistics.length > 0 && (
        <dl className="cs-p-facts">
          {logistics.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      )}
    </main>
  )
}
