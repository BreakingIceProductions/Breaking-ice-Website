import type { PipelineStage } from '@/sanity/portal/office-constants'
import type { ActivityItem, Contact, Deliverable } from '@/portal/types'

export type ScheduleItem = {
  _key: string
  kind?: 'shoot' | 'travel' | 'meeting' | 'other'
  title: string
  start: string
  end?: string
  time?: string
  location?: string
}

export type Milestones = {
  roughCutDue?: string
  round1Due?: string
  finalCutDue?: string
  round2Due?: string
  deliveryDue?: string
}

export type InvoiceKind = 'deposit' | 'final' | 'retainer'

export type InvoiceRecord = {
  _key: string
  kind: InvoiceKind
  /** Zoho Books invoice_id */
  id: string
  number?: string
  amount: number
  /** Zoho Books status: draft, sent, viewed, overdue, unpaid, partially_paid, paid, void (or deleted) */
  status?: string
  outstanding?: number
  createdAt: string
  syncedAt?: string
}

export type TaskRecord = {
  _key: string
  id: string
  title: string
  /** Milestone field the due date follows (e.g. "roughCutDue"), so date changes move the task. */
  anchor?: keyof Milestones | 'stage'
  offsetDays?: number
  due?: string
}

export type OfficeState = {
  _id: string
  _rev?: string
  stageChangedAt?: string
  stageHistory?: { _key: string; at: string; from?: string; to: string }[]
  ticktickProjectId?: string
  tasks?: TaskRecord[]
  /** Calendar events this project owns, keyed by what they come from ("ms-roughCutDue", "sch-<key>"). */
  calendar?: { _key: string; eventId: string; hash: string }[]
  invoices?: InvoiceRecord[]
  notes?: { _key: string; at: string; text: string }[]
  /** `day` marks an entry logged for a date rather than a moment (a call logged afterwards), so no time is shown. */
  log?: { _key: string; at: string; text: string; kind?: string; day?: boolean }[]
  /** Dashboard reminders Josh dismissed. Each key names one wait (a version, a quote), so a new one shows again. */
  dismissed?: string[]
  /** Stage checklist steps ticked off on the board, as "<stage>:<step number>". */
  checks?: string[]
  /** Keys of the editor's brief steps a contractor has ticked off. */
  crewDone?: string[]
  /** Sales details kept while the project is a lead. Filled in on the lead page (/admin/leads/<id>). */
  lead?: LeadDetails
  /** Emails written and sent from the composer on the lead or project page, newest first (up to 50). */
  emails?: import('./email-templates-shared').SentEmail[]
  /** The project's to-do list. The client sees it on their project page and can tick items off too. */
  todos?: Todo[]
  /** One call sheet per shoot day (the Call sheets tab). Private to the back office until printed or shared. */
  callSheets?: CallSheet[]
  recaps?: CallRecap[]
  rights?: RightsItem[]
  /** What the project cost to make (Money tab, Costs and profit). Before GST. */
  costs?: CostItem[]
  /** Time logged on the project (Money tab, Time). */
  time?: TimeEntry[]
  /** When the running timer started, if one is running. Stopping it logs a TimeEntry. */
  timerStart?: string
}

export type CostItem = { _key: string; label: string; kind?: string; amount: number; at: string }
export type TimeEntry = { _key: string; minutes: number; at: string; note?: string; start?: string }

export type Todo = { _key: string; text: string; done?: boolean; doneAt?: string; doneBy?: string; at?: string }

export type CallSheetPerson = { _key: string; name: string; role?: string; call?: string; phone?: string; email?: string }
export type CallSheet = {
  _key: string
  /** YYYY-MM-DD */
  date: string
  generalCall?: string
  wrap?: string
  location?: string
  address?: string
  parking?: string
  weather?: string
  hospital?: string
  /** One line per beat of the day: a time and what happens. */
  schedule?: { _key: string; time?: string; text: string }[]
  crew?: CallSheetPerson[]
  talent?: CallSheetPerson[]
  contacts?: CallSheetPerson[]
  meals?: string
  radios?: string
  wardrobe?: string
  gear?: string
  notes?: string
  updatedAt?: string
}
/** A call recap: written by hand or drafted by Claude from notes. The client sees it on their project page once published. */
export type CallRecap = { _key: string; title: string; date: string; body: string; published?: boolean; publishedAt?: string; at: string; drafted?: boolean }

