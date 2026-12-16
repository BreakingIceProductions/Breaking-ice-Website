import 'server-only'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { SITE_URL } from '@/lib/site'
import { addInvoiceRecord, addLog, getProject } from '@/admin/data'
import { runStage, stageIndex } from '@/admin/stages'
import { createDraftInvoice, emailInvoice, ensureZohoContact, getInvoice, recordCardPayment, statusOf, zohoConnection } from '@/admin/zoho'
import { portalEnv, portalReady, stripeReady } from './config'
import { addActivity, getPortalSettings, portalClient } from './data'
import { notifyJosh, paidEmail, sendEmail } from './email'
import { methodLabel, type BankMethod } from './pay-methods'
import type { OfficeClient } from '@/admin/types'
import type { PortalPayment, PortalSettings } from './types'

/**
 * Deposits and balances paid in the portal. Each request for money is a `portalPayment`
 * document, paired with a draft invoice in Zoho Books. Clients are pointed to e-Transfer
 * or EFT first: they tell us it's sent, and it shows as paid once Zoho Books has the
 * payment (matched from the bank feed). Paying by card opens Stripe Checkout with the
 * processing fee added; Stripe's reply (the webhook, or the return trip from Checkout)
 * marks it paid and records it in Zoho Books. Only clients with portalPayments on use this.
 */

const FIELDS = `_id, projectId, clientId, kind, label, amount, gst, total, status, createdAt, paidAt, method, receiptUrl, cardFee, cardFeeGst, zohoInvoiceId, zohoInvoiceNumber, payLink, galleryId, galleryTitle,
  "slug": *[_type == "clientProject" && _id == ^.projectId][0].slug.current,
  "projectTitle": coalesce(*[_type == "clientProject" && _id == ^.projectId][0].title, galleryTitle)`

const cents = (n: number) => Math.round(n * 100)
export const round2 = (n: number) => Math.round(n * 100) / 100
export const fmtCad = (n: number) => `$${n.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** GST is only added when the company's GST number is set in the portal settings. */
export const gstFor = (amount: number, settings: Pick<PortalSettings, 'gstNumber'>) => (settings.gstNumber ? round2(amount * 0.05) : 0)

/** Breaking Ice policy: card payments carry a 3% processing fee. */
const FEE_CAP = 3

/** What paying by card adds: the fee on the pre-tax amount, and GST on the fee when the payment itself has GST. */
export function cardFeeFor(p: Pick<PortalPayment, 'amount' | 'gst'>, settings: Pick<PortalSettings, 'gstNumber' | 'cardFeePercent'>) {
  const pct = Math.min(Math.max(Number(settings.cardFeePercent) || 0, 0), FEE_CAP)
  const fee = round2((p.amount * pct) / 100)
  const gst = p.gst ? gstFor(fee, settings) : 0
  return { pct, fee, gst, added: round2(fee + gst) }
}

export const feeLabel = (pct: number) => `Credit card processing fee (${pct}%)`

/** What to put in the e-Transfer message or EFT memo so the payment can be matched. */
export const payReference = (p: PortalPayment) => p.zohoInvoiceNumber ?? `${p.projectTitle ?? 'Project'} ${p.label}`

/** What a payment is for, in Josh's notes: the project, or "monthly retainer" for a retainer invoice (no project). */
const forWhat = (p: Pick<PortalPayment, 'kind' | 'projectTitle'>) => p.projectTitle ?? (p.kind === 'retainer' ? 'Monthly retainer' : 'Project')

/** Where Josh opens a payment in the back office: the project's Money tab, the gallery for photos, or the client page for a retainer payment. */
const adminLink = (p: Pick<PortalPayment, 'projectId' | 'clientId' | 'galleryId'>) =>
  p.projectId ? `${SITE_URL}/admin/projects/${p.projectId}?tab=money` : p.galleryId ? `${SITE_URL}/admin/galleries/${encodeURIComponent(p.galleryId)}#requests` : `${SITE_URL}/admin/clients/${encodeURIComponent(p.clientId)}`

/** The project log, when there's a project (retainer payments have none). */
const logFor = (p: Pick<PortalPayment, 'projectId'>, text: string, kind: string) => (p.projectId ? addLog(p.projectId, text, kind) : Promise.resolve())

export async function paymentsForClients(clientIds: string[]): Promise<PortalPayment[]> {
  if (!portalReady() || !clientIds.length) return []
  return (await portalClient.fetch<PortalPayment[]>(`*[_type == "portalPayment" && clientId in $ids && status != "canceled"] | order(createdAt asc){${FIELDS}}`, { ids: clientIds })) ?? []
}

