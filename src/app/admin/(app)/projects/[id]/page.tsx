import { requireAdmin } from '@/admin/auth'
import { Signal } from '@/admin/ui/signal'
import { Breadcrumb } from '@/admin/ui/breadcrumb'
import Link from 'next/link'
import { PendingLink } from '@/admin/ui/pending-link'
import { activityText } from '@/admin/activity-text'
import '../../../../css/admin-pages.css'
import '../../../../css/admin-simple-a.css'
import { notFound } from 'next/navigation'
import { checklist } from '@/admin/board-data'
import { getProject } from '@/admin/data'
import { composerSetup } from '@/admin/email-templates'
import { daysBetween, daysSince, fmtRange, today, TZ, fmtDate } from '@/admin/dates'
import { emailTrack, OPEN_TRACKING_NOTE, type SentEmail } from '@/admin/email-templates-shared'
import { getConversation } from '@/admin/gmail'
import type { MailMessage } from '@/admin/mail-shared'
import { cad } from '@/admin/insights'
import { isContactLog, isSalesStage } from '@/admin/lead'
import { MILESTONE_LIST } from '@/admin/milestones'
import { nextStage, stageIndex, stageTitle } from '@/admin/stages'
import type { OfficeProject } from '@/admin/types'
import { EmailComposer } from '@/admin/ui/email'
import { Dot, SplitBar } from '@/admin/ui/graphics'
import { HelpTip } from '@/admin/ui/help-tip'
import { PhoneFold } from '../../_fold'
import { CameInField, LeadActivity, type LeadLogEntry } from '@/admin/ui/lead'
import { NoteForm } from '@/admin/ui/note-form'
import { PaymentsCard } from '@/admin/ui/payments-card'
import { CopyButton, NextUp, ProjectMenu, ProjectProgress, StageLeft, StageStrip, type MenuLink } from '@/admin/ui/project'
import { QuoteCard } from '@/admin/ui/quote-card'
import { CallSheets } from '@/admin/ui/call-sheets'
import { Todos } from '@/admin/ui/todos'
import { MoneyExtras } from '@/admin/ui/money-extras'
import { CallRecaps, RightsList } from '@/admin/ui/doc-extras'
import { requestRow, sendProjects, sendTemplates } from '@/admin/sign-rows'
import { RequestTable, SendDocumentToggle, type RequestRow, type SendTemplate } from '@/admin/ui/sign-requests'
import { ReviewEmail } from '@/admin/ui/review-email'
import { FilesBrowser } from '@/portal/files-browser'
import { listGalleries, type GallerySummary } from '@/galleries/store'
import { StageControl } from '@/admin/ui/stage-control'
import { SyncButton } from '@/admin/ui/sync-button'
import { invoiceUrl, zohoConnection } from '@/admin/zoho'
import { SITE_URL } from '@/lib/site'
import { stripeReady } from '@/portal/config'
import { getPortalSettings } from '@/portal/data'
import { categoryOf, groupDeliverables, inReviewRoom, isLatest, needsVimeoPreview, versionLabel, versionPath, watchLink } from '@/portal/library'
import { paymentsForProject, stripeTestMode } from '@/portal/payments'
import type { PortalPayment } from '@/portal/types'
import { listRequests, listTemplates } from '@/portal/sign-store'
import { PIPELINE_STAGES, PROJECT_TYPES, REGIONS } from '@/sanity/portal/office-constants'

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string | string[]; email?: string | string[]; fresh?: string | string[] }> }

export async function generateMetadata({ params }: Props) {
  await requireAdmin()
  const { id } = await params
  return { title: (await getProject(id))?.title ?? 'Project' }
}

/** The page's sections. `?tab=` picks one, so each has its own address; anything else shows Overview. */
const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'review', label: 'Review' },
  { key: 'files', label: 'Files' },
  { key: 'calls', label: 'Call sheets' },
  { key: 'money', label: 'Money' },
  { key: 'documents', label: 'Documents' },
  { key: 'emails', label: 'Emails' },
  { key: 'todo', label: 'To-do' },
] as const
/** Older links to tabs that were renamed. */
const TAB_ALIAS: Record<string, string> = { portal: 'review' }
type Tab = (typeof TABS)[number]['key']

const studioHref = (id: string) => `/studio/portal/structure/clientProject;${encodeURIComponent(id)}`
const INVOICE_WORD: Record<string, string> = {
  draft: 'Draft',
  sent: 'Awaiting payment',
  viewed: 'Viewed, awaiting payment',
  unpaid: 'Awaiting payment',
  overdue: 'Overdue',
  partially_paid: 'Partly paid',
  paid: 'Paid',
  void: 'Void',
  deleted: 'Deleted',
}
/** Where a version stands, in the back office's words. */
const REVIEW_WORD = { 'in-progress': 'Not sent yet', 'awaiting-feedback': 'Awaiting feedback', 'changes-requested': 'Notes in', approved: 'Approved' }

const day = (iso?: string) => fmtDate(iso, 'weekday')
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-CA', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })

/** " · Opened Tue, Nov 25 at 3:12 p.m." for a composer email Resend has reported on; nothing for older ones. */
const trackText = (e: SentEmail) => {
  const t = emailTrack(e, (iso) => `${day(iso)} at ${clock(iso)}`)
  return t ? ` · ${t.text}` : ''
}

/**
 * What has gone to the client on this project, newest first. Built only from what's already
 * recorded: the back-office log, each version's "emailed" stamp, and the quote's own dates.
 */
function sentToClient(p: OfficeProject) {
  const log = p.office.log ?? []
  const q = p.quote
  const quoteSends = log.filter((l) => l.kind === 'quote' && /\bsent\b/.test(l.text))
  // Emails from the composer are logged as "Emailed: <subject>" and listed from their own record below.
  const reviewSends = log.filter((l) => l.kind === 'email' && !l.text.startsWith('Emailed: '))
  const near = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) < 5 * 60_000
  const rows: { key: string; at: string; kind: string; text: string; status?: string; body?: string }[] = [
    ...(p.office.emails ?? []).map((e) => ({ key: `e-${e._key}`, at: e.at, kind: 'Email', text: e.subject, status: `To ${e.to.join(', ')}${e.template ? ` · from “${e.template}”` : ''}${trackText(e)}`, body: e.body })),
    ...quoteSends.map((l) => ({ key: l._key, at: l.at, kind: 'Quote email', text: l.text })),
    ...reviewSends.map((l) => ({ key: l._key, at: l.at, kind: 'Review email', text: l.text })),
    ...log
      .filter((l) => l.kind === 'payment' && l.text.startsWith('Asked for'))
      .map((l) => ({ key: l._key, at: l.at, kind: 'Payment request', text: l.text, status: 'Shown in their portal. No email goes out for a request.' })),
    // Versions the portal emailed about on its own (10 minutes after they're ready), which the log doesn't list.
    ...p.deliverables
      .filter((d) => d.notifiedAt && !d.dontEmail && !reviewSends.some((l) => near(l.at, d.notifiedAt!)))
      .map((d) => ({ key: `v-${d._key}`, at: d.notifiedAt!, kind: 'Review email', text: `${d.title} · ${versionLabel({ final: d.final, version: d.notifiedVersion ?? d.version })} ready for review` })),
    ...p.activity
      .filter((a) => a.text.startsWith('Delivered:'))
      .map((a) => ({ key: a._key, at: a.at, kind: 'Delivery', text: 'Final files ready to download', status: 'The delivery email goes with this, unless it’s switched off in the project’s details.' })),
  ]
  // A quote sent before the log kept it still shows, from the quote's own dates.
  const sentAt = q?.lastSentAt ?? q?.sharedAt
  if (q && sentAt && !quoteSends.length) rows.push({ key: 'quote', at: sentAt, kind: 'Quote email', text: `Quote v${q.version} sent` })
  rows.sort((a, b) => b.at.localeCompare(a.at))
  // Opens are only recorded for the quote, and only once, so the note goes on its latest send.
  const latestQuote = rows.find((r) => r.kind === 'Quote email')
  if (latestQuote && q) latestQuote.status = q.signature ? `Signed by ${q.signature.name} on ${day(q.signature.at)}` : q.viewedAt ? `Opened${q.viewedBy ? ` by ${q.viewedBy}` : ''} on ${day(q.viewedAt)}` : 'Not opened yet'
  return rows
}

