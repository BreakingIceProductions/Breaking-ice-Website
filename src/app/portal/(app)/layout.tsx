import { Suspense } from 'react'
import { requireAccess } from '@/portal/current'
import { getPortalSettings, portalImage, producerFor } from '@/portal/data'
import { billingStatus, byStart, CLIENT_STAGES, clientCanOpen, clientStage } from '@/portal/library'
import { NotificationsMenu } from '@/portal/notifications-menu'
import { notificationsFor } from '@/portal/notifications'
import { PortalSidebar, type NavProject } from '@/portal/sidebar'
import { PortalFooter, PortalHeader } from '@/portal/ui'
import { ChatWidget } from '@/portal/chat-widget'
import { countGalleriesForClients } from '@/galleries/store'
import { campaignsFor } from '@/campaigns/data'

export const dynamic = 'force-dynamic'

export default async function PortalAppLayout({ children }: { children: React.ReactNode }) {
  const { session, name, quotes, clients, projects, payments } = await requireAccess()
  const [ps, galleries, notices] = await Promise.all([getPortalSettings(), countGalleriesForClients(clients.map((c) => c._id)).catch(() => 0), notificationsFor()])
  const nav: NavProject[] = [...projects].sort(byStart).map((p) => ({
    slug: p.slug,
    title: p.title,
    stage: CLIENT_STAGES[clientStage(p.pipelineStage, p.status) - 1].title,
    done: p.status === 'delivered' || p.pipelineStage === 'delivered' || p.pipelineStage === 'paid',
    delivered: p.status === 'delivered',
    billing: Boolean(billingStatus(p.billing)) || payments.some((x) => x.projectId === p._id),
    waiting: (p.deliverables ?? []).filter((d) => d.status === 'awaiting-feedback' && clientCanOpen(d, p.deliverables)).length,
    due: payments.filter((x) => x.projectId === p._id && x.status === 'due').length,
  }))
  const producer = clients[0] ? producerFor({ client: clients[0] }, ps) : ps.producer
  // The chat shows for clients who have it switched on (and in the sample portal).
  const chatOn = Boolean(session.demo) || clients.some((c) => c.chat?.enabled)
  return (
    <>
      <a href="#main" className="skip">Skip to content</a>
      <PortalHeader name={name} notices={<NotificationsMenu groups={notices.groups} count={notices.count} />} demo={session.demo} previewOf={session.preview ? clients[0]?.organizationName ?? 'the client' : undefined} />
      <div className={`p-shell${session.demo || session.preview ? ' with-ribbon' : ''}`}>
        <Suspense>
          <PortalSidebar
            projects={nav}
            quotes={quotes.map((q) => ({ slug: q.slug, title: q.title, signed: Boolean(q.signature) }))}
            galleries={galleries}
            campaigns={campaignsFor(clients.map((c) => c._id)).length}
            waiting={nav.reduce((n, p) => n + p.waiting, 0) + payments.filter((x) => x.status === 'due').length}
            producer={producer?.name ? { name: producer.name, role: producer.role, email: producer.email, phone: producer.phone, photo: portalImage(producer.portrait, 80, 80) } : undefined}
          />
        </Suspense>
        <main id="main" className="p-main">{children}</main>
      </div>
      <PortalFooter />
      {chatOn && <ChatWidget producer={producer?.name?.split(' ')[0] || 'Josh'} />}
    </>
  )
}