export async function paymentsForProject(projectId: string): Promise<PortalPayment[]> {
  if (!portalReady()) return []
  return (await portalClient.fetch<PortalPayment[]>(`*[_type == "portalPayment" && projectId == $id] | order(createdAt asc){${FIELDS}}`, { id: projectId })) ?? []
}

export async function getPayment(id: string) {
  return portalClient.fetch<(PortalPayment & { _rev: string; sessionId?: string }) | null>(`*[_type == "portalPayment" && _id == $id][0]{..., ${FIELDS}}`, { id })
}

/** Asks for money. The deposit has a fixed id, so signing twice can't ask twice. */
export async function createPayment(p: { projectId: string; clientId: string; kind: PortalPayment['kind']; label: string; amount: number }) {
  const [settings, noGst] = await Promise.all([
    getPortalSettings(),
    portalClient.fetch<boolean | null>(`*[_id == $id][0].noGst`, { id: p.clientId }),
  ])
  const amount = round2(p.amount)
  const gst = noGst ? 0 : gstFor(amount, settings)
  const _id = p.kind === 'deposit' ? `pay-${p.projectId}-deposit` : `pay-${p.projectId}-${Date.now().toString(36)}`
  const doc = { _id, _type: 'portalPayment', projectId: p.projectId, clientId: p.clientId, kind: p.kind, label: p.label, amount, gst, total: round2(amount + gst), status: 'due', createdAt: new Date().toISOString() }
  const created = await portalClient.createIfNotExists(doc)
  await linkZohoInvoice(created as unknown as PortalPayment).catch((e) => console.error('[portal] zoho invoice link failed', e))
  return created
}

/**
 * Asks for money for photos picked in a sale gallery. There's no project: the payment belongs to the
 * gallery. One per request (fixed id), so pressing the button twice can't ask twice.
 */
export async function createPhotoPayment(p: { orderId: string; clientId: string; galleryId: string; galleryTitle: string; count: number; amount: number }) {
  const [settings, noGst] = await Promise.all([
    getPortalSettings(),
    portalClient.fetch<boolean | null>(`*[_id == $id][0].noGst`, { id: p.clientId }),
  ])
  const amount = round2(p.amount)
  const gst = noGst ? 0 : gstFor(amount, settings)
  const _id = `pay-photos-${p.orderId.replace(/[^\w]/g, '-')}`
  const doc = {
    _id, _type: 'portalPayment', clientId: p.clientId, galleryId: p.galleryId, galleryTitle: p.galleryTitle, kind: 'photos',
    orderId: p.orderId, label: `${p.count} ${p.count === 1 ? 'photo' : 'photos'}`, amount, gst, total: round2(amount + gst), status: 'due', createdAt: new Date().toISOString(),
  }
  const created = (await portalClient.createIfNotExists(doc)) as unknown as PortalPayment
  // Only clients who pay in the portal see payments there.
  await portalClient.patch(p.clientId).set({ portalPayments: true }).commit()
  let invoiced = false
  try {
    invoiced = Boolean(await linkZohoInvoice(created))
  } catch (e) {
    console.error('[portal] zoho invoice link failed', e)
  }
  return { payment: created, invoiced }
}

type PhotoOrder = { viewerName?: string; viewerEmail?: string; names?: string[]; license?: { id: string } }

/** The request a photo payment is for. */
const photoOrder = (payId: string) =>
  portalClient.fetch<PhotoOrder | null>(`*[_type == "galleryOrder" && _id == *[_type == "portalPayment" && _id == $id][0].orderId][0]{viewerName, viewerEmail, names, license}`, { id: payId }, { cache: 'no-store' })

/** Has Zoho Books email a photo payment's invoice to the buyer (and the client's billing address, if it has another one). Throws if it can't. */
export async function sendPhotoInvoice(paymentId: string, buyer: string) {
  const pay = await getPayment(paymentId)
  if (!pay) throw new Error('payment not found')
  const invoiceId = await linkZohoInvoice(pay)
  if (!invoiceId) throw new Error('Zoho Books isn’t connected')
  const billing = await portalClient.fetch<string | null>(`*[_id == $id][0].billingEmail`, { id: pay.clientId })
  await emailInvoice(invoiceId, [...new Set([buyer, billing ?? ''].map((e) => e.trim().toLowerCase()).filter(Boolean))])
}