/** The person on a lead, as the lead page works it out: their client contact when the emails match, else what was typed on the lead. */
function leadPerson(p: OfficeProject) {
  const lead = p.office.lead ?? {}
  const listed = lead.email ? (p.client.contacts ?? []).find((c) => c.email?.toLowerCase() === lead.email!.toLowerCase()) : undefined
  return { name: listed?.name ?? lead.name, email: listed?.email ?? lead.email }
}

/** "$X paid of $Y · $Z not billed yet", from the quote total and the Zoho Books invoices on record. Parts that can't be worked out are left off. */
function moneySummary(p: OfficeProject) {
  const live = (p.office.invoices ?? []).filter((i) => i.status !== 'void' && i.status !== 'deleted')
  const total = p.projectType === 'retainer' ? undefined : (p.quote?.signature?.total ?? p.quoteAmount)
  const paid = live.filter((i) => i.status === 'paid').reduce((n, i) => n + i.amount, 0)
  const billed = live.reduce((n, i) => n + i.amount, 0)
  const partly = live.filter((i) => i.status === 'partially_paid').length
  if (!live.length) return total ? `${cad(total)} quoted · nothing billed yet` : undefined
  const parts = [total ? `${cad(paid)} paid of ${cad(total)}` : `${cad(paid)} paid of ${cad(billed)} billed`]
  if (total) parts.push(billed < total ? `${cad(total - billed)} not billed yet` : 'all of it billed')
  if (partly) parts.push(`${partly} invoice${partly === 1 ? '' : 's'} partly paid, not counted`)
  return parts.join(' · ')
}

/** The same figures as the summary line, as the three parts of the quote total. Nothing without a quote total. */
function moneyParts(p: OfficeProject) {
  const live = (p.office.invoices ?? []).filter((i) => i.status !== 'void' && i.status !== 'deleted')
  const total = p.projectType === 'retainer' ? undefined : (p.quote?.signature?.total ?? p.quoteAmount)
  if (!total) return null
  const paid = live.filter((i) => i.status === 'paid').reduce((n, i) => n + i.amount, 0)
  const billed = live.reduce((n, i) => n + i.amount, 0)
  const left = Math.max(0, total - billed)
  return [
    { label: 'Paid', value: paid, text: cad(paid), tone: 'good' as const },
    { label: 'Billed, not paid', value: billed - paid, text: cad(billed - paid), tone: 'soft' as const },
    { label: 'Left to bill', value: left, text: cad(left), tone: 'dashed' as const },
  ]
}

