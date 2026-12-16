import { PendingLink } from './pending-link'

/**
 * The "Clients | People | Portals" switch in the header of /admin/clients, /admin/contacts and /admin/portals, the same
 * pill as Money | Reports. Each page keeps its own route; the sidebar shows them as one "Clients" item.
 */
export function ClientsTabs({ on }: { on: 'clients' | 'people' | 'portals' }) {
  return (
    <nav className="pj-tabs sc-ctabs" aria-label="Clients views">
      <PendingLink href="/admin/clients" aria-current={on === 'clients' ? 'page' : undefined}>Clients</PendingLink>
      <PendingLink href="/admin/contacts" aria-current={on === 'people' ? 'page' : undefined}>People</PendingLink>
      <PendingLink href="/admin/portals" aria-current={on === 'portals' ? 'page' : undefined}>Portals</PendingLink>
    </nav>
  )
}