/** The draft invoice for a photo payment: same as a project's, but made out from the client alone. */
async function linkPhotoInvoice(pay: PortalPayment) {
  const client = await portalClient.fetch<OfficeClient | null>(`*[_type == "client" && _id == $id][0]{_id, organizationName, contacts[]{_key, name, email, role}, billingEmail, noGst}`, { id: pay.clientId })
  if (!client) return
  const title = pay.galleryTitle ?? 'Photos'
  const order = await photoOrder(pay._id)
  const count = order?.names?.length
  const inv = await createDraftInvoice(await ensureZohoContact(client), {
    name: 'Photos',
    description: [`${title}: ${pay.label}`, ...(order?.names ?? []), ...(order?.license ? [`License ${order.license.id}`] : [])].join('\n').slice(0, 1900),
    amount: pay.amount,
    ...(count ? { quantity: count } : {}),
    reference: `${title} · Photos ${pay._id.slice(-6)}`,
    noTax: client.noGst,
  })
  await portalClient.patch(pay._id).set({ zohoInvoiceId: inv.invoice_id, ...(inv.invoice_number ? { zohoInvoiceNumber: inv.invoice_number } : {}) }).commit()
  return inv.invoice_id
}

/**
 * Pairs a payment with its draft invoice in Zoho Books. Deposits and balances use the same
 * reference the back office uses when a project is booked or delivered, so they share one draft.
 */
async function linkZohoInvoice(pay: PortalPayment) {
  if (pay.kind === 'photos' && !pay.zohoInvoiceId) return (await zohoConnection()) ? linkPhotoInvoice(pay) : undefined
  // Retainer payments arrive with their Zoho invoice already (Zoho made it), so only project payments get here.
  if (pay.zohoInvoiceId || !pay.projectId || !(await zohoConnection())) return pay.zohoInvoiceId
  const project = await getProject(pay.projectId)
  if (!project) return
  const what = pay.kind === 'deposit' ? 'Deposit' : pay.kind === 'balance' ? 'Balance' : pay.label
  const contact = await ensureZohoContact(project.client)
  const inv = await createDraftInvoice(contact, {
    name: what,
    description: `${project.title}: ${what.toLowerCase()}`,
    amount: pay.amount,
    reference: `${project.title} · ${what}${pay.kind === 'other' ? ` ${pay._id.slice(-6)}` : ''}`,
    noTax: project.client.noGst,
  })
  await portalClient.patch(pay._id).set({ zohoInvoiceId: inv.invoice_id, ...(inv.invoice_number ? { zohoInvoiceNumber: inv.invoice_number } : {}) }).commit()
  if (!(project.office.invoices ?? []).some((i) => i.id === inv.invoice_id)) {
    await addInvoiceRecord(project._id, {
      kind: pay.kind === 'deposit' ? 'deposit' : 'final',
      id: inv.invoice_id,
      number: inv.invoice_number,
      amount: pay.amount,
      status: statusOf(inv),
      outstanding: inv.balance ?? pay.amount,
      createdAt: new Date().toISOString(),
    })
  }
  return inv.invoice_id
}