export default async function ProjectPage({ params, searchParams }: Props) {
  const admin = await requireAdmin()
  const [{ id }, sp] = await Promise.all([params, searchParams])
  const p = await getProject(id)
  if (!p) notFound()
  const compose = admin.viewOnly ? null : await composerSetup(p, isSalesStage(p.pipelineStage) && (p.office.lead?.email || p.office.lead?.name) ? leadPerson(p) : undefined)
  const asked = Array.isArray(sp.tab) ? sp.tab[0] : sp.tab
  const tab: Tab = TABS.find((x) => x.key === (TAB_ALIAS[asked ?? ''] ?? asked))?.key ?? 'overview'

  const t = today()
  const si = stageIndex(p.pipelineStage)
  const stage = stageTitle(p.pipelineStage)
  const sales = isSalesStage(p.pipelineStage)
  const preBooking = si < stageIndex('booked')
  const next = p.pipelineStage === 'paid' ? undefined : PIPELINE_STAGES.find((s) => s.value === nextStage(p.pipelineStage))
  const history = new Map((p.office.stageHistory ?? []).map((h) => [h.to, h.at]))
  const base = `/admin/projects/${encodeURIComponent(p._id)}`
  const leadPage = `/admin/leads/${encodeURIComponent(p._id)}`
  const emailed = (p.client.contacts ?? []).filter((c) => c.email && c.getsEmails !== false)

  // Before booking the client only has the quote page (once it's sent); after, the project page.
  const clientPath = !p.slug ? '/portal' : preBooking ? (p.quote ? `/portal/quotes/${p.slug}` : '/portal') : `/portal/${p.slug}`
  const viewAs = p.client._id ? `/api/admin/view-as?client=${encodeURIComponent(p.client._id)}&next=${encodeURIComponent(clientPath)}` : undefined
  const lib = `/admin/clients?at=${encodeURIComponent(p.client._id)}/${encodeURIComponent(p.slug ?? p._id)}`

  const log = [...(p.office.log ?? [])].sort((a, b) => b.at.localeCompare(a.at))
  const lastContact = log.find((l) => isContactLog(l.kind))
  const production = PIPELINE_STAGES.filter((s) => s.group === 'production')
  const typeName = p.projectType && p.projectType !== 'retainer' ? PROJECT_TYPES.find((x) => x.value === p.projectType)?.title : undefined

  // The one thing to do next, while the stage still has steps open (once they're ticked, Next up offers the move).
  const stepsOpen = checklist(p).some((c) => !c.done)
  const reviewable = p.deliverables.find((d) => inReviewRoom(d) && d.openComments) ?? p.deliverables.find((d) => inReviewRoom(d))
  // On every tab; it's the page's primary on Overview and secondary elsewhere, where the tab has its own main action (Portal's "View as the client", for one).
  const nextAction: { label: string; href: string } | undefined = p.archived || !stepsOpen
    ? undefined
    : sales
      ? { label: 'Open the lead page', href: leadPage }
      : (p.pipelineStage === 'roughcut' || p.pipelineStage === 'finalcut') && reviewable
        ? { label: 'Open the review room', href: `/admin/review/${encodeURIComponent(p._id)}/${encodeURIComponent(reviewable._key)}` }
        : p.pipelineStage === 'delivered' || p.pipelineStage === 'paid'
          ? { label: 'Check the invoices', href: `${base}?tab=money` }
          : p.pipelineStage === 'shoot'
            ? { label: 'Open the files', href: `${base}?tab=files` }
            : compose
              ? { label: 'Email the client', href: '?email=1' }
              : undefined

  const menu: MenuLink[] = [
    viewAs && { label: 'View as the client', href: viewAs, newTab: true },
    { label: 'Edit details in the editor', href: studioHref(p._id), newTab: true },
    sales && { label: 'Open the lead page', href: leadPage },
  ].filter((x): x is MenuLink => Boolean(x))

  // Only the Money tab needs more than the project itself.
  let zohoOrg: string | undefined
  let payments: PortalPayment[] = []
  let gstNumber: string | undefined
  if (tab === 'money') {
    const [zoho, pay, ps] = await Promise.all([
      (p.office.invoices ?? []).length ? zohoConnection().catch(() => null) : null,
      p._id.startsWith('sample-') ? [] : paymentsForProject(p._id).catch(() => []),
      getPortalSettings(),
    ])
    zohoOrg = zoho?.orgId
    payments = pay
    gstNumber = ps.gstNumber
  }
  // The Emails tab adds the client's own replies, from Gmail. ?fresh=1 skips the cache (the "Check for replies" button).
  let replies: MailMessage[] = []
  let mailProblem = false
  if (tab === 'emails' && p.client._id) {
    const fresh = (Array.isArray(sp.fresh) ? sp.fresh[0] : sp.fresh) === '1'
    const conv = await getConversation(p.client._id, fresh).catch(() => ((mailProblem = true), null))
    // The conversation is already only this client's people; keep what they wrote.
    replies = (conv?.messages ?? []).filter((m) => !m.mine)
  }
  // And the Documents tab: what's out for signing on this project, and what can be sent.
  let docRows: RequestRow[] = []
  let docTemplates: SendTemplate[] = []
  if (tab === 'documents') {
    const [reqs, templates] = await Promise.all([listRequests({ projectId: p._id }), listTemplates().catch(() => [])])
    docRows = reqs.map((r) => requestRow(r))
    docTemplates = sendTemplates(templates)
  }

  const clientDocs = docRows.filter((r) => r.audience === 'client')
  // And the Portal tab: this project's photo galleries, so they can be found from the project.
  let galleries: GallerySummary[] = []
  if (tab === 'review') galleries = (await listGalleries().catch(() => [])).filter((g) => g.projectId === p._id)

  const group = sales ? PIPELINE_STAGES.filter((s) => s.group === 'sales') : production
  const stageBlock = (
    <section className="sa-stage pj-stagebar" aria-label="Stage">
      <StageStrip current={p.pipelineStage} stages={group.map((s) => ({ title: s.title, value: s.value, when: history.get(s.value) ? fmtDate(history.get(s.value)!) : undefined }))} />
      <div className="sa-stage-foot">
        {sales && <Link className="text-link small" href={leadPage}>Lead page</Link>}
        <StageControl compact prompt="Move stage" archived={p.archived} declined={Boolean(p.declinedAt)} projectId={p._id} projectTitle={p.title} current={p.pipelineStage} stages={PIPELINE_STAGES.map((s) => ({ title: s.title, value: s.value }))} />
      </div>
    </section>
  )

  return (
    <ProjectProgress projectId={p._id} projectTitle={p.title} checks={checklist(p)}>
      <div className="a-page sa">
        <Breadcrumb trail={sales ? [{ label: 'Pipeline', href: '/admin/pipeline' }, { label: p.title, href: `/admin/leads/${encodeURIComponent(p._id)}` }] : [{ label: 'Pipeline', href: '/admin/pipeline' }]} />

        <header className="a-head sa-head">
          <div className="stack ap-minw0">
            <span className="eyebrow sa-eyebrow">
              {p.client._id ? <Link className="text-link-plain" href={`/admin/clients/${p.client._id}`}>{p.client.organizationName}</Link> : p.client.organizationName}
            </span>
            <h1 className="a-h1 sa-h1">{p.title}</h1>
            <p className="small m0 pj-sub-head">
              <strong>{p.quoteAmount ? cad(p.quoteAmount) : 'No value yet'}</strong>
              <span className="muted"> · {p.projectType === 'retainer' ? 'Retainer' : 'One-off'}{typeName ? ` · ${typeName}` : ''}</span>
              <span className="muted"> · </span><span title={lastContact ? `Last contact ${fmtDate(lastContact.at)}: ${lastContact.text.slice(0, 120)}` : 'No contact logged'}><Signal days={lastContact ? Math.max(0, Math.floor((Date.now() - Date.parse(lastContact.at)) / 86_400_000)) : null} /></span>
            </p>
          </div>
          <div className="btn-row">
            {/* Keyed on ?email=1 so Next up's "Email the client" can open it. */}
            {compose && <EmailComposer key={sp.email === '1' ? 'open' : 'closed'} projectId={p._id} {...compose} startOpen={sp.email === '1'} />}
            <ProjectMenu projectId={p._id} title={p.title} archived={Boolean(p.archived)} links={menu} />
          </div>
        </header>

        {p.archived && (
          <p className="sa-chips" role="status"><span className="sa-chip is-hot">Archived{p.declinedAt ? ` · declined ${fmtDate(p.declinedAt)}` : ''}</span><span className="sa-muted small">Unarchive under More</span></p>
        )}

        {stageBlock}

        <div className="a-pending-scope">
        <nav className="pj-tabs" aria-label="Project sections">
          {TABS.map((x) => (
            <PendingLink key={x.key} href={x.key === 'overview' ? base : `${base}?tab=${x.key}`} scroll={false} aria-current={tab === x.key ? 'page' : undefined}>{x.label}</PendingLink>
          ))}
        </nav>
        <div className="a-pending-body">

        {tab === 'overview' && (
          <div className="sa-stack">
            {/* Next up's one primary: its own "Move to …" once the stage's steps are ticked, otherwise the action below. */}
            <NextUp
              stage={stage}
              next={next ? { title: next.title, value: next.value } : undefined}
              action={nextAction ? <Link className="btn sa-copper" href={nextAction.href} scroll={false}>{nextAction.label}</Link> : undefined}
            />
            <Overview p={p} stage={stage} si={si} t={t} log={log} lastContact={lastContact} lib={lib} base={base} />
          </div>
        )}
        {tab === 'emails' && <div className="pj-body"><Emails p={p} replies={replies} mailProblem={mailProblem} /></div>}
        {tab === 'files' && <div className="pj-body"><FilesBrowser admin projectId={p._id} slug={p.slug} readOnly={Boolean(admin.viewOnly)} /></div>}
        {tab === 'money' && (
          <div className="pj-body">
          <Money p={p} si={si} zohoOrg={zohoOrg}>
            <PaymentsCard
              projectId={p._id}
              on={Boolean(p.client.portalPayments)}
              payments={payments}
              deposit={p.depositAmount}
              balance={p.quoteAmount ? Math.max(0, p.quoteAmount - (p.depositAmount ?? 0)) : undefined}
              stripeOn={stripeReady()}
              testMode={stripeTestMode()}
              gst={Boolean(gstNumber) && !p.client.noGst}
            />
          </Money>
          <MoneyExtras
            projectId={p._id}
            price={p.projectType === 'retainer' ? p.retainer?.monthlyFee : (p.quote?.signature?.total ?? p.quoteAmount)}
            initialCosts={p.office.costs ?? []}
            initialTime={p.office.time ?? []}
            initialTimer={p.office.timerStart}
            readOnly={Boolean(admin.viewOnly)}
          />
          </div>
        )}
        {tab === 'review' && <Portal p={p} si={si} lib={lib} viewAs={viewAs} clientPath={clientPath} preBooking={preBooking} galleries={galleries} to={emailed.map((c) => c.name.split(' ')[0]).join(', ') || 'the client'} />}
        {tab === 'calls' && (
          <div className="pj-body">
            <CallSheets
              projectId={p._id}
              initial={p.office.callSheets ?? []}
              readOnly={Boolean(admin.viewOnly)}
              suggest={p.schedule.filter((x) => x.kind === 'shoot' && x.start).map((x) => ({ date: x.start.slice(0, 10), location: x.location, time: x.time }))}
              crewSuggest={(p.client.contacts ?? []).filter((c) => c.name).slice(0, 2).map((c) => ({ _key: c._key ?? c.name, name: c.name, role: c.role ?? 'Client', email: c.email, phone: c.phone }))}
            />
          </div>
        )}
        {tab === 'todo' && <div className="pj-body"><Todos projectId={p._id} initial={p.office.todos ?? []} readOnly={Boolean(admin.viewOnly)} /></div>}
        {tab === 'documents' && (
          <div className="stack pj-narrow ap-gap-4 pj-body">
            <CallRecaps projectId={p._id} initial={p.office.recaps ?? []} readOnly={Boolean(admin.viewOnly)} />
            <h2 className="dx-group">Contract</h2>
            {p.driveFolderId && (
              <p className="small m0"><a className="text-link" href={`https://drive.google.com/drive/folders/${p.driveFolderId}`} target="_blank" rel="noopener noreferrer">Project folder in Drive, signed contracts go in its Contract folder ↗<span className="sr-only"> (opens in a new tab)</span></a></p>
            )}
            <QuoteCard
              projectId={p._id}
              quote={p.quote}
              total={p.quoteAmount}
              deposit={p.depositAmount}
              recipients={emailed.map((c) => c.name)}
              previewHref={p.slug && p.client._id ? `/api/admin/view-as?client=${encodeURIComponent(p.client._id)}&next=${encodeURIComponent(`/portal/quotes/${p.slug}`)}` : undefined}
            />
            {p.quoteUrl && (
              <p className="small m0">
                <a className="text-link" href={p.quoteUrl} target="_blank" rel="noopener noreferrer">Quote file on record<span className="sr-only"> (opens in a new tab)</span></a>
              </p>
            )}
            <section className="p-card sa-docs" aria-labelledby="h-to-sign">
              <div className="a-card-head">
                <h2 id="h-to-sign" className="a-h2">Documents to sign</h2>
                <span className="sa-chips">
                  {clientDocs.length > 0 && <span className="sa-chip">{clientDocs.filter((r) => r.status === 'out' || r.status === 'viewed').length} out</span>}
                  {clientDocs.length > 0 && <span className={`sa-chip${clientDocs.some((r) => r.status === 'signed') ? ' is-good' : ''}`}>{clientDocs.filter((r) => r.status === 'signed').length} signed</span>}
                  <HelpTip label="About documents to sign">
                    Agreements, sign-offs and releases. Wording lives in the <Link className="text-link" href="/admin/library">Library</Link>. Signed copies are saved to this project’s Drive folder (Contract for the client’s documents, Releases for people’s) when it has one.
                  </HelpTip>
                </span>
              </div>
              <RequestTable rows={docRows.filter((r) => r.audience === 'client')} showProject={false} empty="None yet" />
              {!admin.viewOnly && (
                <div className="pj-sub">
                  <SendDocumentToggle templates={docTemplates} projects={sendProjects([{ ...p, archived: false }])} projectId={p._id} />
                </div>
              )}
            </section>
            <section className="p-card sa-docs" aria-labelledby="h-crew-docs">
              <div className="a-card-head">
                <h2 id="h-crew-docs" className="a-h2">Crew agreements and releases</h2>
                <HelpTip label="About crew agreements">Contractor agreements and releases for people on the shoot. Each person signs by their own link; the client never sees these. Send one with Send a document above, picking a document for a person.</HelpTip>
              </div>
              <RequestTable rows={docRows.filter((r) => r.audience !== 'client')} showProject={false} empty="None yet" />
            </section>
            <RightsList projectId={p._id} initial={p.office.rights ?? []} readOnly={Boolean(admin.viewOnly)} />
          </div>
        )}
        </div>
        </div>
      </div>
    </ProjectProgress>
  )
}

