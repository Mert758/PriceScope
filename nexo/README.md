# NEXO

> **Frozen on 25 December 2026.** The site is offline, the database is paused, nothing is built automatically. To bring it back:
> 1. Resume the Supabase project `yyihqblbiipwvbvsowlg` in its dashboard (possible for one year after pausing).
> 2. Revert the commit "NEXO: frozen" on `main`, which publishes the files again.
> 3. Upload `cloudflare/_worker.js` to the Cloudflare Pages project `nexooffice`.

NEXO turns business data into better business decisions. It is a web app for small businesses: profit and loss,
product profitability, customers, cash flow forecast, recommendations and an AI analyst, in English, Turkish, German,
Spanish and Arabic. It is independent of PriceScope, which lives in the same repository.

Türkçe kurulum özeti: [KURULUM.md](KURULUM.md)

## Try it

```bash
cd nexo
npm install
npm run dev
```

Open http://127.0.0.1:5173/demo. The demo is a fictional restaurant and needs no account, database or key.

## Publishing

The site is https://nexooffice.pages.dev/ (Cloudflare Pages project `nexooffice`). On every push to `main`, `.github/workflows/pages.yml`
runs `npm run build:domain` and publishes the files; the worker `cloudflare/_worker.js` hands them out under that address within two
minutes. It only has to be uploaded again when it changes itself. The database is the Supabase project `yyihqblbiipwvbvsowlg`.
`tests/e2e/smoke.mjs` checks an installation by hand: it opens a throwaway account, uses it and deletes it (`BASE_URL=... node tests/e2e/smoke.mjs`).

### Own domain and search engines

`VITE_SITE_URL` in `.env.production` is the public address. Canonical links, language versions, the sitemap, invitation links and the
installed apps follow it. On a host with its own domain (Vercel, Cloudflare Pages, Netlify) the build command is `npm run build:domain`
and the folder is `dist`. Only the start page in five languages, the demo, contact and legal pages may appear in search results.

## Own AI accounts

A business can connect its own Anthropic, OpenAI, Google or ElevenLabs account to a department, or one account to all of them.
The server function `connections` checks the key with the provider and stores it in Supabase Vault; the browser only ever gets
the last four characters. `ai-analyst` uses the department's account first, then the operator's key, then the built-in rules.
Questions through an own account do not count against the plan. Everything is in `functions/_shared/providers.ts`.

## Social media

