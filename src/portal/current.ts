import 'server-only'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import { getAccountSession, getSession } from './auth'
import { getAccess } from './data'

/** The signed-in person's access, fetched once per request. Sends anyone signed out to the sign-in page. */
export const requireAccess = cache(async () => {
  const session = await getSession()
  if (!session) redirect((await getAccountSession())?.method === 'temporary' ? '/portal/set-password' : '/portal/sign-in')
  const access = await getAccess(session)
  return { session, ...access }
})

/** For the password page only: also lets in someone who signed in with a temporary password. */
export const requireAccountAccess = cache(async () => {
  const session = await getAccountSession()
  if (!session) redirect('/portal/sign-in')
  const access = await getAccess(session)
  if (!access.clients.length) redirect('/portal/sign-in')
  return { session, ...access }
})
