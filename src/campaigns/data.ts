/**
 * Client campaigns shown in the portal under Campaigns: concepts and options for a client to look
 * through. Kept in code for now (one campaign so far). Files live in src/campaigns/assets/<slug>/ and
 * are served only to contacts of the campaign's client, by /api/portal/campaign/<slug>/<file>.
 */

export type CampaignOption = {
  n: number
  name: string
  /** Full-colour and one-colour versions, files in the campaign's asset folder (transparent PNGs). */
  full: string
  one?: string
}

export type Campaign = {
  slug: string
  clientId: string
  title: string
  /** Short line for the list card. */
  tagline: string
  status: string
  /** YYYY-MM-DD the options were shared. */
  shared: string
  intro: string
  /** What we'd like from the client. */
  ask: string
  options: CampaignOption[]
  /** The one-page sheet, to download. */
  sheet?: { file: string; name: string }
}

export const CAMPAIGNS: Campaign[] = [
  {
    slug: 'nwa-highway',
    clientId: 'client-north-wright-airways',
    title: 'Mackenzie Valley Highway sub-brand',
    tagline: 'Six logo directions for the highway campaign',
    status: 'Choosing a direction',
    shared: '2026-12-18',
    intro:
      'A mark for North-Wright’s Mackenzie Valley Highway work, so North-Wright is top of mind as construction gets going. Each direction stays in the North-Wright palette and is shown in full colour and one colour.',
    ask: 'Is there anything here that speaks to you or jumps out at you?',
    options: [
      { n: 1, name: 'Patch', full: '1-patch-full.png', one: '1-patch-one.png' },
      { n: 2, name: 'Gauge', full: '2-gauge-full.png', one: '2-gauge-one.png' },
      { n: 3, name: 'Vanishing road', full: '3-vanishing-road-full.png', one: '3-vanishing-road-one.png' },
      { n: 4, name: 'Open circle', full: '4-open-circle-full.png', one: '4-open-circle-one.png' },
      { n: 5, name: 'Open road', full: '5-open-road-full.png', one: '5-open-road-one.png' },
      { n: 6, name: 'Post with ring', full: '6-post-with-ring-full.png', one: '6-post-with-ring-one.png' },
    ],
    sheet: { file: 'six-logo-directions.pdf', name: 'North-Wright Highway - Six Logo Directions.pdf' },
  },
]

export const campaignsFor = (clientIds: string[]) => CAMPAIGNS.filter((c) => clientIds.includes(c.clientId))
export const assetUrl = (c: Campaign, file: string) => `/api/portal/campaign/${encodeURIComponent(c.slug)}/${encodeURIComponent(file)}`