/** The client says an e-Transfer or EFT is on its way. It shows as paid once Zoho Books has it. */
export async function markSent(pay: PortalPayment, method: BankMethod) {
  if (pay.status !== 'due') return
  await portalClient.patch(pay._id).set({ status: 'processing', method }).commit()
  await logFor(pay, `Client says the ${pay.label.toLowerCase()} (${fmtCad(pay.total)}) is on its way by ${methodLabel(method)}`, 'payment')
  const line = `${pay.label} sent by ${methodLabel(method)}: ${fmtCad(pay.total)} · ${forWhat(pay)}. Reference ${payReference(pay)}.`
  const admin = adminLink(pay)
  await notifyJosh(`📨 ${line} ${admin}`)
  await sendEmail({
    to: [portalEnv.replyTo],
    subject: `${pay.label} sent by ${methodLabel(method)}: ${forWhat(pay)}`,
    text: `${line}\n\nThe client says it's on its way. Once it's in, mark it paid in the back office (or it shows as paid when Zoho Books has it)${pay.kind === 'deposit' ? ', and the project moves to Booked' : ''}.\n\n${admin}`,
    html: `<p>${esc(line)}</p><p>The client says it’s on its way. Once it’s in, mark it paid in the back office (or it shows as paid when Zoho Books has it)${pay.kind === 'deposit' ? ', and the project moves to Booked' : ''}.</p><p><a href="${admin}">Open ${pay.projectId ? 'the project' : pay.galleryId ? 'the gallery' : 'the client'}</a></p>`,
  }).catch((e) => console.error('[portal] payment-sent email to Josh failed', e))
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** A paid deposit books the project, if signing didn't already. Safe to run twice. */
export async function bookOnDeposit(pay: Pick<PortalPayment, 'kind' | 'projectId'>) {
  if (pay.kind !== 'deposit' || !pay.projectId) return
  const p = await getProject(pay.projectId)
  if (!p || stageIndex(p.pipelineStage) >= stageIndex('booked')) return
  const results = await runStage(p, 'booked')
  await addLog(p._id, `Deposit paid, so the project is booked${results.some((r) => !r.ok) ? ` (${results.filter((r) => !r.ok).length} step(s) failed)` : ''}`, 'stage')
}

/**
 * Runs with the scheduler: an invoice paid in Zoho Books (an e-Transfer or EFT matched from
 * the bank feed, or a payment recorded by hand) marks its portal payment paid.
 */
export async function syncPaymentsFromZoho() {
  const log: string[] = []
  if (!portalReady() || !(await zohoConnection().catch(() => null))) return log
  const open = await portalClient.fetch<(PortalPayment & { _rev: string })[]>(`*[_type == "portalPayment" && status in ["due", "processing"] && defined(zohoInvoiceId)]{_rev, ${FIELDS}}`)
  for (const pay of open ?? []) {
    try {
      const inv = await getInvoice(pay.zohoInvoiceId!)
      if (!inv || statusOf(inv) !== 'paid') continue
      const method = pay.method && pay.method !== 'card' ? pay.method : 'bank'
      await portalClient.patch(pay._id).ifRevisionId(pay._rev).set({ status: 'paid', paidAt: new Date().toISOString(), method }).commit()
      await announce({ ...pay, status: 'paid', method }, false)
      log.push(`payment ${pay.label} · ${forWhat(pay)}: paid in Zoho Books`)
    } catch (e) {
      log.push(`payment sync failed for ${pay.label} · ${forWhat(pay)}: ${String(e).slice(0, 120)}`)
    }
  }
  return log
}

/* ── Stripe (plain REST, no SDK) ───────────────────────────────────────── */

type Params = Record<string, unknown>
function form(params: Params, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue
    const key = prefix ? `${prefix}[${k}]` : k
    if (Array.isArray(v)) v.forEach((item, i) => (typeof item === 'object' ? form(item as Params, `${key}[${i}]`, out) : out.append(`${key}[${i}]`, String(item))))
    else if (typeof v === 'object') form(v as Params, key, out)
    else out.append(key, String(v))
  }
  return out
}

