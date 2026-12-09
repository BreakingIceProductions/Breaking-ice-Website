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

Clients sign in with an emailed link or 6-digit code (`src/portal/auth.ts`). A password is optional:
once signed in, they set one under **Password and sign-in** (`/portal/account`) and can then pick
“Use a password instead” on the sign-in page. Josh never sees or sets passwords.

- Hashed with scrypt (`src/portal/passwords.ts`), stored in `portal-pw.<sha256 of email>` records in the portal dataset.
  Ids with a dot are never served without a token; the type is deliberately not in the Studio schema.
- Setting a first password, or one without knowing the old one, needs an email sign-in in the last 15 minutes
  (the page sends a code for that). Forgetting a password = sign in by email and set a new one.
- Every set, change or removal emails the client a notice. Wrong passwords share the 10-an-hour cap with codes.
- Removing a contact in the Studio still locks them out, password or not.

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