/* ── Cuts: one card per video or document, poster frame and a status dot ── */

const REVIEW_TONE = { 'in-progress': 'quiet', 'awaiting-feedback': 'wait', 'changes-requested': 'accent', approved: 'good' } as const

function Cuts({ p, lib, detail }: { p: OfficeProject; lib: string; detail?: boolean }) {
  const finder = (d: OfficeProject['deliverables'][number]) => `${lib}/${versionPath(d).map(encodeURIComponent).join('/')}`
  const add = <Link className="sa-cut-addlink" href={`${lib}/videos`}><span aria-hidden="true">+</span> Add a cut</Link>
  if (!p.deliverables.length)
    return (
      <ul className="sa-cuts">
        <li className="sa-cut sa-cut-add">
          <Link href={`${lib}/videos`}><span aria-hidden="true">+</span> Add a cut</Link>
        </li>
      </ul>
    )
  return (
    <>
    <ul className={`sa-cuts${detail ? ' sa-cuts-detail' : ''}`}>
      {/* On the Review tab each cut is one stack: its newest version on top, the earlier ones folded under it. On Overview, only the newest of each. */}
      {[...groupDeliverables(p.deliverables, { includeInProgress: true }).video, ...groupDeliverables(p.deliverables, { includeInProgress: true }).document].map(({ latest: d, versions }) => {
        const older = versions.filter((v) => v !== d).reverse()
        const room = inReviewRoom(d) ? `/admin/review/${encodeURIComponent(p._id)}/${encodeURIComponent(d._key)}` : undefined
        // A ProRes delivery has no review room: its Vimeo copy once ready, otherwise the library.
        const out = !room ? (needsVimeoPreview(d) ? watchLink(d) : (d.shareUrl ?? d.fileUrl)) : undefined
        const href = room ?? out ?? finder(d)
        const poster = d.thumbUrl ?? d.vimeoThumb
        const video = categoryOf(d) === 'video'
        const word = REVIEW_WORD[d.status] ?? d.status
        const body = (
          <>
            <span className="sa-poster">
              {poster ? <img src={poster} alt="" loading="lazy" /> : <span className="sa-poster-icon" aria-hidden="true">{video ? '▶' : '▤'}</span>}
              <span className="sa-badge">{versionLabel(d)}</span>
            </span>
            <span className="sa-cut-foot">
              <Dot tone={REVIEW_TONE[d.status] ?? 'quiet'} />
              <strong>{d.title}</strong>
              <span className="sa-cut-state">{d.openComments ? `${d.openComments} open` : word}</span>
              <span className="sr-only">{d.openComments ? ` (${word})` : ''}{room ? ', opens the review room' : out ? ' (opens in a new tab)' : ', opens it in Clients'}</span>
            </span>
          </>
        )
        return (
          <li key={d._key} className="sa-cut">
            {out ? <a className="sa-cut-main" href={href} target="_blank" rel="noopener noreferrer">{body}</a> : <Link className="sa-cut-main" href={href}>{body}</Link>}
            {detail && (
              <span className="sa-cut-meta">
                <span className="sa-chip">{video ? 'Video' : 'Document'}</span>
                {d.feedbackDue && d.status === 'awaiting-feedback' && <span className="sa-chip is-hot">Feedback {fmtDate(d.feedbackDue)}</span>}
                {d.viewedVersion === d.version && d.status === 'awaiting-feedback' && <span className="sa-chip">Opened</span>}
                {href !== finder(d) && <Link className="text-link small" href={finder(d)}>Files<span className="sr-only"> for {d.title} in Clients</span></Link>}
              </span>
            )}
            {detail && older.length > 0 && (
              <details className="sa-older">
                <summary className="small">{older.length} earlier version{older.length === 1 ? '' : 's'}</summary>
                <ul>
                  {older.map((v) => {
                    const vroom = inReviewRoom(v) ? `/admin/review/${encodeURIComponent(p._id)}/${encodeURIComponent(v._key)}` : undefined
                    const vout = !vroom ? (needsVimeoPreview(v) ? watchLink(v) : (v.shareUrl ?? v.fileUrl)) : undefined
                    const label = <>{versionLabel(v)} · {v.openComments ? `${v.openComments} open` : (REVIEW_WORD[v.status] ?? v.status)}{v.date ? ` · ${fmtDate(v.date)}` : ''}</>
                    return (
                      <li key={v._key}>
                        <Dot tone={REVIEW_TONE[v.status] ?? 'quiet'} />
                        {vout ? <a className="text-link-plain" href={vout} target="_blank" rel="noopener noreferrer">{label}<span className="sr-only"> (opens in a new tab)</span></a> : <Link className="text-link-plain" href={vroom ?? finder(v)}>{label}</Link>}
                      </li>
                    )
                  })}
                </ul>
              </details>
            )}
          </li>
        )
      })}
    </ul>
    {!detail && add}
    </>
  )
}

