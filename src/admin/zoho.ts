import 'server-only'
import { unstable_cache } from 'next/cache'
import { SITE_URL } from '@/lib/site'
import { adminEnv, zohoReady } from './config'
import { getConnection, getZohoContactId, saveConnection, setZohoContactId } from './data'
import { addDays, today } from './dates'
import type { OfficeClient } from './types'

/**
 * Zoho Books: the back office finds or creates the customer and saves DRAFT
 * invoices; you send them from Zoho Books. Two things are written without you. A
 * card payment from the portal: its processing fee is added to the invoice and the
 * payment recorded, so the books match what Stripe took. And photos bought in a gallery
 * where you turned checkout on: that invoice is emailed to the buyer. Access tokens last an hour; the
 * refresh token doesn't expire, so one Connect lasts until you disconnect.
 * Breaking Ice's books are on Zoho's Canadian data centre (zohocloud.ca).
 */

// Customer payments: card payments taken in the portal are recorded against their invoice.
const SCOPES = 'ZohoBooks.contacts.ALL,ZohoBooks.invoices.ALL,ZohoBooks.customerpayments.CREATE,ZohoBooks.settings.READ'
export const zohoRedirect = () => `${SITE_URL}/api/admin/connect/zoho/callback`

type Conn = { access: string; refresh: string; exp: number; api: string; orgId: string; orgName?: string; connectedAt: string; scopes?: string }

export function zohoAuthorizeUrl(state: string) {
  const u = new URL(`${adminEnv.zohoAccounts}/oauth/v2/auth`)
  u.search = new URLSearchParams({
    response_type: 'code',
    client_id: adminEnv.zohoId,
    redirect_uri: zohoRedirect(),
    scope: SCOPES,
    // offline + consent is what gets a refresh token back.
    access_type: 'offline',
    prompt: 'consent',
    state,
  }).toString()
  return u.toString()
}

type TokenReply = { access_token?: string; refresh_token?: string; expires_in?: number; api_domain?: string; error?: string }

