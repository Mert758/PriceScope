# RENTWISE

Property management for apartment buildings, landlords and management companies: buildings, leases, rent and fees, expenses, maintenance, communication, reports, automations, and an optional AI assistant. English, Turkish, German, Spanish and Arabic (right-to-left).

React, TypeScript, Tailwind CSS · Supabase (PostgreSQL with row-level security, Auth, Storage, Edge Functions)

## Try it

    npm install
    npm run dev

Without Supabase keys the app starts in **demo mode**: a real PostgreSQL database (PGlite) inside the browser, running the same migrations and the same access rules as production, filled with fictional data. It is labelled as a demo, keeps changes in that browser only, and has no passwords, e-mail or AI chat.

## Go live

1. Create a Supabase project used only for RENTWISE, then: `npx supabase link --project-ref <ref>` and `npx supabase db push`.
2. Copy `.env.example` to `.env.local` and enter the project URL and publishable key. Both are public values.
3. In Supabase → Authentication → URL configuration, set the site address and add `https://<your address>/**` as a redirect. Set up your own SMTP sender for confirmation and password e-mails.
4. `npm run build` and upload `dist/` to any static host.
5. Sign up in the app, then make yourself platform administrator in the SQL editor:
   `update public.profiles set is_super_admin = true where email = '<you>';`
6. Optional AI assistant: `npx supabase functions deploy assistant` and `npx supabase secrets set ANTHROPIC_API_KEY=<key>`. The key never reaches the browser.

## Where things are

| Path | Contents |
|---|---|
| `supabase/migrations/…100_schema` | tables and relationships |
| `…200_security` | grants and row-level security: who may read and write what |
| `…300_logic` | plan limits, ledger, notifications, automations, audit log, functions the app calls |
| `…400_storage`, `…500_cron` | private photo bucket, daily automation run |
| `supabase/functions/assistant` | AI assistant; reads with the caller's own permissions and cannot write |
| `supabase/functions/billing-webhook` | prepared for a payment provider; refuses every call until one is added |
| `src/lib/db` | the one data interface, with a Supabase and a demo implementation |
| `src/lib/messages.ts` | every text in five languages; a missing one is a type error |
| `src/pages`, `src/components` | screens and shared parts |

## Rules worth knowing

- A payment status is never stored. It is derived from payment records, so nothing reads as paid without one.
- Every child row references `(org_id, id)`, so it cannot point into another organisation even if a policy were wrong.
- Platform administrators see totals and accounts, not residents, payments or messages.
- When a trial or subscription lapses, the fallback plan's limits apply and no data is removed.
- PDF export uses the browser's "Save as PDF", which renders all five languages correctly.

## Dark mode

The moon button switches the app to a holographic control room; light mode keeps the classic layout. Everything on it is real: the ring around the core has one mark per apartment, the departments are the app's own working areas, and activity comes from the records.

- **Commands** (Ctrl/Cmd+K) open records and pages, and answer questions such as "How much did Linden Court spend on repairs?" by calculation. With the AI connected, free questions go to it, and the steps shown follow the actual request.
- **Decisions** are found by fixed rules (`src/lib/decisions.ts`). Nothing happens until someone approves.
- To add a department, add an entry in `src/lib/system.ts`.

## Tests

    npm test                                        # access rules and business logic, in PostgreSQL
    npm run build && npx vite preview               # then, in a second terminal:
    npm run e2e                                     # clicks through the main workflows (needs Playwright)

`tests/hosted.mjs` runs sign-up, photos, invitations and password recovery against a local Supabase (`npx supabase start`, with e-mail confirmation off; build with that URL and key).

## Not connected yet

Online payments, e-mail and SMS notices, and the AI key. The app says so wherever it matters and never reports something as sent or paid that was not.
