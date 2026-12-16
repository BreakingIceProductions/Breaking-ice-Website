/**
 * Photo galleries: Breaking Ice's own replacement for Pixieset.
 *
 * One `gallery` document per shoot in the private portal dataset. Photos live in R2 as three
 * files each (the original, a ~2048 px web copy and a ~800 px thumbnail, the two smaller ones
 * made in Josh's browser while uploading), under galleries/<gallery id>/<photo key>/.
 * Favourites and visits are their own small documents so a busy gallery never rewrites the big one.
 *
 * Shared by server and browser code: nothing secret in here.
 */

export type PhotoSize = 'full' | 'web'

export type GallerySet = { _key: string; title: string }

export type GalleryPhoto = {
  _key: string
  /** Set key; empty means the first set. */
  set?: string
  /** Original file name, used for downloads and Josh's selects list. */
  name: string
  /** Original pixel size. */
  w: number
  h: number
  /** Bytes of each file, for zip sizes. */
  size: number
  webSize?: number
  /** Original file extension (jpg, png, webp). */
  ext: string
  /** Google Drive file id of the original, when originals live in Drive (the R2 copy is then only the previews). */
  driveId?: string
  uploadedAt: string
}

/** The gallery's folders in the Shared Drive: BI Clients / [Client] / Photos / [date title] / [set]. */
export type GalleryDrive = { folderId: string; sets: { _key: string; folderId: string }[] }

export type GalleryShare = {
  on: boolean
  /** scrypt hash ("salt:hash", hex) of the optional password. Never sent to the browser. */
  passwordHash?: string
  /** Bumped when the password changes, so old unlock cookies stop working. */
  version?: number
}

export type GalleryDownloads = {
  /** Originals. */
  full: boolean
  /** ~2048 px copies. */
  web: boolean
  /** Download all / a set as zip. */
  all: boolean
}

/** Photos offered for sale: the client previews small copies, picks the ones they want and asks to buy them. */
export type GallerySale = {
  on: boolean
  /** Dollars per photo, before tax. */
  price: number
  /** The license in Josh's own words: shown before the client sends their request, and agreed to at checkout. */
  terms?: string
  /**
   * The client checks out on their own: they agree to the license, the invoice is made and emailed from
   * Zoho Books, and they get a copy of the license. Off: Josh checks each request first. Needs `terms`.
   */
  checkout?: boolean
}

/** What was agreed to at checkout. The wording is kept as it was that day, whatever the gallery says later. */
export type OrderLicense = { id: string; text: string; agreedAt: string; org: string }

/** Self-checkout only works with a license to agree to. */
export const canCheckout = (sale?: GallerySale) => Boolean(sale?.on && sale.checkout && sale.terms?.trim())

export type Gallery = {
  _id: string
  _type?: 'gallery'
  title: string
  /** Readable + random, for /g/<slug>. */
  slug: string
  /** Shoot date, YYYY-MM-DD. */
  date?: string
  /** The primary client (first tag): its Drive folder and project list are used. Always clientIds[0] when that's set. */
  clientId?: string
  clientName?: string
  /** Every client the gallery is tagged with: it shows in each of their portals. Older galleries only have clientId. */
  clientIds?: string[]
  /** Names of the tagged clients, in tag order (read-only, from the query). */
  clientNames?: string[]
  /** clientProject id, optional. */
  projectId?: string
  projectTitle?: string
  /** 'draft' galleries are only visible in /admin. */
  status: 'draft' | 'live'
  coverKey?: string
  sets: GallerySet[]
  photos: GalleryPhoto[]
  share: GalleryShare
  downloads: GalleryDownloads
  sale?: GallerySale
  /** Last day the gallery is open, YYYY-MM-DD (Edmonton time). Empty = never closes. */
  expiresOn?: string
  /** A short note shown under the title. */
  message?: string
  /** Where full-size originals go: Google Drive (new galleries, when Drive is set up) or R2 (the first galleries). */
  originals?: 'drive' | 'r2'
  drive?: GalleryDrive
  createdAt: string
  /** Sample galleries never touch Sanity or R2. */
  sample?: boolean
}

export type ViewerKind = 'client' | 'guest' | 'admin'

/** Who is looking, as the browser may know it. */
export type GalleryViewer = {
  kind: ViewerKind
  name: string
  email?: string
  /** Favourites can be saved (needs a name for guests; never for "view as client" previews). */
  canFavourite: boolean
}

export type FavouriteList = {
  viewerName: string
  viewerEmail?: string
  kind: ViewerKind
  keys: string[]
  updatedAt: string
}

export type DownloadEvent = {
  at: string
  what: 'photo' | 'zip'
  size: PhotoSize
  /** Photo key, or set key / 'all' for zips. */
  ref: string
  label?: string
}

export type Visit = {
  viewerName: string
  viewerEmail?: string
  kind: ViewerKind
  firstAt: string
  lastAt: string
  views: number
  downloads: DownloadEvent[]
}