/* ── Overview ────────────────────────────────────────────────────────── */

type LogEntry = NonNullable<OfficeProject['office']['log']>[number]

function Overview({ p, stage, si, t, log, lastContact, lib, base }: { p: OfficeProject; stage: string; si: number; t: string; log: LogEntry[]; lastContact?: LogEntry; lib: string; base: string }) {
  const contacts = p.client.contacts ?? []
  const main = contacts[0]
  const mainName = main?.name ?? 'the client'
  const total = p.quote?.signature?.total ?? p.quoteAmount
  const notes = p.office.notes ?? []
  const parts = moneyParts(p)
  const summary = moneySummary(p)
  const invoices = (p.office.invoices ?? []).filter((i) => i.status !== 'void' && i.status !== 'deleted')
  const latest = p.deliverables.filter((d) => isLatest(d, p.deliverables))
  const inStage = daysSince(p.office.stageChangedAt)

  const dates = [
    ...p.schedule.map((s) => ({ label: s.title + (s.location ? ` · ${s.location}` : ''), value: fmtRange(s.start, s.end), past: (s.end ?? s.start) < t, sort: s.start })),
    ...MILESTONE_LIST.filter((m) => p.milestones[m.key]).map((m) => ({
      label: m.label,
      value: fmtDate(p.milestones[m.key]),
      past: si >= stageIndex(m.doneFrom),
      sort: p.milestones[m.key]!,
    })),
  ].sort((a, b) => a.sort.localeCompare(b.sort))
  const coming = dates.filter((d) => !d.past).slice(0, 5)
  const away = (iso: string) => {
    const n = daysBetween(t, iso.slice(0, 10))
    return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n > 0 ? `in ${n} days` : `${-n} days ago`
  }

  // The sign-off trail: each thing the client signs, pays or approves, done or still waiting.
  type Sign = { key: string; text: string; done?: string; wait?: string; hot?: boolean }
  const trail: Sign[] = []
  if (p.quote) trail.push({ key: 'quote', text: 'Quote accepted', done: p.quote.signature ? fmtDate(p.quote.signature.at) : undefined, wait: p.quote.sharedAt || p.quote.lastSentAt ? `Waiting on ${mainName}` : 'Not sent yet' })
  for (const i of invoices) {
    const label = i.kind === 'deposit' ? 'Deposit paid' : i.kind === 'final' ? 'Final invoice paid' : `Invoice ${i.number ?? ''} paid`.replace('  ', ' ')
    trail.push({ key: `inv-${i._key}`, text: label, done: i.status === 'paid' ? (i.syncedAt ? fmtDate(i.syncedAt) : 'Paid') : undefined, wait: i.status === 'draft' ? 'Not sent yet' : `Waiting on ${mainName}${i.status === 'overdue' ? ' · overdue' : ''}`, hot: i.status === 'overdue' })
  }
  for (const d of latest.filter((d) => d.status !== 'in-progress')) {
    const ok = d.status === 'approved'
    const at = [...(d.feedback ?? [])].reverse().find((f) => f.action === 'approve')?.at
    trail.push({ key: `cut-${d._key}`, text: `${d.title} · ${versionLabel(d)} approved`, done: ok ? (at ? fmtDate(at) : 'Approved') : undefined, wait: d.status === 'changes-requested' ? 'Notes in · on you' : `Waiting on ${mainName}`, hot: d.status === 'changes-requested' })
  }
  const stillOpen = trail.filter((x) => !x.done).length

  // What each side owes right now.
  const onYou = [
    ...latest.filter((d) => d.status === 'changes-requested').map((d) => ({ key: `n-${d._key}`, text: `Notes in on ${d.title}`, href: `${base}?tab=review` })),
    ...invoices.filter((i) => i.status === 'draft').map((i) => ({ key: `d-${i._key}`, text: `Send the ${i.kind} invoice${i.number ? ` ${i.number}` : ''}`, href: `${base}?tab=money` })),
    ...(p.quote && !p.quote.sharedAt && !p.quote.lastSentAt && !p.quote.signature ? [{ key: 'q', text: 'Send the quote', href: `${base}?tab=documents` }] : []),
  ]
  const onThem = [
    ...latest.filter((d) => d.status === 'awaiting-feedback').map((d) => ({ key: `r-${d._key}`, text: `Review ${d.title}`, sub: d.notifiedAt ? `Sent ${fmtDate(d.notifiedAt)}` : undefined, href: `${base}?tab=review` })),
    ...invoices.filter((i) => ['sent', 'viewed', 'unpaid', 'overdue', 'partially_paid'].includes(i.status ?? '')).map((i) => ({ key: `p-${i._key}`, text: `Pay the ${i.kind} invoice${i.number ? ` ${i.number}` : ''}`, sub: `${cad(i.outstanding ?? i.amount)}${i.status === 'overdue' ? ' · overdue' : ''}`, href: `${base}?tab=money` })),
    ...(p.quote && (p.quote.sharedAt || p.quote.lastSentAt) && !p.quote.signature ? [{ key: 'q', text: 'Sign the quote', sub: p.quote.viewedAt ? `Opened ${fmtDate(p.quote.viewedAt)}` : 'Not opened yet', href: `${base}?tab=documents` }] : []),
    ...((p.office.todos ?? []).filter((x) => !x.done).length ? [{ key: 'todo', text: `${(p.office.todos ?? []).filter((x) => !x.done).length} to-dos open`, sub: 'Either of you can tick them off', href: `${base}?tab=todo` }] : []),
  ]

  const shoots = p.schedule.filter((s) => s.kind === 'shoot')

  // Everything that happened, newest first: your log and what the client did in the portal.
  const entries: LeadLogEntry[] = [
    ...log.map((l) => ({ key: l._key, at: l.at, time: l.day ? undefined : clock(l.at), text: l.text, source: 'Back office' })),
    ...p.activity.map((a) => ({ key: `p-${a._key}`, at: a.at, time: clock(a.at), text: a.text, source: 'Client portal' })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((e) => ({ key: e.key, date: day(e.at), time: e.time, text: e.text, source: e.source }))

  const box = (label: string, value: React.ReactNode) => (
    <div className="ov-box"><dt>{label}</dt><dd>{value}</dd></div>
  )

  return (
    <>
      {(p.deliverables.length > 0 || si >= stageIndex('shoot')) && (
        <section className="sa-section" aria-labelledby="h-cuts">
          <h2 id="h-cuts" className="sa-h2">Cuts</h2>
          <Cuts p={p} lib={lib} />
        </section>
      )}

      <div className="ov-split">
        <div className="ov-main">
          <StageLeft stage={stage} />

          <section className="ov-block" aria-labelledby="ov-coming-h">
            <h2 id="ov-coming-h" className="ov-h">Coming up</h2>
            {coming.length ? (
              <ul className="ov-rows">
                {coming.map((d, i) => (
                  <li key={i}><span>{d.label}</span><span className={i === 0 ? 'ov-hot' : 'muted'}>{d.value} · {away(d.sort)}</span></li>
                ))}
              </ul>
            ) : (
              <p className="small muted m0">No dates coming up. Add the shoot day and delivery due in the editor.</p>
            )}
          </section>

          <section className="ov-block" aria-labelledby="ov-trail-h">
            <div className="ov-head">
              <h2 id="ov-trail-h" className="ov-h">Sign-off trail</h2>
              {trail.length > 0 && <span className={`small${stillOpen ? ' ov-hot' : ' muted'}`}>{stillOpen ? `${stillOpen} still open` : 'All signed off'}</span>}
            </div>
            {trail.length ? (
              <ul className="ov-rows ov-trail">
                {trail.map((x) => (
                  <li key={x.key} className={x.done ? 'is-done' : ''}>
                    <span><span className="ov-mark" aria-hidden="true">{x.done ? '✓' : '○'}</span>{x.text}</span>
                    {x.done ? <span className="small muted">{x.done}</span> : <span className={`sa-chip${x.hot ? (x.wait?.endsWith('overdue') ? ' is-bad' : ' is-hot') : ''}`}>{x.wait}</span>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="small muted m0">Nothing to sign, pay or approve yet. The quote, invoices and cuts show here as they go out.</p>
            )}
          </section>

          <section className="ov-block" aria-labelledby="ov-people-h">
            <div className="ov-head">
              <h2 id="ov-people-h" className="ov-h">People on this project</h2>
              {contacts.length > 0 && <span className="small muted">The main contact gets the emails first.</span>}
            </div>
            {contacts.length || (p.crew ?? []).length ? (
              <ul className="ov-people">
                {contacts.map((c, i) => (
                  <li key={c._key}>
                    <span>{i === 0 && <span className="sa-chip ov-tag">Main contact</span>}<strong>{c.name}</strong>{c.role && <span className="muted"> · {c.role}</span>}</span>
                    <span className="small muted">{c.email ? <a className="text-link-plain" href={`mailto:${c.email}`}>{c.email}</a> : 'No email'}{c.getsEmails === false ? ' · no portal emails' : ''}</span>
                  </li>
                ))}
                {(p.crew ?? []).map((c) => (
                  <li key={c._key}><span><span className="sa-chip ov-tag">Crew</span><strong>{c.name}</strong>{c.role && <span className="muted"> · {c.role}</span>}</span></li>
                ))}
              </ul>
            ) : (
              <p className="small muted m0">No contacts on this client yet.</p>
            )}
          </section>

          <div className="ov-waits">
            <section className="ov-wait" aria-labelledby="ov-you-h">
              <div className="ov-head"><h2 id="ov-you-h" className="ov-h ov-h-plain">Waiting on you</h2><span className="ov-count">{onYou.length}</span></div>
              {onYou.length ? (
                <ul className="ov-wait-list">{onYou.map((x) => <li key={x.key}><Link className="text-link-plain" href={x.href} scroll={false}>{x.text} <span aria-hidden="true">→</span></Link></li>)}</ul>
              ) : <p className="small muted m0">You’re clear. Nothing on your plate here.</p>}
            </section>
            <section className="ov-wait" aria-labelledby="ov-them-h">
              <div className="ov-head"><h2 id="ov-them-h" className="ov-h ov-h-plain">Waiting on them</h2><span className="ov-count">{onThem.length}</span></div>
              {onThem.length ? (
                <ul className="ov-wait-list">{onThem.map((x) => <li key={x.key}><Link className="text-link-plain" href={x.href} scroll={false}>{x.text} <span aria-hidden="true">→</span></Link>{x.sub && <span className="small muted"> · {x.sub}</span>}</li>)}</ul>
              ) : <p className="small muted m0">Nothing out with them.</p>}
            </section>
          </div>
        </div>

        <aside className="ov-side" aria-label="Details">
          <section className="ov-block" aria-labelledby="ov-details-h">
            <div className="ov-head">
              <h2 id="ov-details-h" className="ov-h">Details</h2>
              <a className="text-link small" href={studioHref(p._id)} target="_blank" rel="noopener noreferrer">Edit ↗<span className="sr-only"> details in the editor (opens in a new tab)</span></a>
            </div>
            <dl className="ov-grid">
              {box('Client', p.client._id ? <Link className="text-link-plain" href={`/admin/clients/${p.client._id}`}>{p.client.organizationName} ›</Link> : p.client.organizationName)}
              {p.projectType === 'retainer'
                ? box('Monthly fee', p.retainer?.monthlyFee ? cad(p.retainer.monthlyFee) : 'Not set')
                : box('Value', total ? cad(total) : <span className="muted">No quote total yet</span>)}
              {box('Type', PROJECT_TYPES.find((x) => x.value === p.projectType)?.title ?? 'Not set')}
              {box('Billing contact', p.client.billingEmail ?? main?.email ?? <span className="muted">None yet</span>)}
              {box('Started', p.startDate ? fmtDate(p.startDate) : <span className="muted">No start date</span>)}
              {box(`In ${stage}`, inStage == null ? 'Not recorded' : `${inStage} day${inStage === 1 ? '' : 's'}`)}
              {box('Region', REGIONS.find((r) => r.value === p.region)?.title ?? 'Not set')}
              {box('Last contact', <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><Signal days={lastContact ? Math.max(0, Math.floor((Date.now() - Date.parse(lastContact.at)) / 86_400_000)) : null} showText={false} />{lastContact ? day(lastContact.at) : 'None logged'}</span>)}
            </dl>
            <div className="ov-paid">
              <span className="small">Paid</span>
              {p.projectType === 'retainer' ? (
                <span className="small muted">{p.retainer?.monthlyFee ? `${cad(p.retainer.monthlyFee)} a month` : 'Monthly fee not set'}</span>
              ) : parts ? (
                <><SplitBar parts={parts} legend={false} /><span className="small muted">{cad(parts[0].value)} of {cad(total!)} · <Link className="text-link" href={`${base}?tab=money`} scroll={false}>Money</Link></span></>
              ) : (
                <span className="small muted">{summary ?? 'No quote total yet'}</span>
              )}
            </div>
            <CameInField projectId={p._id} value={p.office.lead?.cameIn} />
          </section>

          <section className="ov-block" aria-labelledby="ov-dates-h">
            <h2 id="ov-dates-h" className="ov-h">Dates and notes</h2>
            <dl className="ov-grid">
              {box('Shoot date', shoots.length ? shoots.map((s) => fmtRange(s.start, s.end)).join(', ') : <span className="muted">Not set</span>)}
              {box('Delivery due', p.milestones.deliveryDue ? fmtDate(p.milestones.deliveryDue) : <span className="muted">Not set</span>)}
            </dl>
            <div className="row-wrap">
              <SyncButton projectId={p._id} />
              {p.office.ticktickProjectId && (
                <a className="text-link small" href={`https://ticktick.com/webapp/#p/${p.office.ticktickProjectId}/tasks`} target="_blank" rel="noopener noreferrer">
                  TickTick · {(p.office.tasks ?? []).length} tasks<span className="sr-only"> (opens in a new tab)</span>
                </a>
              )}
              <HelpTip label="About dates and syncing">Dates are set in the editor. Changing one moves its calendar event and TickTick tasks within 10 minutes.</HelpTip>
            </div>
            <NoteForm projectId={p._id} />
            {notes.length > 0 && (
              <ul className="a-feed ld-feed">
                {notes.map((n) => (
                  <li key={n._key}>
                    <span className="a-note">{n.text}</span>
                    <span className="muted small ld-when">{day(n.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {p.driveFolderId && (
            <p className="small m0"><a className="text-link" href={`https://drive.google.com/drive/folders/${p.driveFolderId}`} target="_blank" rel="noopener noreferrer">Drive folder ↗<span className="sr-only"> (opens in a new tab)</span></a></p>
          )}
        </aside>
      </div>

      <PhoneFold id="details" folded className="sa-fold sa-details" summary={<span className="sa-fold-link">Activity</span>}>
        <LeadActivity projectId={p._id} today={t} entries={entries} />
      </PhoneFold>
    </>
  )
}

/* ── Emails ──────────────────────────────────────────────────────────── */

const KIND_ICON: Record<string, string> = { Email: '✉', 'Quote email': '▤', 'Review email': '▶', 'Payment request': '$', Delivery: '↓' }

function Emails({ p, replies, mailProblem }: { p: OfficeProject; replies: MailMessage[]; mailProblem: boolean }) {
  type Row = ReturnType<typeof sentToClient>[number] & { reply?: boolean; track?: 'opened' | 'waiting' | 'bounced' }
  const tracks = new Map((p.office.emails ?? []).map((e) => [`e-${e._key}`, emailTrack(e, (iso) => `${day(iso)} at ${clock(iso)}`)?.tone]))
  const rows: Row[] = [
    ...sentToClient(p).map((r) => ({ ...r, track: tracks.get(r.key) as Row['track'] })),
    ...replies.map((m) => ({ key: `r-${m.id}`, at: m.at, kind: 'Reply', text: m.subject || '(no subject)', status: `From ${m.from.name || m.from.email}${m.unread ? ' · unread' : ''}`, reply: true, body: m.body.kind === 'text' ? m.body.main : m.body.main.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() })),
  ].sort((a, b) => b.at.localeCompare(a.at))
  const sent = rows.filter((r) => !r.reply)
  const opened = sent.filter((r) => r.track === 'opened').length
  const tracked = sent.filter((r) => r.track).length
  return (
    <section className="p-card pj-narrow" aria-labelledby="h-emails">
      <div className="a-card-head">
        <h2 id="h-emails" className="a-h2">Emails on this project</h2>
        {(p.office.emails ?? []).some((e) => e.resendId) && <HelpTip label="About “Opened”">{OPEN_TRACKING_NOTE}</HelpTip>}
        <span className="em-actions">
          <Link className="btn btn-secondary btn-sm" href="?tab=emails&fresh=1" scroll={false}>Check for replies</Link>
          {p.client._id && <Link className="text-link small" href={`/admin/emails?client=${encodeURIComponent(p.client._id)}`}>Open the full conversation</Link>}
        </span>
      </div>
      <p className="sa-chips m0">
        <span className="sa-chip">{sent.length} sent</span>
        <span className={`sa-chip${replies.length ? ' is-good' : ''}`}>{replies.length} {replies.length === 1 ? 'reply' : 'replies'}</span>
        {tracked > 0 && <span className={`sa-chip${opened ? ' is-good' : ''}`}>{opened} of {tracked} tracked opened</span>}
        {mailProblem && <span className="sa-chip is-bad">Couldn’t read Gmail just now</span>}
      </p>
      {rows.length ? (
        <ul className="sa-feed em-feed">
          {rows.map((r) => (
            <li key={r.key} className={r.reply ? 'is-reply' : undefined}>
              <span className="sa-icon" aria-hidden="true" title={r.kind}>{r.reply ? '↩' : (KIND_ICON[r.kind] ?? '✉')}</span>
              <span className="sa-feed-text">
                <span className="sr-only">{r.kind}: </span>
                <strong>{r.text}</strong>
                {r.status && <span className={`sa-need-sub${r.track === 'opened' ? ' em-opened' : r.track === 'bounced' ? ' em-bounced' : ''}`}>{r.status}</span>}
                {r.body && (
                  <details className="lb-email-text">
                    <summary className="small">Show the email</summary>
                    <pre>{r.body}</pre>
                  </details>
                )}
              </span>
              <span className="sa-chip">{day(r.at)} · {clock(r.at)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="sa-muted small a-empty">None yet</p>
      )}
    </section>
  )
}

/* ── Money ───────────────────────────────────────────────────────────── */

function Money({ p, si, zohoOrg, children }: { p: OfficeProject; si: number; zohoOrg?: string; children: React.ReactNode }) {
  const invoices = p.office.invoices ?? []
  const deposit = invoices.find((i) => i.kind === 'deposit')
  const final = invoices.find((i) => i.kind === 'final' || i.kind === 'retainer')
  const parts = moneyParts(p)
  const summary = moneySummary(p)
  const partly = invoices.filter((i) => i.status === 'partially_paid').length
  return (
    <div className="stack ap-gap-4">
      <section className="sa-card" aria-label="Paid so far">
        {parts ? <SplitBar parts={parts} /> : <p className="sa-muted small m0">{summary ?? 'No quote total or invoices yet'}</p>}
        <span className="sa-chips">
          <span className="sa-chip">Before GST</span>
          <span className="sa-chip">{p.client.noGst ? 'No GST for this client' : 'GST added on invoices'}</span>
          {partly > 0 && <span className="sa-chip is-hot">{partly} partly paid, not counted</span>}
        </span>
      </section>
      <div className="a-split">
        <div className="stack a-col">
          <section className="p-card" aria-labelledby="h-money">
            <div className="a-card-head">
              <h2 id="h-money" className="a-h2">Quote and invoices</h2>
              <HelpTip label="About quote and invoices">
                From the quote total and the invoices on record in Zoho Books. The final invoice is drafted when you move the project to Final delivery.
              </HelpTip>
            </div>
            <dl className="key-dates">
              {p.projectType === 'retainer' ? (
                <div><dt>Monthly fee</dt><dd>{p.retainer?.monthlyFee ? cad(p.retainer.monthlyFee) : '—'}</dd></div>
              ) : (
                <div><dt>Quote</dt><dd>{p.quoteAmount ? cad(p.quoteAmount) : '—'}</dd></div>
              )}
              {p.projectType !== 'retainer' && (
                <div>
                  <dt>Deposit</dt>
                  <dd>{p.depositAmount ? cad(p.depositAmount) : '—'}{deposit && ` · ${INVOICE_WORD[deposit.status ?? 'draft'] ?? deposit.status}`}</dd>
                </div>
              )}
              <div>
                <dt>{p.projectType === 'retainer' ? 'This month’s invoice' : 'Final invoice'}</dt>
                <dd className={!final && si >= stageIndex('delivered') ? 'a-accent' : undefined}>{final ? `${cad(final.amount)} · ${INVOICE_WORD[final.status ?? 'draft'] ?? final.status}` : 'Not created'}</dd>
              </div>
            </dl>
            {invoices.length > 0 && (
              <ul className="a-links">
                {invoices.map((i) => (
                  <li key={i._key}>
                    <a href={zohoOrg ? invoiceUrl(zohoOrg, i.id) : 'https://books.zohocloud.ca'} target="_blank" rel="noopener noreferrer">
                      <span className="stack"><strong>Invoice {i.number ?? i.id}</strong><span className="muted small">{i.kind === 'deposit' ? 'Deposit' : i.kind === 'retainer' ? 'Retainer' : 'Balance'} · {cad(i.amount)} · <span className={i.status === 'paid' ? 'mx-good' : i.status === 'overdue' ? 'mx-bad' : undefined}>{INVOICE_WORD[i.status ?? 'draft'] ?? i.status}</span></span></span>
                      <span aria-hidden="true">↗</span>
                      <span className="sr-only">(opens Zoho Books)</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
            <p className="small m0">
              <Link className="text-link" href={`/admin/projects/${encodeURIComponent(p._id)}?tab=documents`} scroll={false}>Edit the quote total and deposit</Link>
            </p>
          </section>
        </div>
        <div className="stack a-col a-aside pj-pay">{children}</div>
      </div>
    </div>
  )
}

/* ── Portal ────────────────────────────────────────────────── */

function Portal({ p, si, lib, viewAs, clientPath, preBooking, galleries, to }: { p: OfficeProject; si: number; lib: string; viewAs?: string; clientPath: string; preBooking: boolean; galleries: GallerySummary[]; to: string }) {
  const base = `/admin/projects/${encodeURIComponent(p._id)}`
  const round = si >= stageIndex('delivered') ? 3 : si >= stageIndex('finalcut') ? 2 : si >= stageIndex('roughcut') ? 1 : 0
  const finder = (d: OfficeProject['deliverables'][number]) => `${lib}/${versionPath(d).map(encodeURIComponent).join('/')}`
  const open = p.deliverables.filter((d) => d.status !== 'approved').length

  const notes = p.deliverables
    .flatMap((d) => (d.feedback ?? []).map((f) => ({ key: `${d._key}-${f._key}`, at: f.at, who: f.who, action: f.action, note: f.note, title: d.title, label: versionLabel(d), href: finder(d) })))
    .sort((a, b) => b.at.localeCompare(a.at))

  const links = [
    p.driveFolderId && { name: 'Drive folder', detail: `${p.client.organizationName} / ${p.title}`, href: `https://drive.google.com/drive/folders/${p.driveFolderId}` },
    p.office.ticktickProjectId && { name: 'TickTick list', detail: `${(p.office.tasks ?? []).length} tasks`, href: `https://ticktick.com/webapp/#p/${p.office.ticktickProjectId}/tasks` },
    p.quoteUrl && { name: 'Quote', detail: 'The quote file', href: p.quoteUrl },
    p.slug && !preBooking && { name: 'Client portal page', detail: 'What the client sees', href: `/portal/${p.slug}` },
    ...(p.links ?? []).filter((l) => l.url).map((l) => ({ name: l.title || l.url!, detail: l.note || 'On the client’s project page', href: l.url! })),
  ].filter((x): x is { name: string; detail: string; href: string } => Boolean(x))

  // What the client can reach right now: a chip, with the reason one press away.
  const visible = preBooking
    ? { chip: p.quote?.sharedAt ? 'Quote only' : 'Hidden', tone: 'wait' as const, why: p.quote?.sharedAt ? 'Hidden from the client until Onboarding. For now they only see the quote you sent.' : 'Hidden from the client. Nothing shows in their portal until a quote is sent or the project reaches Onboarding.' }
    : p.slug
      ? { chip: 'Visible to the client', tone: 'done' as const, why: 'The client sees this project in their portal. The link asks them to sign in with their email first.' }
      : { chip: 'No portal address', tone: 'accent' as const, why: 'No portal address (slug) yet, so the client can’t open this project. Add one with More → Edit details in the editor.' }

  const rounds = [
    { n: 1, title: 'Rough cut · major feedback', due: p.milestones.round1Due },
    { n: 2, title: 'Final cut · minor changes', due: p.milestones.round2Due },
  ]

  return (
    <div className="a-split">
      <div className="stack a-col">
        <section className="p-card" aria-labelledby="h-review">
          <div className="a-card-head">
            <h2 id="h-review" className="a-h2">For review</h2>
            {p.deliverables.length > 0 && <span className="sa-chip">{open} open</span>}
          </div>
          <ReviewEmail
            projectId={p._id}
            to={to}
            items={p.deliverables
              .filter((d) => d.status === 'awaiting-feedback' && isLatest(d, p.deliverables))
              .map((d) => ({ key: d._key, title: d.title, version: d.version || 1, emailed: !d.dontEmail && d.notifiedVersion === (d.version || 1) }))}
          />
          <Cuts p={p} lib={lib} detail />

          <div className="pj-sub">
            <span className="a-round-label">Revisions</span>
            <ol className="sa-rounds" aria-label={`Revisions: ${round > 2 ? 'both rounds done' : round === 0 ? 'not started' : `round ${round} of 2`}`}>
              {rounds.map((r) => (
                <li key={r.n} className={round > r.n ? 'is-done' : round === r.n ? 'is-current' : ''}>
                  <span className="sa-stage-bar" aria-hidden="true" />
                  <strong>Round {r.n}<span className="sr-only">{round > r.n ? ' (done)' : round === r.n ? ' (now)' : ' (later)'}</span></strong>
                  <span className="sa-muted small">{r.title}</span>
                  <span className={`sa-chip${r.due && round === r.n ? ' is-hot' : ''}`}>{r.due ? `Due ${fmtDate(r.due)}` : 'No due date'}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {notes.length > 0 && (
          <section className="p-card" aria-labelledby="h-client-notes">
            <div className="a-card-head">
              <h2 id="h-client-notes" className="a-h2">Client notes</h2>
              <span className="sa-chip">{notes.length}</span>
            </div>
            <ul className="a-notes">
              {notes.map((n) => (
                <li key={n.key} className={`fb-${n.action}`}>
                  <p className="fb-meta">
                    <strong>{n.who ?? 'Client'}</strong> {n.action === 'approve' ? 'approved' : 'asked for changes to'}{' '}
                    <Link className="text-link" href={n.href}>{n.title} · {n.label}</Link> · {fmtDate(n.at)}
                  </p>
                  {n.note && <p className="fb-note">{n.note}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Files live on the Files tab now; photo galleries are linked here so they're one click from the project. */}
        <section className="p-card" aria-labelledby="h-galleries">
          <div className="a-card-head">
            <h2 id="h-galleries" className="a-h2">Galleries</h2>
            <span className="sa-count">{galleries.length}</span>
          </div>
          {galleries.length ? (
            <ul className="a-rows">
              {galleries.map((g) => (
                <li key={g._id}>
                  <Link className="a-row-main" href={`/admin/galleries/${encodeURIComponent(g._id)}`}>
                    <strong>{g.title}</strong>
                    <span className="muted small">{g.count} {g.count === 1 ? 'photo' : 'photos'}</span>
                  </Link>
                  <span className="a-row-side"><span className="muted small">{g.status === 'live' ? 'Live' : g.status === 'draft' ? 'Draft' : g.status}</span></span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="sa-muted small a-empty">No gallery for this project yet. <Link className="text-link" href="/admin/galleries">Start one on Galleries</Link>.</p>
          )}
          <p className="small m0"><Link className="text-link" href={`${base}?tab=files`}>Files for this project are on the Files tab</Link></p>
        </section>
      </div>

      <aside className="stack a-col a-aside" aria-label="The client’s page and links">
        <section className="p-card" aria-labelledby="h-client-page">
          <div className="a-card-head">
            <h2 id="h-client-page" className="a-h2">Client’s page</h2>
            <HelpTip label="About the client’s page">{visible.why}</HelpTip>
          </div>
          <p className="sa-chips m0"><span className="sa-chip sa-chip-lg"><Dot tone={visible.tone} /> {visible.chip}</span></p>
          <div className="row-wrap">
            {viewAs && <a className="btn sa-copper btn-sm" href={viewAs} target="_blank" rel="noopener noreferrer">View as the client<span className="sr-only"> (opens their portal in a new tab)</span></a>}
            {p.slug && clientPath !== '/portal' && <CopyButton text={`${SITE_URL}${clientPath}`} label="Copy the portal link" />}
          </div>
        </section>

        <section className="p-card" aria-labelledby="h-links">
          <h2 id="h-links" className="a-h2">Links</h2>
          {links.length ? (
            <ul className="a-links">
              {links.map((l) => (
                <li key={l.name + l.href}>
                  <a href={l.href} target="_blank" rel="noopener noreferrer">
                    <span className="stack"><strong>{l.name}</strong><span className="muted small">{l.detail}</span></span>
                    <span aria-hidden="true">↗</span>
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="sa-muted small a-empty">None yet</p>
          )}
        </section>
      </aside>
    </div>
  )
}
