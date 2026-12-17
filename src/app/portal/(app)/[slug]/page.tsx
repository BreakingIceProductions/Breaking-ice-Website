import Link from 'next/link'
import { notFound } from 'next/navigation'
import { galleriesForClients } from '@/galleries/store'
import { isExpired } from '@/galleries/types'
import { Suspense } from 'react'
import { requireAccess } from '@/portal/current'
import { getPortalSettings, producerFor } from '@/portal/data'
import { Delivery } from '@/portal/delivery'
import { DocumentsToSign } from '@/portal/documents-to-sign'
import { billingStatus, CLIENT_STAGES, clientStage } from '@/portal/library'
import { PaymentList } from '@/portal/payment-list'
import { PortalFiles } from '@/portal/portal-files'
import { PortalTodos } from '@/portal/todos'
import { getProject as officeProject } from '@/admin/data'
import { listRequests } from '@/portal/sign-store'
import { fmtDate, ProducerCard, StageBar } from '@/portal/ui'

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ pay?: string }> }

export async function generateMetadata({ params }: Props) {
  const { slug } = await params
  const { projects } = await requireAccess()
  return { title: projects.find((p) => p.slug === slug)?.title ?? 'Project' }
}

export default async function PortalProject({ params, searchParams }: Props) {
  const { slug } = await params
  const { pay: note } = await searchParams
  const { projects, session, clients, payments } = await requireAccess()
  const p = projects.find((x) => x.slug === slug)
  if (!p) notFound()
  const [ps, toSign, gals, office] = await Promise.all([
    getPortalSettings(),
    // Only the client's own documents: people's releases never show in a portal.
    listRequests({ projectId: p._id, clientIds: clients.map((c) => c._id) }).then((l) => l.filter((r) => r.audience === 'client')).catch(() => []),
    galleriesForClients(clients.map((c) => c._id)).then((l) => l.filter((g) => g.projectId === p._id && !isExpired(g))).catch(() => []),
    // The to-dos live with the back office's notes on the project; only their text and ticks come through.
    officeProject(p._id).then((o) => o?.office ?? null).catch(() => null),
  ])
  const todos = (office?.todos ?? []).map((t) => ({ _key: t._key, text: t.text, done: t.done }))
  // Only recaps Josh published; drafts stay in the back office.
  const recaps = (office?.recaps ?? []).filter((r) => r.published).map((r) => ({ _key: r._key, title: r.title, date: r.date, body: r.body }))
  const me = clients.flatMap((c) => c.contacts).find((c) => c.email?.toLowerCase() === session.email)
  const billing = billingStatus(p.billing)
  const dates = (p.keyDates ?? []).filter((k) => k.label).sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))
  // Invoice details stay on the server; the browser only gets the status above.
  // So do guest share links (the back office hands those out).
  const forBrowser = { ...p, billing: undefined, deliverables: p.deliverables?.map(({ share: _share, rooms: _rooms, commentsPending: _p, ...d }) => d) }

  return (
    <div className="wrap p-project">
      <header className="p-project-head">
        <div className="stack" style={{ gap: 'var(--space-2)', minWidth: 0 }}>
          {p.startDate && <span className="fd-kicker p-kicker">{p.startDate}</span>}
          <h1 className="h1">{p.title}</h1>
          {p.summary && <p className="body-lg muted" style={{ margin: 0, maxWidth: '62ch' }}>{p.summary}</p>}
        </div>
      </header>

      {p.status === 'delivered' && <Delivery project={forBrowser} demo={Boolean(session.demo)} />}

      <section id="overview" className="p-where p-anchor" aria-labelledby="where-h">
        <h2 id="where-h" className="p-label">Where we are</h2>
        <StageBar stage={clientStage(p.pipelineStage, p.status)} names={CLIENT_STAGES.map((s) => s.title)} />
      </section>

      <div className="p-cards">
        <DocumentsToSign requests={toSign} />
        <PortalTodos project={p.slug!} initial={todos} readOnly={Boolean(session.preview || session.guest)} />
        {recaps.length > 0 && (
          <section className="p-card" aria-labelledby="recaps-h">
            <h2 id="recaps-h" className="p-label">Call recaps</h2>
            <ul className="stack" style={{ gap: 'var(--space-3)', margin: 0, padding: 0, listStyle: 'none' }}>
              {recaps.map((r) => (
                <li key={r._key}>
                  <details>
                    <summary><strong>{r.title}</strong> <span className="muted small">· {new Date(`${r.date}T12:00:00`).toLocaleDateString('en-CA', { month: 'long', day: 'numeric' })}</span></summary>
                    <p style={{ whiteSpace: 'pre-wrap', margin: 'var(--space-2) 0 0' }}>{r.body}</p>
                  </details>
                </li>
              ))}
            </ul>
          </section>
        )}
        {gals.length > 0 && (
          <section className="p-card" aria-labelledby="photos-h">
            <h2 id="photos-h" className="p-label">Your photos</h2>
            <ul className="stack" style={{ gap: 'var(--space-2)', margin: 0, padding: 0, listStyle: 'none' }}>
              {gals.map((g) => (
                <li key={g._id}>
                  <Link className="btn btn-primary btn-sm" href={`/portal/galleries/${encodeURIComponent(g._id)}`}>Download your photos: {g.title}</Link>
                  <span className="muted small"> · {g.photos.length} photos</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {p.nextStep && (
          <section className="p-card" aria-labelledby="next-h">
            <h2 id="next-h" className="p-label">Next step</h2>
            <p style={{ margin: 0 }}>{p.nextStep}</p>
          </section>
        )}
        {dates.length > 0 && (
          <section className="p-card" aria-labelledby="dates-h">
            <h2 id="dates-h" className="p-label">Key dates</h2>
            <dl className="key-dates">
              {dates.map((k) => (
                <div key={k._key}><dt>{k.label}</dt><dd>{k.date ? fmtDate(k.date, { weekday: 'short', month: 'short', day: 'numeric' }) : 'To be set'}</dd></div>
              ))}
            </dl>
          </section>
        )}
        {/* Clients who pay in the portal see each payment; others see the invoice status. */}
        {payments.some((x) => x.projectId === p._id) ? (
          <PaymentList id="billing" payments={payments.filter((x) => x.projectId === p._id)} back={`/portal/${p.slug}`} note={note} />
        ) : billing && (
          <section id="billing" className="p-card p-anchor" aria-labelledby="bill-h">
            <h2 id="bill-h" className="p-label">Billing</h2>
            <p className={`billing billing-${billing.tone}`}><span className="billing-dot" aria-hidden="true" />{billing.label}</p>
          </section>
        )}
        <ProducerCard producer={producerFor(p, ps)} />
      </div>

      <section id="work" aria-labelledby="work-h" className="p-work p-anchor">
        <h2 id="work-h" className="h3">Your work</h2>
        <Suspense>
          <PortalFiles project={forBrowser} demo={Boolean(session.demo)} uploaderName={me?.name ?? ''} viewOnly={Boolean(session.preview)} />
        </Suspense>
      </section>
    </div>
  )
}
