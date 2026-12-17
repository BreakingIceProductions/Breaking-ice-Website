import '../../../css/admin-pages.css'
import '../../../css/admin-simple-a.css'
import '../../../css/admin-simple-b.css'
import '../../../css/admin-simple-c.css'
import Link from 'next/link'
import { requireAdmin } from '@/admin/auth'
import { boardCard, leadCard, likelyToSign, pipelineTiles, recentlyWon, type LastMail } from '@/admin/board-data'
import { listProjects } from '@/admin/data'
import { fmtDate } from '@/admin/dates'
import { listConversations, mailState } from '@/admin/gmail'
import { cad } from '@/admin/insights'
import { isSalesStage, LEAD_COLUMNS, leadColumnTitle, LOST_REASONS } from '@/admin/lead'
import { stageTitle } from '@/admin/stages'
import { ArchiveBar } from '@/admin/ui/archive-bar'
import { Board } from '@/admin/ui/board'
import { Bucket } from '@/admin/ui/bucket'
import { HelpTip } from '@/admin/ui/help-tip'
import { StageControl } from '@/admin/ui/stage-control'
import { PIPELINE_STAGES } from '@/sanity/portal/office-constants'

export const metadata = { title: 'Pipeline' }

const PRODUCTION = PIPELINE_STAGES.filter((s) => s.group === 'production')
// Every stage, for the move preview and the stage menus: leads in their board words, then the production stages.
const STAGES = [
  ...LEAD_COLUMNS.map((c) => ({ title: c.title as string, value: c.value as string })),
  ...PRODUCTION.map((s) => ({ title: s.title as string, value: s.value as string })),
]
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const short = (n: number) => (n >= 1000 ? `$${(n / 1000).toFixed(n >= 100_000 ? 0 : 1).replace(/\.0$/, '')}K` : `$${Math.round(n)}`)

/**
 * The newest email with each client's people, from the same list the Emails page shows (cached there for a minute
 * and a half). Only used to tell whether they wrote last. Gmail not connected, slow or failing: the cards go by the
 * calls and emails logged on each lead instead.
 */
async function lastMail(): Promise<Map<string, LastMail>> {
  try {
    const state = await mailState()
    if (state !== 'ready' && state !== 'sample') return new Map()
    const rows = await Promise.race([listConversations(), new Promise<null>((r) => setTimeout(() => r(null), 4000))])
    return new Map((rows ?? []).filter((r) => r.last).map((r) => [r.clientId, { at: r.last!.at, mine: r.last!.mine }]))
  } catch (e) {
    console.error('[pipeline] last emails failed', e)
    return new Map()
  }
}