async function token(body: Record<string, string>) {
  const res = await fetch(`${adminEnv.zohoAccounts}/oauth/v2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: adminEnv.zohoId, client_secret: adminEnv.zohoSecret, ...body }),
  })
  // Zoho reports token problems as 200 with an "error" field.
  const t = (await res.json().catch(() => ({}))) as TokenReply
  if (!res.ok || t.error || !t.access_token) throw new Error(`zoho token ${res.status}: ${t.error ?? 'no access token'}`)
  return t as Required<Pick<TokenReply, 'access_token' | 'expires_in'>> & TokenReply
}

/** Only ever talk to Zoho's own API hosts, whatever the token reply says. */
const apiBase = (domain?: string) => (domain && /^https:\/\/www\.zohoapis\.[a-z.]+$/.test(domain) ? domain : adminEnv.zohoApi)

export async function zohoExchange(code: string) {
  const t = await token({ grant_type: 'authorization_code', code, redirect_uri: zohoRedirect() })
  if (!t.refresh_token) throw new Error('Zoho didn’t return a refresh token. Disconnect the app in Zoho and connect again.')
  const api = apiBase(t.api_domain)
  const res = await fetch(`${api}/books/v3/organizations`, { headers: { Authorization: `Zoho-oauthtoken ${t.access_token}` }, cache: 'no-store' })
  const j = (await res.json().catch(() => ({}))) as { organizations?: { organization_id: string; name: string; is_default_org?: boolean }[] }
  const orgs = j.organizations ?? []
  const org = orgs.find((o) => o.organization_id === adminEnv.zohoOrgId) ?? orgs.find((o) => o.is_default_org) ?? orgs[0]
  if (!org) throw new Error('No Zoho Books organisation on this account.')
  await saveConnection('zoho', {
    access: t.access_token,
    refresh: t.refresh_token,
    exp: Date.now() + t.expires_in * 1000,
    api,
    orgId: org.organization_id,
    orgName: org.name,
    connectedAt: new Date().toISOString(),
    scopes: SCOPES,
  } satisfies Conn)
}

/** Connected before the site asked for everything it now uses: Connect again to grant it. */
export const zohoNeedsReconnect = (c: Conn) => c.scopes !== SCOPES

export async function zohoConnection() {
  if (!zohoReady()) return null
  return getConnection<Conn>('zoho')
}

let refreshing: Promise<Conn> | null = null

async function liveConnection(): Promise<Conn> {
  const c = await zohoConnection()
  if (!c) throw new Error('Zoho Books isn’t connected')
  if (c.exp > Date.now() + 120_000) return c
  refreshing ??= (async () => {
    try {
      const t = await token({ grant_type: 'refresh_token', refresh_token: c.refresh })
      const next = { ...c, access: t.access_token, exp: Date.now() + t.expires_in * 1000 }
      await saveConnection('zoho', next)
      return next
    } finally {
      refreshing = null
    }
  })()
  return refreshing
}

type Reply = { code: number; message?: string }

async function call<T>(path: string, init: RequestInit = {}, query: Record<string, string> = {}): Promise<T & Reply> {
  const c = await liveConnection()
  const qs = new URLSearchParams({ organization_id: c.orgId, ...query })
  const res = await fetch(`${c.api}/books/v3${path}?${qs}`, {
    ...init,
    headers: { Authorization: `Zoho-oauthtoken ${c.access}`, 'Content-Type': 'application/json', ...init.headers },
    cache: 'no-store',
  })
  if (res.status === 401) throw new Error('Zoho Books connection expired. Reconnect it in Settings.')
  const j = (await res.json().catch(() => ({ code: -1, message: `HTTP ${res.status}` }))) as T & Reply
  // Zoho explains problems in "message"; code 0 is success.
  if (!res.ok || j.code !== 0) throw Object.assign(new Error(`zoho ${path} ${res.status}: ${(j.message ?? '').slice(0, 200)}`), { status: res.status, zohoCode: j.code })
  return j
}

type Contact = { contact_id: string; contact_name: string; email?: string }

/** The Zoho Books customer for a portal client: remembered, found by email or name, or created. */
export async function ensureZohoContact(c: OfficeClient) {
  const known = await getZohoContactId(c._id)
  if (known) return known
  const email = (c.billingEmail || c.contacts?.[0]?.email || '').toLowerCase()
  let found: Contact | undefined
  if (email) found = (await call<{ contacts: Contact[] }>('/contacts', {}, { email, contact_type: 'customer' })).contacts?.[0]
  // Display names are unique in Zoho Books, so an existing one with this name is the same client.
  found ??= (await call<{ contacts: Contact[] }>('/contacts', {}, { contact_name: c.organizationName, contact_type: 'customer' })).contacts?.[0]
  if (!found) {
    const person = c.contacts?.[0]
    const [first, ...rest] = (person?.name ?? '').split(' ')
    const r = await call<{ contact: Contact }>('/contacts', {
      method: 'POST',
      body: JSON.stringify({
        contact_name: c.organizationName,
        company_name: c.organizationName,
        contact_type: 'customer',
        currency_code: 'CAD',
        contact_persons: email ? [{ first_name: first || undefined, last_name: rest.join(' ') || undefined, email, is_primary_contact: true }] : [],
      }),
    })
    found = r.contact
  }
  await setZohoContactId(c._id, found.contact_id)
  return found.contact_id
}

export type ZohoInvoice = { invoice_id: string; invoice_number?: string; status: string; balance?: number; total?: number }

/** Zoho allows 50 characters. A long title is shortened, never the ending that tells a deposit from a balance. */
export function invoiceReference(reference: string) {
  if (reference.length <= 50) return reference
  const at = reference.lastIndexOf(' · ')
  const tail = at > 0 ? reference.slice(at) : ''
  return `${reference.slice(0, 50 - tail.length).trimEnd()}${tail}`
}

/** Zoho Books won't take a line without a tax: 5% GST, or its 0% one ("Zero Rate") for clients who don't pay GST. */
async function taxIdFor(noTax?: boolean) {
  if (!noTax && adminEnv.zohoTaxId) return adminEnv.zohoTaxId
  const { taxes } = await call<{ taxes: { tax_id: string; tax_percentage: number; tax_type?: string; is_inactive?: boolean }[] }>('/settings/taxes', {}, { per_page: '200' })
  const pct = noTax ? 0 : 5
  const tax = taxes.find((t) => Number(t.tax_percentage) === pct && !t.is_inactive && t.tax_type !== 'tax_group')
  if (!tax) throw new Error(`No ${pct}% tax in Zoho Books`)
  return tax.tax_id
}

type FullContact = Contact & { tax_id?: string; contact_persons?: { contact_person_id: string; first_name?: string; last_name?: string; email?: string; phone?: string; mobile?: string; is_primary_contact?: boolean }[] }

/** Zoho Books refuses an invoice for a customer with no tax of their own, whatever its lines say. One already set is left alone. */
async function ensureContactTax(contactId: string, taxId: string) {
  const path = `/contacts/${encodeURIComponent(contactId)}`
  const { contact } = await call<{ contact: FullContact }>(path)
  if (contact.tax_id) return
  // The people go back with it: Zoho drops anyone left out of an update.
  const contact_persons = (contact.contact_persons ?? []).map(({ contact_person_id, first_name, last_name, email, phone, mobile, is_primary_contact }) => ({ contact_person_id, first_name, last_name, email, phone, mobile, is_primary_contact }))
  await call(path, { method: 'PUT', body: JSON.stringify({ contact_name: contact.contact_name, is_taxable: true, tax_id: taxId, contact_persons }) })
}

/**
 * Always a draft: nothing reaches the client until you send it from Zoho Books (or, for a photo checkout, emailInvoice does).
 * Zoho has no idempotency key, so the reference (unique per project and kind) is
 * checked first and a double click returns the same draft.
 */
export async function createDraftInvoice(customerId: string, line: { name: string; description: string; amount: number; reference: string; noTax?: boolean; /** How many the amount covers, shown as quantity × price. */ quantity?: number }) {
  const reference = invoiceReference(line.reference)
  const existing = (await call<{ invoices: ZohoInvoice[] }>('/invoices', {}, { customer_id: customerId, reference_number: reference })).invoices?.find((i) => i.status !== 'void')
  if (existing) return existing
  const taxId = await taxIdFor(line.noTax)
  await ensureContactTax(customerId, taxId)
  const r = await call<{ invoice: ZohoInvoice }>('/invoices', {
    method: 'POST',
    body: JSON.stringify({
      customer_id: customerId,
      date: today(),
      due_date: addDays(today(), adminEnv.zohoDueDays),
      reference_number: reference,
      // Amounts are before tax; Zoho adds GST from the line's tax.
      is_inclusive_tax: false,
      line_items: [
        {
          name: line.name.slice(0, 100),
          description: line.description,
          quantity: line.quantity ?? 1,
          rate: Math.round((line.amount / (line.quantity ?? 1)) * 100) / 100,
          ...(adminEnv.zohoAccountId ? { account_id: adminEnv.zohoAccountId } : {}),
          tax_id: taxId,
        },
      ],
    }),
  })
  return r.invoice
}

/**
 * Emails an invoice from Zoho Books, in Josh's own Zoho template and wording. Only a draft is ever
 * sent, so a second try can't email it twice.
 */
export async function emailInvoice(invoiceId: string, to: string[]) {
  const path = `/invoices/${encodeURIComponent(invoiceId)}`
  if (statusOf((await call<{ invoice: ZohoInvoice }>(path)).invoice) !== 'draft') return
  const mail = (await call<{ data?: { subject?: string; body?: string } }>(`${path}/email`)).data
  await call(`${path}/email`, { method: 'POST', body: JSON.stringify({ to_mail_ids: to, ...(mail?.subject && mail.body ? { subject: mail.subject, body: mail.body } : {}) }) })
  // Emailing marks it as sent; this only covers Zoho leaving it as a draft. The email is already out, so a problem here isn't a failure.
  try {
    if (statusOf((await call<{ invoice: ZohoInvoice }>(path)).invoice) === 'draft') await call(`${path}/status/sent`, { method: 'POST' })
  } catch (e) {
    console.error('[admin] zoho invoice emailed but not marked sent', e)
  }
}

/** Null when the invoice was deleted in Zoho Books. */
export async function getInvoice(id: string) {
  try {
    return (await call<{ invoice: ZohoInvoice }>(`/invoices/${encodeURIComponent(id)}`)).invoice
  } catch (e) {
    if ((e as { status?: number }).status === 404) return null
    throw e
  }
}

type LineItem = { line_item_id: string; name?: string; description?: string; quantity?: number; rate?: number; tax_id?: string; account_id?: string }
type FullInvoice = ZohoInvoice & { customer_id: string; line_items: LineItem[] }

/**
 * A card payment taken in the portal: adds the processing fee as its own line (taxed like
 * the rest), marks a draft as sent, and records the payment against the invoice.
 * Safe to retry: a second run finds the fee line and a zero balance and does nothing.
 */
export async function recordCardPayment(invoiceId: string, p: { fee: number; feeLabel: string; amount: number; reference: string; date: string }) {
  const inv = (await call<{ invoice: FullInvoice }>(`/invoices/${encodeURIComponent(invoiceId)}`)).invoice
  const taxId = inv.line_items.find((l) => l.tax_id)?.tax_id
  if (p.fee > 0 && !inv.line_items.some((l) => l.name === p.feeLabel)) {
    await call(`/invoices/${encodeURIComponent(invoiceId)}`, {
      method: 'PUT',
      body: JSON.stringify({
        customer_id: inv.customer_id,
        line_items: [
          ...inv.line_items.map((l) => ({ line_item_id: l.line_item_id, name: l.name, description: l.description, quantity: l.quantity, rate: l.rate, tax_id: l.tax_id || undefined, account_id: l.account_id || undefined })),
          {
            name: p.feeLabel,
            description: 'Added because this invoice was paid by credit card.',
            quantity: 1,
            rate: p.fee,
            ...(adminEnv.zohoAccountId ? { account_id: adminEnv.zohoAccountId } : {}),
            ...(taxId ? { tax_id: taxId } : {}),
          },
        ],
      }),
    })
  }
  if (statusOf(inv) === 'draft') await call(`/invoices/${encodeURIComponent(invoiceId)}/status/sent`, { method: 'POST' })
  const fresh = (await call<{ invoice: FullInvoice }>(`/invoices/${encodeURIComponent(invoiceId)}`)).invoice
  const applied = Math.min(p.amount, fresh.balance ?? p.amount)
  if (applied <= 0) return fresh
  await call('/customerpayments', {
    method: 'POST',
    body: JSON.stringify({
      customer_id: inv.customer_id,
      payment_mode: 'Credit Card',
      amount: p.amount,
      date: p.date,
      reference_number: p.reference.slice(0, 100),
      description: 'Paid by card in the client portal (Stripe).',
      invoices: [{ invoice_id: invoiceId, amount_applied: applied }],
      ...(adminEnv.zohoCardAccountId ? { account_id: adminEnv.zohoCardAccountId } : {}),
    }),
  })
  return fresh
}

/** A full invoice as the retainer import reads it. Amounts in dollars. */
export type RecurringInvoice = ZohoInvoice & { customer_id?: string; date?: string; due_date?: string; sub_total?: number; tax_total?: number; recurring_invoice_id?: string; last_payment_date?: string }

/**
 * Read-only: the invoices Zoho Books generated from one recurring invoice profile, each read in
 * full (the list reply has no sub_total or tax_total). Uses the list filter recurring_invoice_id
 * (a documented GET /invoices parameter); if Zoho refuses it, lists the customer's invoices and
 * keeps the ones whose recurring_invoice_id matches. `known` invoice ids are skipped unread.
 */
export async function listInvoicesForRecurring(profileId: string, customerId?: string, known: Set<string> = new Set()): Promise<RecurringInvoice[]> {
  type Row = ZohoInvoice & { recurring_invoice_id?: string }
  let rows: Row[]
  let filtered = true
  try {
    rows = (await call<{ invoices: Row[] }>('/invoices', {}, { recurring_invoice_id: profileId, per_page: '200' })).invoices ?? []
  } catch (e) {
    if (!customerId) throw e
    rows = (await call<{ invoices: Row[] }>('/invoices', {}, { customer_id: customerId, per_page: '200' })).invoices ?? []
    filtered = false
  }
  const out: RecurringInvoice[] = []
  for (const r of rows) {
    if (known.has(r.invoice_id) || (r.recurring_invoice_id && r.recurring_invoice_id !== profileId)) continue
    const full = (await call<{ invoice: RecurringInvoice }>(`/invoices/${encodeURIComponent(r.invoice_id)}`)).invoice
    // Keep only invoices that came from this profile: one naming another profile never counts,
    // and on the customer-wide fallback one naming none doesn't either.
    if (full.recurring_invoice_id ? full.recurring_invoice_id !== profileId : !filtered) continue
    out.push(full)
  }
  return out
}

export const recurringUrl = (orgId: string, id: string) => `${adminEnv.zohoBooks}/app/${encodeURIComponent(orgId)}#/recurringinvoices/${encodeURIComponent(id)}`

/** A recurring invoice profile, as the Money page's projection reads it. Amounts in dollars. */
export type RecurringProfile = {
  recurring_invoice_id?: string
  recurrence_id?: string
  recurrence_name?: string
  customer_id?: string
  customer_name?: string
  status?: string
  /** days, weeks, months or years. */
  recurrence_frequency?: string
  repeat_every?: number | string
  next_invoice_date?: string
  /** The profile's first invoice date (read from the full profile). */
  start_date?: string
  end_date?: string
  sub_total?: number
  tax_total?: number
  total?: number
}

/** Read-only: the active profiles, each read in full (the list reply may leave amounts out). Throws when Zoho can't be read. */
async function fetchRecurringProfiles(): Promise<RecurringProfile[]> {
  const rows = (await call<{ recurring_invoices: RecurringProfile[] }>('/recurringinvoices', {}, { status: 'active', per_page: '200' })).recurring_invoices ?? []
  const out: RecurringProfile[] = []
  for (const r of rows) {
    if (r.status && r.status.toLowerCase() !== 'active') continue
    // Zoho's list rows carry the id as recurring_invoice_id (recurrence_id is absent there).
    const id = r.recurring_invoice_id ?? r.recurrence_id
    if (!id) continue
    const full = (await call<{ recurring_invoice: RecurringProfile }>(`/recurringinvoices/${encodeURIComponent(id)}`)).recurring_invoice
    if (full && (!full.status || full.status.toLowerCase() === 'active')) out.push(full)
  }
  return out
}

// Cached for an hour so the Money page doesn't call Zoho on every load. Failures aren't cached (they throw).
const cachedProfiles = unstable_cache(fetchRecurringProfiles, ['zoho-recurring-profiles'], { revalidate: 3600 })

/** The active recurring invoice profiles, or null when Zoho Books isn't connected or can't be read. Never throws. */
export async function listRecurringProfiles(): Promise<RecurringProfile[] | null> {
  try {
    if (!(await zohoConnection())) return null
    return await cachedProfiles()
  } catch (e) {
    console.error('[admin] zoho recurring profiles failed', e)
    return null
  }
}

/** Zoho statuses: draft, sent, viewed, overdue, unpaid, partially_paid, paid, void. */
export const statusOf = (inv: ZohoInvoice) => inv.status.toLowerCase()

export const invoiceUrl = (orgId: string, id: string) => `${adminEnv.zohoBooks}/app/${encodeURIComponent(orgId)}#/invoices/${encodeURIComponent(id)}`
