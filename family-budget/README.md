# Family Budget

A private, iPhone-first family money app: snap receipts and bills, see where the money goes,
set monthly budgets, and give the kids their own Spend / Save / Give jars.

- **Scan** — opens straight to the camera. Claude reads the receipt or bill (merchant, total, date,
  tax, line items, due date), picks a category and adds search tags. Remembers your corrections per store.
  PDFs of bills work too.
- **Summary** — spending so far vs last month, budget ring, spending pace, where it went,
  12-month trend, savings per month, daily heat map, day-of-week pattern, who spent, top places, bills due.
- **Activity** — everything by month. One search box understands stores, `#tags`, amounts (`42.10`),
  months (`march`) and years. Swipe left to delete (with Undo).
- **Budgets** — monthly limit per category, Fitness-style rings, "safe to spend per day",
  one-tap budgets suggested from your last 3 months.
- **Kids** — picture-first screen for young children with read-aloud, jars, a savings goal,
  chores that earn money, and an "I got money" coin/bill pad. Everything a child does waits for a
  grown-up's approval. Weekly allowance is added automatically and split between jars.
- **Import / Export** — bank CSV import (auto-detects columns, skips duplicates, sorts with Claude)
  and a full CSV export.
- **Sign-in** — Face ID / Touch ID passkeys. No passwords. The second adult joins with an invite link.

## Deploy on Vercel (about 10 minutes)

1. **New project** → import this GitHub repo → set **Root Directory** to `family-budget`.
2. **Storage → Create → Neon Postgres** and connect it to the project (adds `DATABASE_URL`).
   Tables are created automatically on first visit.
3. Optional: **Storage → Create → Blob** (adds `BLOB_READ_WRITE_TOKEN`) to keep receipt photos in
   private Blob storage instead of Postgres.
4. **Settings → Environment Variables**:
   - `SESSION_SECRET` — a long random string (`openssl rand -base64 32`)
   - `ANTHROPIC_API_KEY` — from console.anthropic.com (each scan costs roughly 1–2¢)
5. Deploy, open the site on your iPhone in Safari, create the family with Face ID, then
   **Share → Add to Home Screen**.
6. In the app: **Settings → Invite Someone** and send the link to your partner.

Only one family can be created per deployment. Once it exists, the setup screen is replaced by sign-in.

## Run locally

```bash
cd family-budget
npm install
npm run dev            # http://localhost:3000 — uses a built-in file database in .data/
```

To fill the local database with a year of sample data and sign in, open
`http://localhost:3000/api/dev/seed` (development only — disabled whenever `DATABASE_URL` is set or
on Vercel). Face ID passkeys work on `localhost` in Safari and Chrome.

## Design

Built to Apple's Human Interface Guidelines: SF system font and type ramp, iOS system colours
(light and dark), translucent bars, inset grouped lists, collapsing large titles, sheets, swipe
actions, 44 pt targets. See `audits/` for the three design audit rounds (76 → 88 → 91 / 100).

## Tech

Next.js (App Router) · React · Postgres (Neon; PGlite locally) · Claude Opus 5.5 vision with
structured outputs for reading receipts · SimpleWebAuthn passkeys · hand-built SVG charts.