/** Music, stock, talent or a location we have the right to use, where it can run and until when. */
export type RightsItem = { _key: string; item: string; kind: 'music' | 'stock' | 'talent' | 'location' | 'other'; where?: string; expires?: string; link?: string; note?: string; at: string }

/** A to-do on the To-do page's Personal list: never shown to a client. */
export type PersonalTodo = Todo & { due?: string; list?: string; notes?: string; /** Where it came from, when it was copied in (like TickTick). */ source?: string; sourceId?: string }


export type LeadDetails = {
  /** The person who got in touch, as typed on the New lead form. The client's contact (matched by email) wins when there is one. */
  name?: string
  email?: string
  phone?: string
  website?: string
  /** How they found us: a value from LEAD_SOURCES. */
  source?: string
  /** A value from LEAD_BUDGETS; empty means not discussed. */
  budget?: string
  /** The day the lead first got in touch (YYYY-MM-DD), set by hand. Wins over the recorded dates for the Reports counts. */
  cameIn?: string
  /** When they'd like to start (YYYY-MM-DD). Not the project's own start date, which names its folders. */
  startDate?: string
  callDate?: string
  /** "HH:MM", 24-hour. */
  callTime?: string
  /** Why now, and Josh's notes. */
  notes?: string
  /** Why it was archived: a value from LOST_REASONS. */
  lostReason?: string
}

export type OfficeClient = {
  _id: string
  organizationName: string
  contacts?: Contact[]
  billingEmail?: string
  driveFolderId?: string
  portalPayments?: boolean
  noGst?: boolean
}

export type OfficeProject = {
  _id: string
  _updatedAt?: string
  title: string
  slug?: string
  startDate?: string
  status?: 'in-production' | 'in-review' | 'delivered'
  stage?: number
  nextStep?: string
  deliverables: Deliverable[]
  links?: import('@/portal/links').ProjectLink[]
  driveFolderId?: string
  pipelineStage: PipelineStage
  archived?: boolean
  /** Switched on in the Studio: the client doesn't see this project in their portal. */
  hiddenFromClient?: boolean
  /** Set when a quote didn't book. */
  declinedAt?: string
  projectType?: string
  region?: 'alberta' | 'nwt' | 'other'
  quoteAmount?: number
  depositAmount?: number
  quoteUrl?: string
  milestones: Milestones
  schedule: ScheduleItem[]
  crew?: { _key: string; name?: string; role?: string }[]
  /** The brief, steps and tips shown to the project's contractors (and nowhere else). */
  crewBrief?: CrewBrief
  retainer?: { monthlyFee?: number; allowance?: string }
  client: OfficeClient
  activity: ActivityItem[]
  office: OfficeState
  /** The quote shared through the portal, and its signature once signed. */
  quote?: OfficeQuote
}

export type OfficeQuote = {
  version: number
  fileName?: string
  summary?: string
  note?: string
  includes?: string[]
  options?: import('@/portal/types').QuoteOption[]
  depositPercent?: number
  travel?: number
  buyout?: import('@/portal/types').QuoteBuyout
  validUntil?: string
  updatedAt?: string
  sharedAt?: string
  lastSentAt?: string
  viewedAt?: string
  viewedBy?: string
  signature?: import('@/portal/types').QuoteSignature & { email: string }
}

/** One thing a stage change will do. Shown in the preview, then run. */
export type PlannedAction = {
  id: string
  app: 'TickTick' | 'Google Calendar' | 'Zoho Books' | 'Client portal' | 'Back office'
  kind: 'ticktick-list' | 'ticktick-task' | 'calendar-sync' | 'calendar-done' | 'invoice' | 'portal-status' | 'stage'
  label: string
  /** Why it can't run right now (not connected, missing amount…). Shown, and skipped. */
  blocked?: string
  data?: Record<string, unknown>
}

export type StagePlan = {
  from: PipelineStage
  to: PipelineStage
  warnings: string[]
  actions: PlannedAction[]
}

export type CrewBrief = {
  intro?: string
  references?: { _key: string; title?: string; url?: string; note?: string }[]
  steps?: { _key: string; title?: string; detail?: string; due?: string }[]
  sections?: { _key: string; heading?: string; body?: string }[]
  guide?: { _key: string; title?: string; where?: string; body?: string; tips?: string; checkpoint?: string }[]
}