async function stripe<T>(path: string, params?: Params, method: 'GET' | 'POST' = 'POST'): Promise<T> {
  const body = params ? form(params) : undefined
  const url = `https://api.stripe.com/v1/${path}${method === 'GET' && body ? `?${body}` : ''}`
  const r = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${portalEnv.stripeSecret}`, ...(method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
    body: method === 'POST' ? body : undefined,
    cache: 'no-store',
  })
  const j = await r.json()
  if (!r.ok) throw new Error(`Stripe ${path}: ${j?.error?.message ?? r.status}`)
  return j as T
}

export const stripeTestMode = () => portalEnv.stripeSecret.startsWith('sk_test_') || portalEnv.stripeSecret.startsWith('rk_test_')

type CheckoutSession = {
  id: string
  url?: string
  amount_total?: number
  status: 'open' | 'complete' | 'expired'
  payment_status: 'paid' | 'unpaid' | 'no_payment_required'
  metadata?: Record<string, string>
  payment_intent?: { id: string; payment_method_types?: string[]; latest_charge?: { receipt_url?: string; payment_method_details?: { type?: string } } } | string | null
}

/** Opens Stripe Checkout for one payment: card only, with the processing fee (and its GST) added. */
export async function startCheckout(p: PortalPayment, who: { email: string; org: string }, origin: string, backPath: string) {
  if (!stripeReady()) throw new Error('stripe-off')
  const fee = cardFeeFor(p, await getPortalSettings())
  const what = p.kind === 'retainer' ? `${p.label}${p.zohoInvoiceNumber ? ` · Invoice ${p.zohoInvoiceNumber}` : ''}` : `${p.label} · ${p.projectTitle ?? 'Project'}`
  const items: Params[] = [{ quantity: 1, price_data: { currency: 'cad', unit_amount: cents(p.amount), product_data: { name: what } } }]
  if (fee.fee) items.push({ quantity: 1, price_data: { currency: 'cad', unit_amount: cents(fee.fee), product_data: { name: feeLabel(fee.pct) } } })
  const gst = round2((p.gst ?? 0) + fee.gst)
  if (gst) items.push({ quantity: 1, price_data: { currency: 'cad', unit_amount: cents(gst), product_data: { name: 'GST (5%)' } } })
  // projectId is undefined for a retainer payment; form() skips it.
  const meta = { paymentId: p._id, projectId: p.projectId, cardFee: String(fee.fee), cardFeeGst: String(fee.gst), cardFeePct: String(fee.pct) }
  const s = await stripe<CheckoutSession>('checkout/sessions', {
    mode: 'payment',
    payment_method_types: ['card'],
    line_items: items,
    customer_email: who.email,
    client_reference_id: p._id,
    metadata: meta,
    payment_intent_data: { description: `${what} · ${who.org}`, metadata: meta, receipt_email: who.email },
    // A retainer payment has no project page to come back to, so the return trip is told where it started.
    success_url: `${origin}/api/portal/pay/return?session_id={CHECKOUT_SESSION_ID}${p.projectId ? '' : `&back=${encodeURIComponent(backPath)}`}`,
    cancel_url: `${origin}${backPath}`,
  })
  await portalClient.patch(p._id).set({ sessionId: s.id }).commit()
  return s.url!
}

/**
 * Records what happened in Checkout. Safe to call more than once (the webhook and the
 * return trip both do): the side effects run only when the status actually changes.
 */
export async function settleSession(sessionId: string): Promise<PortalPayment | null> {
  const s = await stripe<CheckoutSession>(`checkout/sessions/${sessionId}`, { expand: ['payment_intent.latest_charge'] }, 'GET')
  const id = s.metadata?.paymentId
  if (!id) return null
  const pay = await getPayment(id)
  if (!pay) return null
  const pi = typeof s.payment_intent === 'object' ? s.payment_intent : null
  const next: PortalPayment['status'] | null = s.payment_status === 'paid' ? 'paid' : s.status === 'complete' ? 'processing' : null
  if (!next || pay.status === next || pay.status === 'paid' || pay.status === 'canceled') return pay
  const method = pi?.latest_charge?.payment_method_details?.type ?? pi?.payment_method_types?.[0]
  const receiptUrl = pi?.latest_charge?.receipt_url
  const cardFee = Number(s.metadata?.cardFee) || 0
  const cardFeeGst = Number(s.metadata?.cardFeeGst) || 0
  try {
    await portalClient
      .patch(pay._id)
      .ifRevisionId(pay._rev)
      .set({
        status: next,
        sessionId,
        ...(next === 'paid' ? { paidAt: new Date().toISOString() } : {}),
        ...(method ? { method } : {}),
        ...(receiptUrl ? { receiptUrl } : {}),
        ...(pi ? { paymentIntent: pi.id } : {}),
        ...(cardFee ? { cardFee, cardFeeGst } : {}),
      })
      .commit()
  } catch {
    // Someone else (the webhook or the return trip) recorded it first.
    return getPayment(id)
  }
  const charged = s.amount_total ? s.amount_total / 100 : round2(pay.total + cardFee + cardFeeGst)
  const done = { ...pay, status: next, receiptUrl, cardFee, cardFeeGst }
  await announce({ ...done, total: charged }, next === 'processing')
  if (next === 'paid') await recordCardInZoho(done, charged, Number(s.metadata?.cardFeePct) || 0, pi?.id ?? sessionId)
  return done
}

/** Adds the card fee to the Zoho Books invoice and records the payment. Tells Josh if it can't. */
async function recordCardInZoho(pay: PortalPayment, charged: number, pct: number, reference: string) {
  try {
    const invoiceId = await linkZohoInvoice(pay)
    if (!invoiceId) return
    await recordCardPayment(invoiceId, { fee: pay.cardFee ?? 0, feeLabel: feeLabel(pct), amount: charged, reference: `Stripe ${reference}`, date: new Date().toISOString().slice(0, 10) })
    await logFor(pay, `${pay.label}: card payment and processing fee recorded in Zoho Books`, 'payment')
  } catch (e) {
    console.error('[portal] zoho card payment failed', e)
    await notifyJosh(`⚠️ ${pay.label} was paid by card (${fmtCad(charged)}) but couldn’t be recorded in Zoho Books. Add the ${fmtCad(pay.cardFee ?? 0)} card fee and record the payment by hand. ${String(e).slice(0, 140)}`)
  }
}

/** A failed bank debit puts the payment back to due. */
export async function failSession(sessionId: string) {
  const s = await stripe<CheckoutSession>(`checkout/sessions/${sessionId}`, undefined, 'GET')
  const pay = s.metadata?.paymentId ? await getPayment(s.metadata.paymentId) : null
  if (!pay || pay.status === 'paid') return
  await portalClient.patch(pay._id).set({ status: 'due' }).commit()
  await logFor(pay, `${pay.label} bank payment failed; it’s due again`, 'payment')
  await notifyJosh(`⚠️ Bank payment failed: ${pay.label} · ${forWhat(pay)} (${fmtCad(pay.total)}). ${adminLink(pay)}`)
}

async function announce(pay: PortalPayment, processing: boolean) {
  const amount = fmtCad(pay.total)
  if (!processing && pay.projectId) await addActivity(pay.projectId, `${pay.label} paid`, 'approved')
  if (!processing) await bookOnDeposit(pay).catch((e) => console.error('[portal] booking on deposit failed', e))
  await logFor(pay, processing ? `${pay.label} (${amount}) paid by bank debit; clearing` : `${pay.label} paid: ${amount}${pay.method ? ` by ${methodLabel(pay.method)}` : ''}${pay.cardFee ? `, incl. ${fmtCad(round2(pay.cardFee + (pay.cardFeeGst ?? 0)))} card fee` : ''}`, 'payment')
  await notifyJosh(`${processing ? '⏳' : '💸'} ${pay.label} ${processing ? 'started by bank debit' : 'paid'}: ${amount} · ${forWhat(pay)}. ${adminLink(pay)}`)
  // Retainer invoices come from Zoho Books, which does its own emailing (and Stripe sends a card
  // receipt), so the portal stays quiet: no paid email to the client for a retainer payment.
  if (pay.kind === 'retainer') return
  try {
    const settings = await getPortalSettings()
    const client = await portalClient.fetch<{ organizationName: string; contacts?: { name: string; email: string; getsEmails?: boolean }[] } | null>(`*[_id == $id][0]{organizationName, contacts}`, { id: pay.clientId })
    // Someone who checked out on their own hears about their own purchase; other payments go to the client's usual contacts.
    const bought = pay.kind === 'photos' ? await photoOrder(pay._id) : null
    const to = bought?.license && bought.viewerEmail && client ? [{ name: bought.viewerName || client.organizationName, email: bought.viewerEmail }] : (client?.contacts ?? []).filter((c) => c.email && c.getsEmails !== false)
    for (const c of to) {
      await sendEmail({
        to: [c.email],
        bcc: settings.copyTo ? [settings.copyTo] : undefined,
        ...paidEmail({ name: c.name.split(' ')[0], projectTitle: pay.projectTitle ?? 'your project', org: client!.organizationName, label: pay.label, total: pay.total, processing, receiptUrl: pay.receiptUrl, portalUrl: pay.galleryId ? `${SITE_URL}/portal/galleries/${encodeURIComponent(pay.galleryId)}` : `${SITE_URL}/portal/${pay.slug ?? ''}#billing`, signOff: settings.signOff }),
      }, { kind: 'paid', projectId: pay.projectId, clientId: pay.clientId, summary: `${pay.label} · ${fmtCad(pay.total)}${processing ? ' (clearing)' : ''}` })
    }
  } catch (e) {
    console.error('[portal] payment email failed', e)
  }
}

/** Checks the Stripe-Signature header (v1 scheme, 5-minute tolerance). */
export function verifyWebhook(payload: string, header: string | null) {
  const secret = portalEnv.stripeWebhookSecret
  if (!secret || !header) return false
  const parts = Object.fromEntries(header.split(',').map((x) => x.split('=') as [string, string]).filter(([k]) => k === 't')) as { t?: string }
  const sigs = header.split(',').filter((x) => x.startsWith('v1=')).map((x) => x.slice(3))
  if (!parts.t || !sigs.length || Math.abs(Date.now() / 1000 - Number(parts.t)) > 300) return false
  const expected = createHmac('sha256', secret).update(`${parts.t}.${payload}`).digest('hex')
  return sigs.some((sig) => sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected)))
}
