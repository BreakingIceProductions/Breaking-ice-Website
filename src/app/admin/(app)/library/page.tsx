import '../../../css/admin-pages.css'
import '../../../css/admin-simple-a.css'
import '../../../css/admin-simple-b.css'
import '../../../css/admin-simple-d.css'
import { HelpTip } from '@/admin/ui/help-tip'
import { MiniIcon } from '@/admin/ui/viz-d'
import Link from 'next/link'
import { PendingLink } from '@/admin/ui/pending-link'
import { requireAdmin } from '@/admin/auth'
import { adminSampleMode } from '@/admin/config'
import { listProjects } from '@/admin/data'
import { emailCatalog } from '@/admin/email-catalog'
import { getEmailTemplates, sampleTemplateVars } from '@/admin/email-templates'
import { fillTemplate } from '@/admin/email-templates-shared'
import { requestRow, sendProjects, signCounts } from '@/admin/sign-rows'
import { TemplatePanel, WordingChip } from '@/admin/ui/doc-library'
import { EmailTemplates } from '@/admin/ui/email'
import { RequestTable } from '@/admin/ui/sign-requests'
import { messageEmail } from '@/portal/email'
import { DOC_GROUPS, KIND, type SignRequest } from '@/portal/sign-docs'
import { listRequests, listTemplates, memoryMode } from '@/portal/sign-store'

export const metadata = { title: 'Library' }

const TABS = [
  { key: 'documents', label: 'Documents' },
  { key: 'emails', label: 'Email wording' },
  { key: 'out', label: 'Out and signed' },
] as const
type Tab = (typeof TABS)[number]['key']

const FILTERS = [
  { key: 'needs', label: 'Needs you' },
  { key: 'out', label: 'Out for signature' },
  { key: 'signed', label: 'Signed' },
  { key: 'all', label: 'Everything' },
] as const
type Filter = (typeof FILTERS)[number]['key']

/** Out a week or more and not signed: worth a nudge, or withdrawing. */
const STALE_DAYS = 7
const needsYou = (r: SignRequest, now: number) => (r.status === 'out' || r.status === 'viewed') && now - Date.parse(r.createdAt) >= STALE_DAYS * 86_400_000

type Props = { searchParams: Promise<{ tab?: string; doc?: string; show?: string; set?: string }> }

/** Documents to sign (templates), the emails clients get, and everything sent for signing. */
export default async function Library({ searchParams }: Props) {
  const admin = await requireAdmin()
  const sp = await searchParams
  // "Client emails" and "Email templates" are one tab now; the old ?tab=templates address opens its second half.
  const asked = sp.tab === 'templates' ? 'emails' : sp.tab
  const tab: Tab = TABS.find((t) => t.key === asked)?.key ?? 'documents'
  const set: 'auto' | 'button' = sp.tab === 'templates' || sp.set === 'button' ? 'button' : 'auto'

  return (
    <div className="a-page">
      <header className="a-head">
        <h1 className="a-h1 sa-h1">Library</h1>
      </header>
      {/* Sample mode already says so in the banner above; this is only for a live site whose document store isn't set up. */}
      {memoryMode() && !adminSampleMode() && <p className="a-sample m0" role="status">Document signing isn’t set up on this site yet, so changes here aren’t kept and no emails go out.</p>}

      <nav className="pj-tabs" aria-label="Library sections">
        {TABS.map((t) => (
          <PendingLink key={t.key} href={t.key === 'documents' ? '/admin/library' : `/admin/library?tab=${t.key}`} scroll={false} aria-current={tab === t.key ? 'page' : undefined}>{t.label}</PendingLink>
        ))}
      </nav>

      {tab === 'documents' && <Documents doc={sp.doc} readOnly={Boolean(admin.viewOnly)} sample={Boolean(admin.sample)} />}
      {tab === 'emails' && (
        <div className="stack ap-gap-4">
          <nav className="a-switch" aria-label="Which emails">
            <PendingLink href="/admin/library?tab=emails" scroll={false} aria-current={set === 'auto' ? 'page' : undefined}>What the portal sends</PendingLink>
            <PendingLink href="/admin/library?tab=emails&set=button" scroll={false} aria-current={set === 'button' ? 'page' : undefined}>Email button templates</PendingLink>
          </nav>
          {set === 'auto' ? <Emails /> : <Templates readOnly={Boolean(admin.viewOnly)} sample={Boolean(admin.sample)} />}
        </div>
      )}
      {tab === 'out' && <OutAndSigned show={sp.show} />}
    </div>
  )
}

