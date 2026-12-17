import { cookies, headers } from 'next/headers'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import { BackButton } from '@/admin/ui/back-button'
import { Logo, Mark } from '@/components/brand'
import { ThemeToggle } from '@/components/theme-toggle'
import { requireAdmin, type AdminSession } from '@/admin/auth'
import { crewPathOk } from '@/admin/crew'
import { loadMoney } from '@/admin/money-data'
import { needsYouCount } from '@/admin/needs-you'
import { isSalesStage, leadColumnTitle, pageHref, prospectIds } from '@/admin/lead'
import { getPeople } from '@/admin/people'
import { FeedbackProvider } from '@/admin/ui/confirm'
import { AdminSearch, SearchButton, type SearchItem } from '@/admin/ui/search'
import { AdminNav, CrewNav } from '@/admin/ui/nav'
import { ConnectionLights } from '@/admin/ui/connection-lights'
import { PhoneMenu } from '@/admin/ui/phone-menu'
import { SIDE_KEY, SideShell, SideToggle } from '@/admin/ui/side-toggle'

export const dynamic = 'force-dynamic'

const signOut = (
  <form action="/api/admin/sign-out" method="post">
    <button type="submit" className="a-signout" title="Sign out">
      <svg className="a-signout-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5M21 12H9" /></svg>
      <span className="a-signout-text">Sign out</span>
    </button>
  </form>
)

