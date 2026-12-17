/* eslint-disable @next/next/no-img-element -- campaign files come from a signed-in route */
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireAccess } from '@/portal/current'
import { assetUrl, CAMPAIGNS } from '@/campaigns/data'
import { CampaignOptions } from '@/campaigns/options'
import '@/app/css/campaigns.css'

type Props = { params: Promise<{ slug: string }> }

async function campaign(slug: string) {
  const { clients } = await requireAccess()
  const c = CAMPAIGNS.find((x) => x.slug === slug)
  if (!c || !clients.some((x) => x._id === c.clientId)) notFound()
  return c
}

export async function generateMetadata({ params }: Props) {
  const c = await campaign((await params).slug)
  return { title: c.title }
}

export default async function CampaignPage({ params }: Props) {
  const c = await campaign((await params).slug)
  const shared = new Date(`${c.shared}T12:00:00Z`).toLocaleDateString('en-CA', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
  return (
    <div className="wrap cp-page">
      <nav className="small"><Link className="text-link" href="/portal/campaigns">← Campaigns</Link></nav>
      <section className="p-hello">
        <span className="eyebrow">Campaign · shared {shared}</span>
        <h1 className="h1">{c.title}</h1>
        <p className="body-lg" style={{ margin: 0, maxWidth: '62ch' }}>{c.intro}</p>
        <p className="cp-ask"><span className="cp-status">{c.status}</span> {c.ask}</p>
      </section>
      <CampaignOptions options={c.options.map((o) => ({ ...o, fullUrl: assetUrl(c, o.full), oneUrl: o.one ? assetUrl(c, o.one) : undefined }))} />
      {c.sheet && (
        <p style={{ margin: 0 }}>
          <a className="btn btn-secondary btn-sm" href={assetUrl(c, c.sheet.file)} download>Download the one-page sheet (PDF)</a>
        </p>
      )}
      <p className="muted" style={{ margin: 0 }}>Have a favourite, or want to mix two? Just reply to the email or tell Josh.</p>
    </div>
  )
}
