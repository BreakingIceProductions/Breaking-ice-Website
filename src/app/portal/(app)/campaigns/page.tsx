/* eslint-disable @next/next/no-img-element -- campaign files come from a signed-in route */
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireAccess } from '@/portal/current'
import { assetUrl, campaignsFor } from '@/campaigns/data'
import '@/app/css/campaigns.css'

export const metadata = { title: 'Campaigns' }

/** The client's campaigns: concepts and options to look through, as cards with a peek at the options. */
export default async function Campaigns() {
  const { clients } = await requireAccess()
  const list = campaignsFor(clients.map((c) => c._id))
  if (!list.length) notFound()
  return (
    <div className="wrap cp-page">
      <section className="p-hello">
        <span className="eyebrow">Campaigns</span>
        <h1 className="h1">Your campaigns</h1>
        <p className="body-lg muted" style={{ margin: 0 }}>Concepts and options we’re working on with you. Open one to see everything up close.</p>
      </section>
      <ul className="cp-list">
        {list.map((c) => (
          <li key={c.slug}>
            <Link href={`/portal/campaigns/${c.slug}`} className="cp-card">
              <span className="cp-card-peek checker">
                {c.options.slice(0, 6).map((o) => <img key={o.n} src={assetUrl(c, o.full)} alt="" loading="lazy" />)}
              </span>
              <span className="cp-card-body">
                <span className="cp-status">{c.status}</span>
                <span className="cp-card-title">{c.title}</span>
                <span className="muted small">{c.tagline}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
