# RevenueOS

RevenueOS turns business data into better business decisions. It is a web app for small businesses: profit and loss,
product profitability, customers, cash flow forecast, recommendations and an AI analyst, in English, Turkish, German,
Spanish and Arabic. It is independent of PriceScope, which lives in the same repository.

Türkçe kurulum özeti: [KURULUM.md](KURULUM.md)

## Try it

```bash
cd revenueos
npm install
npm run dev
```

Open http://127.0.0.1:5173/demo. The demo is a fictional restaurant and needs no account, database or key.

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
| E-mails for confirmation and password reset | Supabase sends only a few per hour | an SMTP provider in Supabase |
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
   Products and prices are created by RevenueOS from the plans in the admin panel. Use Stripe's test keys first.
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
npm run test:e2e         # the demo in a real browser (needs npm run dev, and: npm i -D playwright)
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
- Invitations to a team are not e-mailed; the invited person sees them after logging in.