/** Every lead and project on one board: Sales (New to Quoted) on the left, Production (Onboarding to Paid) on the right. */
export default async function Pipeline() {
  const admin = await requireAdmin()
  const [all, mail] = await Promise.all([listProjects(), admin.viewOnly ? Promise.resolve(new Map<string, LastMail>()) : lastMail()])
  const live = all.filter((p) => !p.archived)
  const cards = live.map((p) => (isSalesStage(p.pipelineStage) ? leadCard(p, mail.get(p.client._id)) : boardCard(p)))
  const lost = all.filter((p) => p.archived && isSalesStage(p.pipelineStage)).sort((a, b) => (b.declinedAt ?? b._updatedAt ?? '').localeCompare(a.declinedAt ?? a._updatedAt ?? ''))
  const archived = all.filter((p) => p.archived && !isSalesStage(p.pipelineStage))
  const won = recentlyWon(all)
  const t = pipelineTiles(all)
  const likely = likelyToSign(all)
  const waiting = cards.filter((c) => isSalesStage(c.stage) && c.spoke?.waiting).length

  const columns = [
    ...LEAD_COLUMNS.map((c) => {
      const v = likely.byStage[c.value] ?? 0
      return { title: c.title as string, value: c.value as string, hint: c.hint as string, group: 'Sales', leads: true, note: v ? `${short(v)} likely` : 'Nothing likely yet' }
    }),
    ...PRODUCTION.map((s) => ({ title: s.title as string, value: s.value as string, hint: s.hint as string, group: 'Production' })),
  ]

  return (
    <div className="a-page a-page-wide pl-page">
      <header className="a-head">
        <div className="stack ap-minw0">
          <div className="sc-title">
            <h1 className="a-h1">Pipeline</h1>
            <HelpTip label="About the board">
              Every lead and project on one board. Sales is everyone who got in touch, until they sign. Production is booked work, from Onboarding to Paid. Drag a card to another column to move it; every move shows a preview first. Click a card to open its page. Drop a project on the Archive bar to file it away. A copper line on a lead means it’s your turn: they wrote last, or it’s been quiet long enough to follow up (3 days for a new lead, 5 while talking or quoting, 7 once quoted).
            </HelpTip>
          </div>
          <p className="small m0">
            <strong>{cad(likely.sum)}</strong> likely to sign <span className="muted">· from {plural(likely.open, 'open lead')}{likely.noValue ? `, ${likely.noValue} with no budget yet` : ''} · </span>
            <HelpTip label="How likely to sign works">Each lead counts at its value times its chance to sign: New 10%, Talking 25%, Quoting 40%, Quoted 50%. Value is the quote total once there is one, or the middle of their budget range.</HelpTip>
          </p>
        </div>
        <div className="btn-row">
          <div className="a-switch" role="group" aria-label="View">
            <Link href="/admin/pipeline" aria-current="page">Board</Link>
            <Link href="/admin/projects?view=list">List</Link>
            <Link href="/admin/retainers">Retainers</Link>
          </div>
          <Link className="btn btn-secondary" href="/admin/proposals/new">New quote</Link>
          <Link className="btn btn-secondary" href="/admin/projects/new">New project</Link>
          <Link className="btn sa-copper" href="/admin/leads/new">New lead</Link>
        </div>
      </header>

      <Board
        cards={cards}
        stages={STAGES}
        columns={columns}
        empty="Nobody here"
        groupNotes={{ Sales: 'leads, until they sign', Production: 'booked work' }}
        archive={
          <div className="bd-archives">
            <ArchiveBar id="board-archive" title="Archived projects" empty="No archived projects yet." list={archived} />
          </div>
        }
      />

      <Bucket id="leads-won-lost" title="Won and lost leads" count={won.length + lost.length} closed>
        <section className="a-archive-group" aria-labelledby="ls-won-h">
          <h3 id="ls-won-h" className="eyebrow a-archive-head">Won, now projects <span className="muted">{won.length}</span></h3>
          {won.length ? (
            <ul className="ls-won">
              {won.map(({ p, at }) => (
                <li key={p._id}>
                  <span><Link className="a-strong-link" href={`/admin/projects/${encodeURIComponent(p._id)}`}>{p.title}</Link> <span className="muted">· {p.client.organizationName}</span></span>
                  <span className="muted">Won {fmtDate(at)}{p.quoteAmount ? ` · ${cad(p.quoteAmount)}` : ''} · now in {stageTitle(p.pipelineStage)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">Nothing won in the last 60 days.</p>
          )}
        </section>
        <section className="a-archive-group" aria-labelledby="ls-lost-h">
          <h3 id="ls-lost-h" className="eyebrow a-archive-head">Lost or archived <span className="muted">{lost.length}</span></h3>
          {lost.length ? (
            <div className="a-table-scroll">
              <table className="a-table">
                <thead>
                  <tr>
                    <th scope="col">Lead</th>
                    <th scope="col">Company</th>
                    <th scope="col">Why</th>
                    <th scope="col" className="num">Quote</th>
                    <th scope="col" className="a-stage-col">Bring back</th>
                  </tr>
                </thead>
                <tbody>
                  {lost.map((p) => {
                    const reason = LOST_REASONS.find((r) => r.value === p.office.lead?.lostReason)?.title ?? (p.declinedAt ? 'Declined' : 'Archived')
                    return (
                      <tr key={p._id}>
                        <td><Link className="a-strong-link" href={`/admin/leads/${encodeURIComponent(p._id)}`}>{p.title}</Link></td>
                        <td>{p.client.organizationName}</td>
                        <td>{reason}{p.declinedAt ? ` · ${fmtDate(p.declinedAt)}` : ''} <span className="muted">· was in {leadColumnTitle(p.pipelineStage)}</span></td>
                        <td className="num">{p.quoteAmount ? cad(p.quoteAmount) : '—'}</td>
                        <td className="a-stage-col">
                          <StageControl compact archived declined={Boolean(p.declinedAt)} projectId={p._id} projectTitle={p.title} current={p.pipelineStage} stages={STAGES} />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted small m0">No lost or archived leads yet.</p>
          )}
        </section>
      </Bucket>

      {/* The money side lives on Money; here it's one quiet row of the numbers, with a link there. */}
      <section aria-labelledby="going-h" className="sc-going">
        <h2 id="going-h" className="sr-only">How it’s going</h2>
        <ul className="sc-going-list">
          <li className={waiting ? 'is-hot' : undefined} title="Leads where they wrote last, or it’s time to follow up"><strong>{waiting}</strong> waiting on you</li>
          <li title={`${plural(t.inPlay.count, 'quote')} to write or out${t.inPlay.missing ? `, ${t.inPlay.missing} without a total` : ''}`}><strong>{cad(t.inPlay.sum)}</strong> in play</li>
          {t.win && <li title={`${t.win.won} signed, ${t.win.lost} declined, last 90 days`}><strong>{t.win.rate}%</strong> won</li>}
          <li title={`${plural(t.production.count, 'project')}, Onboarding to Final delivery`}><strong>{cad(t.production.sum)}</strong> in production</li>
          <li title="In Onboarding with no paid deposit invoice"><strong>{t.waitingOnDeposit}</strong> waiting on deposit</li>
          <li title="From the shoot dates you set"><strong>{t.shoots}</strong> {t.shoots === 1 ? 'shoot' : 'shoots'} in 14 days</li>
        </ul>
        <Link className="text-link small" href="/admin/money">Money<span aria-hidden="true"> →</span></Link>
      </section>
    </div>
  )
}
