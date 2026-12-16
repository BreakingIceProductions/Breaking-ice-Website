import Link from 'next/link'
import '../../../css/admin-pages.css'
import '../../../css/admin-simple-a.css'
import '../../../css/admin-simple-b.css'
import '../../../css/admin-simple-c.css'
import { Suspense } from 'react'
import { requireAdmin } from '@/admin/auth'
import { listClients, listProjects } from '@/admin/data'
import { openPayments, portalsOverview, type Waiting } from '@/admin/portals'
import { isSalesStage, prospectIds } from '@/admin/lead'
import { stageTitle } from '@/admin/stages'
import type { LibProject } from '@/admin/ui/library'
import { ClientsFiles, type PortalStatus } from '@/admin/ui/clients-files'
import { ClientsTabs } from '@/admin/ui/clients-tabs'

export const metadata = { title: 'Clients' }

type Props = { searchParams: Promise<{ at?: string | string[] }> }

/**
 * Clients and their projects. Leads stay on Leads & Quotes: clients that are only leads so far are left out, and so
 * are leads of real clients. A link straight to one (a lead card's "Add a document") still opens it.
 */
export default async function Clients({ searchParams }: Props) {
  const admin = await requireAdmin()
  const [all, sp, office, payments] = await Promise.all([listClients(), searchParams, listProjects().catch(() => []), openPayments().catch(() => [])])
  // What each portal is waiting on, from the same overview as the Portals view, so each card can say it.
  const { live, quotes } = portalsOverview(office, payments)
  const task = (w: Waiting) => w.key !== 'no-drive' && w.key !== 'nothing-shared' && w.key !== 'no-slug'
  const status: Record<string, PortalStatus> = {}
  for (const c of [...live, ...quotes]) {
    const one = { us: c.onYou.filter(task).length, them: c.onClient.length, notOpened: !c.hidden && !c.quoteOnly && !c.noAddress && !c.opened }
    status[c.id] = one
    if (!c.clientId) continue
    const sum = (status[`client:${c.clientId}`] ??= { us: 0, them: 0, notOpened: false })
    sum.us += one.us
    sum.them += one.them
    sum.notOpened ||= one.notOpened
  }
  const at = (Array.isArray(sp.at) ? sp.at[0] : sp.at ?? '').split('/').filter(Boolean).map((x) => { try { return decodeURIComponent(x) } catch { return x } })
  const prospects = prospectIds(all.flatMap((c) => c.projects))
  const asked = (clientId: string, p?: { slug?: string; _id: string }) => at[0] === clientId && (!p || (Boolean(at[1]) && (at[1] === p.slug || at[1] === p._id)))
  const clients = all
    .filter((c) => !prospects.has(c._id) || asked(c._id))
    .map((c) => ({ ...c, projects: c.projects.filter((p) => !isSalesStage(p.pipelineStage) || asked(c._id, p)) }))
    // A to Z, like a Finder column (listClients itself orders by latest activity, for other pages).
    .sort((a, b) => a.organizationName.localeCompare(b.organizationName, 'en', { sensitivity: 'base', numeric: true }))
  const projects: LibProject[] = clients.flatMap((c) =>
    c.projects.map((p) => ({
      _id: p._id,
      slug: p.slug,
      title: p.title,
      startDate: p.startDate,
      status: p.status,
      pipelineStage: p.pipelineStage,
      stageTitle: stageTitle(p.pipelineStage),
      nextStep: p.nextStep,
      clientId: c._id,
      deliverables: p.deliverables,
    })),
  )
  return (
    <div className="a-page a-page-wide">
      <header className="a-head sc-chead">
        <div className="sc-title">
          <h1 className="a-h1">Clients</h1>
          <ClientsTabs on="clients" />
        </div>
        <Link className="btn btn-secondary" href="/admin/clients/new">New client</Link>
      </header>
      <div className="sc-clients">
      <Suspense>
        <ClientsFiles
          clients={clients.map((c) => ({ _id: c._id, organizationName: c.organizationName, contacts: c.contacts }))}
          projects={projects}
          readOnly={Boolean(admin.viewOnly)}
          status={status}
        />
      </Suspense>
      </div>
    </div>
  )
}
