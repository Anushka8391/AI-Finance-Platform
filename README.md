# Welth: personal finance tracker

A Next.js app for recording income and expenses across accounts, with AI receipt
scanning, a monthly budget alert and scheduled recurring transactions.

<img width="1470" alt="Welth landing page" src="Asset/Welth Screenshot.jpg">

## Origin and credit

This project was built by following the public tutorial
[piyush-eon/ai-finance-platform](https://github.com/piyush-eon/ai-finance-platform)
by [RoadsideCoder](https://www.youtube.com/roadsidecoder). Most of the UI,
data model and feature design come from that tutorial. The footer credit is kept.

The work done on top of it here is the bug, security and maintenance pass listed
under [Fixes](#fixes-on-fixauth-money-and-security), plus the unit tests.

## Features

- Sign-in with Clerk; dashboard, account and transaction pages require it
- Multiple current and savings accounts, one marked as default
- Add, edit, bulk delete, search, filter and sort transactions
- Income and expense charts per account and a category breakdown for the month
- Receipt scan: Gemini reads an image and pre-fills the transaction form
- Recurring transactions (daily, weekly, monthly, yearly) posted by a daily job
- Monthly budget on the default account, with an email at 80% use
- Monthly email report with AI-written suggestions
- Rate limits on creating accounts and transactions and on receipt scans

There is no multi-currency support, bank connection or investment advice.

## Architecture

```mermaid
flowchart LR
  B[Browser] --> M[Clerk middleware]
  M --> P[Next.js pages]
  P --> A[Server actions<br/>auth + Zod validation]
  A --> AJ[Arcjet rate limit]
  A --> DB[(Postgres via Prisma)]
  A --> G[Gemini]
  I[Inngest] -->|signed requests| R[/api/inngest/]
  R --> J[Jobs: recurring, budget alert, monthly report]
  J --> DB
  J --> G
  J --> E[Resend email]
```

| Path | Contents |
|---|---|
| `actions/` | Server actions |
| `lib/money.js`, `lib/recurrence.js`, `lib/dates.js` | Balance, schedule and month-boundary logic |
| `lib/validation.js` | Server-side input schemas |
| `lib/inngest/` | Scheduled jobs |
| `prisma/` | Schema and migrations |
| `tests/` | Vitest unit tests |

## Setup

Requires Node 22.21 or later (the Arcjet SDK declares this), a Postgres database
(Supabase works) and accounts with Clerk, Google AI Studio, Resend and Arcjet.

```bash
npm install
cp .env.example .env      # then fill in real values
npx prisma migrate deploy # creates the tables in the database in .env
npm run dev
```

For background jobs locally, run this in a second terminal:

```bash
npx inngest-cli@latest dev -u http://localhost:3000/api/inngest
```

## Tests

```bash
npm test       # balance arithmetic, recurrence, date boundaries, validation,
               # ownership checks against a mocked database, email rendering
npm run lint
npm run build
```

The tests use no live services. Nothing here tests Clerk, Gemini, Resend, Arcjet,
Inngest or a real database end to end.

## Deployment (Vercel)

1. Import the repository and set every variable from `.env.example`.
2. Run `npx prisma migrate deploy` against the production database.
3. Connect the app in Inngest (the Vercel integration sets `INNGEST_EVENT_KEY`
   and `INNGEST_SIGNING_KEY`) and sync `https://<domain>/api/inngest`.
4. Verify a sending domain in Resend and set `RESEND_FROM_EMAIL`. The default
   `onboarding@resend.dev` sender only delivers to your own Resend address.

`middleware.js` runs on the Edge runtime. Keep it limited to Clerk so it stays
within the function size limit.

## Fixes on `fix/auth-money-and-security`

Sign-in and security

- Restored Clerk route protection; `/api/inngest` stays reachable by Inngest
- Editing a transaction now checks that the target account is yours
- Receipt scanning requires sign-in, has its own rate limit and checks file type and size
- Server actions validate input with Zod and write only listed columns
- Email sending is no longer exposed as a server action
- Removed the public `/api/seed` route, its action and the unused `getUserTransactions`
- Removed `react-email` preview tooling and patched dependencies (`npm audit`: 0 at the time of writing)

Money and scheduling

- Bulk delete added Decimals with `+`, which joins strings (20 and 30 gave 2030)
- Moving a transaction now updates both accounts
- Creating a transaction increments the balance in the database, avoiding lost updates
- Recurring transactions were posted again the night they were created; retries
  can no longer post an occurrence twice
- Monthly schedules starting on the 29th to 31st no longer overflow or drift
- Month-end transactions were left out of budgets and reports

Other

- Changing the default account called an undefined function
- Failed Resend calls are reported, and a budget alert is not marked sent unless it was
- Added the missing Inngest function id; `params` and `searchParams` are awaited
- Replaced retired `gemini-1.5-flash` with `gemini-3.8-flash` on the `@google/genai` SDK
- Removed invented user counts, testimonials and unsupported feature claims

## Known limitations

- Month boundaries use UTC, so a transaction dated near midnight on the first or
  last day can fall in the neighbouring month for users far from UTC.
- Arcjet bot detection and shield, which once ran in the middleware, are not restored.
- In production, Next.js hides server action error messages, so some validation
  failures appear as a generic error.
- A recurring job that was down posts one catch-up entry, not one per missed period.
- Rate limiting allows requests through if Arcjet itself is unreachable.
- Balances changed by the old bugs are not repaired. The opening balance of an
  account is not stored separately, so compare balances with your own records.