export default async function AdminApp({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin({ crew: true })
  // Collapsed sidebar is remembered in a cookie so the server renders the right width on first paint.
  const collapsed = (await cookies()).get(SIDE_KEY)?.value === 'collapsed'
  if (admin.contractor) return <CrewShell admin={admin} collapsed={collapsed}>{children}</CrewShell>
  // The same load as Today, so the nav badge counts exactly what Today's "Needs you" list shows.
  const [money, people] = await Promise.all([loadMoney().catch(() => ({ projects: [], payments: [], goals: {} })), getPeople().catch(() => null)])
  const projects = money.projects
  // Leads (and clients that are only leads so far) are found under Leads, not Projects or Clients.
  const prospects = prospectIds(projects)
  const clients = new Map(projects.filter((p) => p.client._id && !prospects.has(p.client._id)).map((p) => [p.client._id, p.client.organizationName]))
  const search: SearchItem[] = [
    { group: 'Actions', label: 'New quote', sub: 'Open the quote builder', href: '/admin/proposals/new' },
    { group: 'Actions', label: 'New lead', sub: 'Add someone who got in touch', href: '/admin/leads/new' },
    { group: 'Actions', label: 'New project', sub: 'Start a project for a client', href: '/admin/projects/new' },
    { group: 'Go to', label: 'Today', href: '/admin' },
    { group: 'Go to', label: 'Calendar', sub: 'Google, iCloud and project dates', href: '/admin/calendar' },
    { group: 'Go to', label: 'Pipeline', sub: 'Leads and projects on one board', href: '/admin/pipeline' },
    { group: 'Go to', label: 'To-do', sub: 'Personal and client to-dos', href: '/admin/todos' },
    { group: 'Go to', label: 'Retainers', sub: 'Each retainer client’s month', href: '/admin/retainers' },
    { group: 'Go to', label: 'Emails', sub: 'Client conversations from Gmail', href: '/admin/emails' },
    { group: 'Go to', label: 'Clients', sub: 'Each client’s projects, files and portal status', href: '/admin/clients' },
    { group: 'Go to', label: 'People', sub: 'Everyone in one list: clients, crew, partners', href: '/admin/contacts' },
    { group: 'Go to', label: 'Galleries', sub: 'Photo galleries for clients', href: '/admin/galleries' },
    { group: 'Go to', label: 'Library', sub: 'Documents to sign, email wording, out and signed', href: '/admin/library' },
    { group: 'Go to', label: 'Money', sub: 'Money and reports', href: '/admin/money' },
    { group: 'Go to', label: 'Team', sub: 'Contractors and view-only guests', href: '/admin/contractors' },
    { group: 'Go to', label: 'Settings and connections', href: '/admin/settings' },
    ...projects.filter((p) => isSalesStage(p.pipelineStage)).map((p) => ({ group: 'Leads' as const, label: p.title, sub: `${p.client.organizationName} · ${p.archived ? 'lost or archived' : leadColumnTitle(p.pipelineStage)}`, href: pageHref(p._id, p.pipelineStage) })),
    ...projects.filter((p) => !isSalesStage(p.pipelineStage)).map((p) => ({ group: 'Projects' as const, label: p.title, sub: `${p.client.organizationName}${p.archived ? ' · archived' : ''}`, href: pageHref(p._id, p.pipelineStage) })),
    ...[...clients].map(([id, name]) => ({ group: 'Clients' as const, label: name, href: `/admin/clients/${id}` })),
    // Contacts-only people: crew, vendors, partners. Client contacts are found through their company.
    ...(people?.people ?? []).map((p) => ({ group: 'People' as const, label: p.name, sub: [p.company, p.role, ...(p.tags ?? [])].filter(Boolean).join(' · ') || 'Contact', href: `/admin/contacts?person=${encodeURIComponent(`p:${p._key}`)}` })),
  ]
  const needs = needsYouCount(money.projects, money.payments, money.goals)
  return (
    <SideShell initial={collapsed}>
      <FeedbackProvider>
        <a href="#main" className="skip">Skip to content</a>
        {/* Phones and small tablets: a slim top bar; the menu opens in a sheet. */}
        <header className="a-top">
          <Link href="/admin" className="a-logo" aria-label="Back office home">
            <Logo tone="dark" height={24} />
          </Link>
          <SearchButton compact />
          <PhoneMenu foot={<><ThemeToggle />{signOut}</>}>
            <nav aria-label="Back office">
              <AdminNav needs={needs} id="a-sheet-nav" />
            </nav>
          </PhoneMenu>
        </header>
        <nav className="a-side" id="a-side" aria-label="Back office">
          <div className="a-side-head">
            <Link href="/admin" className="a-logo" aria-label="Back office home" title="Back office home">
              <Logo tone="dark" height={28} className="a-logo-full" />
              <Mark size={26} left="var(--copper)" right="var(--warm-white)" className="a-logo-mark" />
            </Link>
            <SideToggle />
          </div>
          <SearchButton />
          <AdminNav needs={needs} />
          <div className="a-side-foot">
            <Suspense fallback={null}><ConnectionLights /></Suspense>
            <div className="a-side-tools">
              <ThemeToggle />
              {signOut}
            </div>
          </div>
        </nav>
        <AdminSearch items={search} />
        <main id="main" className="a-main">
          <Suspense fallback={null}><BackButton /></Suspense>
          {admin.sample && (
            <p className="a-sample" role="status">Sample data: nothing you do here is kept for good, and no emails or payments go out.</p>
          )}
          {admin.viewOnly && (
            <p className="a-sample" role="status">View only: you can look around, but changes, emails and payments are switched off.</p>
          )}
          {children}
        </main>
      </FeedbackProvider>
    </SideShell>
  )
}

/**
 * A contractor's slim shell: their projects and shoot days, no search, no money, no people.
 * Any page outside theirs goes to /admin/crew (each crew page checks again, since the layout
 * isn't run again on every in-app navigation).
 */
async function CrewShell({ admin, collapsed, children }: { admin: AdminSession; collapsed: boolean; children: React.ReactNode }) {
  const path = (await headers()).get('x-bi-path') ?? ''
  if (path && !(await crewPathOk(admin, path))) redirect('/admin/crew')
  return (
    <SideShell initial={collapsed}>
      <FeedbackProvider>
        <a href="#main" className="skip">Skip to content</a>
        <header className="a-top">
          <Link href="/admin/crew" className="a-logo" aria-label="My projects">
            <Logo tone="dark" height={24} />
          </Link>
          <PhoneMenu foot={<><ThemeToggle />{signOut}</>}>
            <nav aria-label="Crew">
              <CrewNav id="a-sheet-crew" />
            </nav>
          </PhoneMenu>
        </header>
        <nav className="a-side" id="a-side" aria-label="Crew">
          <div className="a-side-head">
            <Link href="/admin/crew" className="a-logo" aria-label="My projects" title="My projects">
              <Logo tone="dark" height={28} className="a-logo-full" />
              <Mark size={26} left="var(--copper)" right="var(--warm-white)" className="a-logo-mark" />
            </Link>
            <SideToggle />
          </div>
          <CrewNav />
          <div className="a-side-foot">
            <div className="a-side-tools">
              <ThemeToggle />
              {signOut}
            </div>
          </div>
        </nav>
        <main id="main" className="a-main">
          <Suspense fallback={null}><BackButton /></Suspense>
          {children}
        </main>
      </FeedbackProvider>
    </SideShell>
  )
}
