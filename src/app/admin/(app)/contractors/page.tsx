import '../../../css/admin-pages.css'
import '../../../css/admin-simple-d.css'
import { requireAdmin } from '@/admin/auth'
import { adminEnv } from '@/admin/config'
import { HelpTip } from '@/admin/ui/help-tip'
import { guestListData } from '@/admin/crew'
import { listGuests } from '@/admin/guests'
import { GuestsCard } from '@/admin/ui/guests-card'
import { SITE_URL } from '@/lib/site'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Team' }

/**
 * Everyone else who can sign in to the back office: contractors (their projects only) and view-only guests, plus who
 * has full access. View-only guests used to sit at the bottom of Settings.
 */
export default async function Contractors() {
  const admin = await requireAdmin()
  const { projects, projectTitles, rows } = await guestListData(await listGuests())
  return (
    <div className="a-page">
      <header className="a-head">
        <div className="stack ap-gap-2 ap-minw0">
          <h1 className="a-h1">Team</h1>
          <p className="muted m0">Everyone else who can sign in. Contractors see only the projects you pick; open their portal to see it as they do. View-only guests see everything and change nothing.</p>
        </div>
      </header>
      <div className="stack ap-gap-4">
        <GuestsCard only="contractor" canEdit={!admin.viewOnly} signInUrl={`${SITE_URL}/admin/sign-in`} projects={projects} projectTitles={projectTitles} guests={rows} />
        <GuestsCard
          only="viewer"
          canEdit={!admin.viewOnly}
          signInUrl={`${SITE_URL}/admin/sign-in`}
          guests={[...adminEnv.viewers.map((email) => ({ email, when: 'No end date', fixed: true })), ...rows]}
        />
        <section className="p-card" aria-labelledby="h-access">
          <div className="a-card-head">
            <h2 id="h-access" className="a-h2">Full access</h2>
            <HelpTip label="How to change who has full access">Set <code>ADMIN_EMAILS</code> in Vercel, then redeploy.</HelpTip>
          </div>
          <p className="m0">{adminEnv.emails.join(', ')}</p>
        </section>
      </div>
    </div>
  )
}
