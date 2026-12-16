import '../../../css/admin-pages.css'
import '../../../css/admin-simple-d.css'
import { requireAdmin } from '@/admin/auth'
import { guestListData } from '@/admin/crew'
import { listGuests } from '@/admin/guests'
import { GuestsCard } from '@/admin/ui/guests-card'
import { SITE_URL } from '@/lib/site'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Contractors' }

/** Everyone on the crew: who they are, what they're on, a look at their portal, and adding or changing them. */
export default async function Contractors() {
  const admin = await requireAdmin()
  const { projects, projectTitles, rows } = await guestListData(await listGuests())
  return (
    <div className="a-page">
      <header className="a-head">
        <div className="stack ap-gap-2 ap-minw0">
          <h1 className="a-h1">Contractors</h1>
          <p className="muted m0">Editors, shooters and designers working on your projects. Pick the projects each one sees, or open their portal to see it as they do.</p>
        </div>
      </header>
      <GuestsCard only="contractor" canEdit={!admin.viewOnly} signInUrl={`${SITE_URL}/admin/sign-in`} projects={projects} projectTitles={projectTitles} guests={rows} />
    </div>
  )
}