/** One photo as the browser gets it: addresses are short-lived. */
export type PhotoView = {
  key: string
  set: string
  name: string
  w: number
  h: number
  thumb: string
  web: string
}

/**
 * requested → Josh asks for payment → due → (sent, when they say it's on its way) → paid: the full-size files open.
 * declined: Josh said no, so the photos can be picked again.
 */
export type OrderStatus = 'requested' | 'due' | 'sent' | 'paid' | 'declined'

/** A client's request to buy photos from a sale gallery. */
export type GalleryOrder = {
  _id: string
  gallery: string
  clientId: string
  viewerName: string
  viewerEmail: string
  keys: string[]
  /** File names when it was sent, so the record survives a photo being removed. */
  names: string[]
  price: number
  /** Before tax. */
  amount: number
  note?: string
  createdAt: string
  paymentId?: string
  /** Set when the client checked out on their own. */
  license?: OrderLicense
  /** Who Zoho Books emailed the invoice to. */
  invoicedTo?: string
  status: OrderStatus
}

/** What the gallery page knows about selling. Only in the portal, for a client the gallery is tagged with. */
export type SaleView = {
  price: number
  terms?: string
  /** GST is added on top. */
  gst: boolean
  /** This person can send a request (not a preview or a guest). */
  canOrder: boolean
  /** They check out and are invoiced right away, rather than sending a request. */
  checkout: boolean
  orders: { id: string; status: OrderStatus; keys: string[]; amount: number; createdAt: string; licensed: boolean; invoicedTo?: string }[]
}

/** Everything the client-side gallery needs. */
export type GalleryView = {
  id: string
  title: string
  date?: string
  message?: string
  org?: string
  cover?: { thumb: string; web: string; w: number; h: number }
  sets: GallerySet[]
  photos: PhotoView[]
  downloads: GalleryDownloads
  expiresOn?: string
  /** Approximate bytes for "Download all", per size, so the button can say how big. */
  totals: { full: number; web: number }
  /** How the API calls should identify the gallery. */
  via: 'portal' | 'share' | 'admin'
  /** Share slug (share), or gallery id (portal/admin). */
  ref: string
  viewer: GalleryViewer
  favourites: string[]
  sale?: SaleView
  sample: boolean
}

/** Zips stay under this so no ZIP64 is needed and one part finishes well inside a function's time limit. */
export const ZIP_PART_BYTES = 2 * 1024 ** 3

export const THUMB_EDGE = 800
export const WEB_EDGE = 2048
/** The biggest copy anyone sees of a photo that's for sale. */
export const SALE_EDGE = 1400
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export const MAX_PHOTO_BYTES = 200 * 1024 ** 2

export const extOf = (name: string) => (/\.([a-z0-9]{2,5})$/i.exec(name)?.[1] ?? 'jpg').toLowerCase().replace('jpeg', 'jpg')

/** What may be downloaded freely. Nothing in a sale gallery: bought photos are opened one by one. */
export const openDownloads = (g: Pick<Gallery, 'downloads' | 'sale'>): GalleryDownloads => (g.sale?.on ? { full: false, web: false, all: false } : g.downloads)

/** Splits photos into zip parts that each stay under ZIP_PART_BYTES. */
export function zipParts<T extends { size: number; webSize?: number }>(photos: T[], size: PhotoSize): T[][] {
  const parts: T[][] = []
  let cur: T[] = []
  let bytes = 0
  for (const p of photos) {
    const b = (size === 'web' ? p.webSize ?? p.size / 6 : p.size) + 200
    if (cur.length && bytes + b > ZIP_PART_BYTES) {
      parts.push(cur)
      cur = []
      bytes = 0
    }
    cur.push(p)
    bytes += b
  }
  if (cur.length) parts.push(cur)
  return parts
}

/** Today in Edmonton, YYYY-MM-DD. */
export const todayEdmonton = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Edmonton' }).format(now)

export const isExpired = (g: Pick<Gallery, 'expiresOn'>, now = new Date()) => Boolean(g.expiresOn && g.expiresOn < todayEdmonton(now))

/** Days until it closes (0 = closes today), or null if it never does. */
export function daysLeft(g: Pick<Gallery, 'expiresOn'>, now = new Date()) {
  if (!g.expiresOn) return null
  const a = Date.parse(`${todayEdmonton(now)}T00:00:00Z`)
  const b = Date.parse(`${g.expiresOn}T00:00:00Z`)
  return Math.round((b - a) / 86_400_000)
}

export const formatBytes = (n: number) =>
  n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 ** 2 ? `${Math.round(n / 1024 ** 2)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`

/** The clients a gallery is tagged with: clientIds when set, otherwise the single clientId (older galleries). */
export const galleryClientIds = (g: Pick<Gallery, 'clientId' | 'clientIds'>): string[] => (g.clientIds ? g.clientIds : g.clientId ? [g.clientId] : [])
