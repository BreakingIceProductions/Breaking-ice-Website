# Breaking Ice Productions: website

Next.js 16 (App Router) + Sanity, deployed on Vercel.

- **Site:** `src/app/(site)/…`, one folder per page.
- **Content editor (Sanity Studio):** `/studio` on the same site. Schemas live in `src/sanity/schemaTypes`.
- **Brand:** tokens and component styles in `src/app/globals.css`, from the Breaking Ice design system (navy, copper, Archivo Expanded, Newsreader Italic). Logo and pattern files in `public/brand`.
- **Sample content:** `src/lib/samples.ts` fills every page while Sanity is empty. Anything you publish in the Studio replaces it.

## Run locally

```bash
npm install
npm run dev     # http://localhost:3000, Studio at /studio
```

## Environment variables

See `.env.example`. `SITE_PASSWORD` turns on the pre-launch password lock.

## Contact form

`src/app/api/contact/route.ts` sends each enquiry to whichever destinations are configured
(email via Resend, Slack, Google Sheet; see `.env.example`). With none configured the form says
it isn't switched on and offers a pre-filled email instead. Spam: hidden honeypot field,
a 3-second minimum, and a light per-IP rate limit.

## Analytics

Vercel Web Analytics (page views) plus custom events: `Contact form sent`, `Contact form failed`,
`Booking link click`, `Email click`, `Phone click`, `Video play`. Enable Web Analytics on the
project in Vercel to start recording; custom events need Vercel Pro.

## Client sign-in and passwords

Clients sign in with **email + password** (`/portal/sign-in`). The emailed link / 6-digit code is the
“forgot your password” route. After an email sign-in, anyone without a password is asked to set one
(`/portal/set-password`, skippable). They change it later under **Password and sign-in** (`/portal/account`).

- **Admin reset** (for clients whose company blocks our emails): Back office → People → the client contact →
  *Portal password* → **Reset password** / **Give them a password**. That makes a temporary password
  (e.g. `k7mq-x4tp-9wzr`), shown once, good for 7 days. Josh sends it himself (text, phone, Teams).
  Signing in with it opens only the “choose your password” page; every other page and API refuses it.
  *Remove password* is there too. Josh never sees the passwords clients choose.
- Hashed with scrypt (`src/portal/passwords.ts`), stored in `portal-pw.<sha256 of email>` records in the portal dataset.
  Ids with a dot are never served without a token; the type is deliberately not in the Studio schema.
- Changing a password needs the current one, or an email sign-in in the last 15 minutes. Each change emails the client a notice.
- Wrong passwords share the 10-an-hour cap per address with codes. Removing a contact in the Studio still locks them out.

## Back office

`/admin` is the private back office: dashboard, projects by pipeline stage, and a project page.
Sign-in is the same email link + code as the client portal, limited to `ADMIN_EMAILS`.

- **Data:** extra fields on each client project in the Studio (Client portal → Client project → “Back office (private)” tab).
  The portal only reads the fields it names, so none of these reach clients. Leads and quotes are hidden from the portal until booked.
- **Stage changes** (`src/admin/stages.ts`) show a preview of every step, then run only what you confirm:
  TickTick checklist, Google Calendar dates, Zoho Books draft invoices (deposit when booked, balance when delivered) and the portal status.
- **Keeping in sync:** the 10-minute scheduler also moves calendar events and TickTick due dates when dates change,
  and pulls invoice statuses back from Zoho Books (`src/admin/sync.ts`).
- **Setup:** `/admin/settings` walks through Zoho Books, TickTick and Google Calendar. Tokens are stored encrypted in the private dataset.
- **Locally** without a Sanity token, `/admin` shows sample projects and saves nothing.

## Pre-launch switches to flip on launch day

1. Remove `SITE_PASSWORD` in Vercel.
2. `src/app/robots.ts`: allow `/`, disallow `/studio`, add the sitemap.
3. `src/app/layout.tsx`: remove `robots: { index: false }`.
4. `next.config.ts`: remove the `X-Robots-Tag` header.
5. `src/app/(site)/layout.tsx`: remove the preview ribbon.