The department `social` connects networks with the business's own accounts: Buffer (one key for Instagram, Facebook, TikTok, LinkedIn,
X, Threads, Bluesky and Mastodon) and Telegram (the business's own bot). The function `social` checks the key, keeps it in the vault and
publishes only what a person has just confirmed. `social_posts` records every attempt. YouTube, Pinterest and Google Business need
details that are entered in Buffer, so they are listed but not offered.

## Payment through Shopify

The administrator pastes one product link per plan and the webhook signing secret under Administration, Payment method.
Customers buy the monthly subscription in that store. `shopify-webhook` checks the signature of each paid order and opens the
account for one more month; three days after the last paid day it closes. Unknown e-mail addresses can be connected with the
order number. Stripe remains as an alternative and is only used when no store is connected.

## Dark mode: NEXUS

Dark mode replaces the interface with a command centre: an AI core, 21 departments, a decision centre, tasks and one command
line. It lives in `src/nexus/` and `src/pages/nexus/`. Light mode stays as it is. Rules it follows:

- A department is a lens on the business's own records (`src/nexus/departments.ts`). Five have no figures of their own and say so.
- Stages and times of a command are measured, the activity stream contains only things that happened.
- Approving a decision creates a task. Nothing is paid, ordered or sent.

The office floor (`src/nexus/office.ts` decides, `office-floor.tsx` draws) shows one small person per department. The people are
decoration and the page says so; the orange mark and the run to the desk during a command are real.

To add a department: one entry in `departments.ts`, an icon, and its texts in `src/i18n/nexus/`.

## How it is built

| Folder | Content |
|---|---|
| `supabase/functions/_shared/engine/` | All calculations: ledger, products, customers, forecast, recommendations, built-in analyst. Plain TypeScript, used by the browser **and** the server functions, so both always show the same figures. |
| `supabase/migrations/` | Database: tables, row level security, server-side operations |
| `supabase/functions/` | `ai-analyst` (language model), `billing` and `stripe-webhook` (payments) |
| `src/data/` | One storage interface with two implementations: demo (browser) and live (Supabase). Import and file reading. |
| `src/pages/`, `src/components/` | Interface |
| `src/i18n/` | Texts. `en.ts` is the source; the type check fails if another language misses a key. |

The language model never calculates. It calls tools that return finished figures from the engine, and each answer shows
the data it used. Without a model, the built-in analyst answers a fixed set of topics from rules, and the page says so.

## What needs your own accounts

| Feature | Without configuration | Needs |
|---|---|---|
| Demo, all analysis pages, import, reports | works | nothing |
| Accounts, saved data, admin panel | sign-up page explains that it is not connected | Supabase project |
| E-mails for password reset | Supabase delivers only to the project's own team | an SMTP provider in Supabase |
| Confirmed e-mail addresses at sign-up | accounts open at once, marked as unchecked | SMTP, then the secret `EMAIL_CONFIRMATION=on` |
| AI analyst with a language model | built-in analysis answers | Anthropic API key |
| Paid plans | trial works, buttons are disabled with an explanation | Stripe account |

## Go live

1. Create a **separate** Supabase project (not the PriceScope one), then connect this folder and create the database:
   ```bash
   npx supabase login
   npx supabase link --project-ref YOUR-REF
   npx supabase db push
   ```
2. In the Supabase dashboard under Authentication: set the site URL to your domain, add `https://your-domain/**` to the
   redirect URLs, keep "Confirm email" on, set the minimum password length to 10, and enter your SMTP provider.
3. Deploy the server functions:
   ```bash
   npx supabase functions deploy
   ```
4. Store the secret keys. They stay on the server:
   ```bash
   npx supabase secrets set SITE_URL=https://your-domain
   npx supabase secrets set ANTHROPIC_API_KEY=...
   npx supabase secrets set STRIPE_SECRET_KEY=... STRIPE_WEBHOOK_SECRET=...
   ```
   `ANTHROPIC_MODEL` is optional; the default is set in `ai-analyst/index.ts`. Check the data retention terms of the model
   you choose, because questions and calculated figures are sent to it.
5. In Stripe, add a webhook to `https://YOUR-REF.supabase.co/functions/v1/stripe-webhook` with the events
   `checkout.session.completed` and `customer.subscription.created`, `.updated`, `.deleted`. Activate the customer portal.
   Products and prices are created by NEXO from the plans in the admin panel. Use Stripe's test keys first.
6. Copy `.env.example` to `.env.production.local`, fill it in, run `npm run build`, and publish `dist/`. Rules for Vercel
   (`vercel.json`), Netlify and Cloudflare Pages (`public/_redirects`, `_headers`) are included.
7. Sign up in your own app, then make yourself administrator in the Supabase SQL editor:
   ```sql
   update public.users set platform_role = 'admin' where email = 'you@example.com';
   ```
   The admin panel is at `/admin`.

**Before the first paying customer:** complete the terms and privacy notice (they are marked as templates) and have them
reviewed, enter the company details, and arrange database backups.

## Definitions

- **Revenue**: completed sales after discounts, plus customer invoices on their issue date.
- **Cost of goods sold**: quantity × unit cost on the day of the sale, plus the direct cost of invoices.
- **Operating expenses**: all expenses and supplier invoices except stock purchases, which count as cost of goods when sold.
- **Net profit**: revenue − cost of goods sold − operating expenses.
- **Cash**: opening balance + sales + paid invoices − paid expenses ± other movements. Sales count as cash on the same day; sales on credit belong under invoices.
- **Forecast**: assumptions are listed next to the chart and in `engine/cashflow.ts`.

## Tests

```bash
npm test                 # calculations, import, translations
npm run test:e2e         # the demo and the command centre in a real browser (needs npm run dev, and: npm i -D playwright)
npm run db:start         # local Supabase, needs Docker
npm run test:backend     # access rules, database, server functions
npm run test:e2e:live    # sign-up to account deletion against the local stack
```

For the last one, put the local URL and publishable key from `npx supabase status` into `.env.development.local`.
Anthropic and Stripe are replaced by stand-ins in the tests, so a first run with real keys still has to be checked by hand.

## Known limits

- No bank connection and no tax calculation. Scanned PDFs without text have to be entered by hand.
- One currency per business. Changing it relabels amounts and does not convert them.
- A business is loaded into the browser as a whole. Tested with 16,000 sales (64,000 items) in one load; far larger
  data sets need aggregation in the database.
- The plan decides which analysis pages are shown. AI allowance, PDF import, history length, number of businesses and
  write access are also enforced by the server.
- Invitations to a team are not e-mailed; the inviter passes on a link.
- Voice input uses the browser's speech recognition, which may send audio to the browser's maker.