async function Documents({ doc, readOnly, sample }: { doc?: string; readOnly: boolean; sample: boolean }) {
  const [templates, projects] = await Promise.all([listTemplates(), listProjects()])
  const ordered = DOC_GROUPS.flatMap((g) => templates.filter((t) => KIND[t.kind]?.group === g.key))
  const current = ordered.find((t) => t.kind === doc) ?? ordered[0]
  return (
    <div className="lb-split">
      <nav className="lb-list" aria-label="Documents">
        {DOC_GROUPS.map((g) => (
          <div key={g.key} className="lb-group">
            <h2 className="a-round-label" id={`lb-g-${g.key}`}>{g.label}</h2>
            <ul aria-labelledby={`lb-g-${g.key}`}>
              {ordered
                .filter((t) => KIND[t.kind].group === g.key)
                .map((t) => (
                  <li key={t._id}>
                    <Link href={`/admin/library?doc=${t.kind}`} scroll={false} aria-current={t._id === current?._id ? 'page' : undefined}>
                      <span>{t.title}</span>
                      <WordingChip t={t} />
                    </Link>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </nav>
      {current ? <TemplatePanel key={current._id} template={current} projects={sendProjects(projects)} readOnly={readOnly} sample={sample} /> : <p className="muted">No documents.</p>}
    </div>
  )
}

/** Emails that only go when you press a button; every other one goes by itself. */
const MANUAL = new Set(['review-batch', 'quote', 'quote-again', 'to-sign-client', 'to-sign-person'])

async function Emails() {
  const emails = await emailCatalog()
  return (
    <div className="stack ap-gap-4">
      <p className="sd-legend m0">
        <span className="sd-trigger sd-trigger-auto"><MiniIcon kind="auto" />Auto</span>
        <span className="sd-trigger"><MiniIcon kind="manual" />You press Send</span>
        <HelpTip label="About client emails">Every email the portal sends to clients and signers, drawn from the real templates with made-up details. Read only: nothing here sends.</HelpTip>
      </p>
      <ul className="lb-emails">
        {emails.map((e) => {
          const manual = MANUAL.has(e.key)
          return (
            <li key={e.key}>
              <details className="p-card lb-email sd-email">
                <summary>
                  <span className={`sd-trigger-icon${manual ? '' : ' sd-trigger-auto'}`} title={e.when}>
                    <MiniIcon kind={manual ? 'manual' : 'auto'} />
                    <span className="sr-only">{manual ? 'You press Send' : 'Sent automatically'}</span>
                  </span>
                  <span className="stack ap-tight ap-minw0">
                    <strong>{e.name}</strong>
                    <span className="small muted sd-ellipsis">{e.subject}</span>
                  </span>
                </summary>
                <p className="sd-when m0"><span className="sd-when-label">{manual ? 'You press Send' : 'Auto'}</span> {e.when}</p>
                <p className="small m0">Subject: {e.subject}</p>
                <iframe className="lb-email-frame" title={`Preview of the “${e.name}” email`} srcDoc={e.html} sandbox="" loading="lazy" />
                <details className="lb-email-text">
                  <summary className="small">Plain-text version</summary>
                  <pre>{e.text}</pre>
                </details>
              </details>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** The Email button's templates, with previews built here so they show straight away (and for view-only sign-ins). */
async function Templates({ readOnly, sample }: { readOnly: boolean; sample: boolean }) {
  const [{ templates, saved }, vars] = await Promise.all([getEmailTemplates(), sampleTemplateVars()])
  const previews = Object.fromEntries(templates.map((t) => [t._key, messageEmail({ subject: fillTemplate(t.subject, vars), body: fillTemplate(t.body, vars) }).html]))
  return <EmailTemplates templates={templates} saved={saved} previews={previews} sampleVars={vars} readOnly={readOnly} sample={sample} />
}

async function OutAndSigned({ show }: { show?: string }) {
  const [all, projects] = await Promise.all([listRequests(), listProjects()])
  const now = Date.now()
  const filter: Filter = FILTERS.find((f) => f.key === show)?.key ?? 'needs'
  const pick: Record<Filter, (r: SignRequest) => boolean> = {
    needs: (r) => needsYou(r, now),
    out: (r) => r.status === 'out' || r.status === 'viewed',
    signed: (r) => r.status === 'signed',
    all: () => true,
  }
  const rows = all.filter(pick[filter])
  const known = new Set(projects.map((p) => p._id))
  const c = signCounts(all, now)
  const counts: Record<Filter, number> = { needs: all.filter(pick.needs).length, out: c.out.length, signed: all.filter(pick.signed).length, all: all.length }
  return (
    <div className="stack ap-gap-4">
      <div className="sd-switch-row">
      <nav className="a-switch" aria-label="Show">
        {FILTERS.map((f) => (
          <PendingLink key={f.key} href={`/admin/library?tab=out&show=${f.key}`} scroll={false} aria-current={filter === f.key ? 'page' : undefined}>
            {f.label} <span className="muted">{counts[f.key]}</span>
          </PendingLink>
        ))}
      </nav>
      <HelpTip label="About Needs you">Needs you: out {STALE_DAYS} days or more and still not signed. Email them again, or void it.</HelpTip>
      </div>
      <section className="p-card" aria-label={FILTERS.find((f) => f.key === filter)!.label}>
        {filter === 'needs' && !rows.length ? (
          <p className="sd-allclear m0" title={`Nothing out ${STALE_DAYS} days or more without a signature.`}><MiniIcon kind="check" />Nothing needs you<span className="sr-only">: everything out was sent in the last {STALE_DAYS} days</span></p>
        ) : (
          <RequestTable
            steps
            rows={rows.map((r) => requestRow(r, known))}
            empty={filter === 'signed' ? 'Nothing signed yet.' : 'Nothing sent for signing yet. Send a document from a project’s Documents tab or from the Library.'}
          />
        )}
      </section>
    </div>
  )
}
