# Demo: Accounts and Transaction Ingestion

Demo steps and measurements recorded at the end of each phase of [tasks.md](tasks.md).
Commands that talk to AWS use the variables of `docs/aws-environment.md`, written here as
`<aws-env>`.

## Phase 1: Setup

What it shows: the design documents match the plan, and the workspaces build.

1. `node <validator>/check.mjs docs/diagrams/*.md docs/diagrams/sequences/*.md`, where the
   validator runs `mermaid.parse` (mermaid 11 with jsdom) on every Mermaid block: all blocks of
   the five changed diagram files parse (38 of 38).
2. `npm install` at the root installs the app and the `api` and `infra` workspaces from
   `https://registry.npmjs.org/` (each has its own `.npmrc`).
3. `npx next build` builds the starter app with Next.js 16.4.6 (Turbopack, Cache Components).
4. `cd infra && <aws-env> npx cdk synth --quiet` synthesizes `FinanceAppP3Web` with
   `cdk-nextjs` 0.8.0, which runs `next build` with its deployment adapter. The template has no
   `AWS::SSM::Parameter` resource and no `CDK_NEXTJS_DISTRIBUTION_ID_PARAM_NAME` variable, and
   the distribution redirects HTTP to HTTPS. Research R15's open risk (cdk-nextjs with
   Next.js 16.4) is closed: both commands succeed.

Notes:

- `cdk synth` warns that the distribution's `minimumProtocolVersion` has no effect with the
  default CloudFront certificate, "whose security policy is fixed at TLSv1". That is what
  research R14 expected; T143 measures it on the deployed app.
- The CDK synthesizer is set with `generateBootstrapVersionRule: false`, so no template
  carries the `BootstrapVersion` parameter, whose type names `AWS::SSM::Parameter::Value`.

## Phase 2: Foundational

What it shows: sign-in, the app shell, the API skeleton, the `Reference` table, and the three
stacks, deployed.

Tests (write-first confirmed failing, then passing): `npm test` runs 36 tests across
`api` (error handler, logger redaction, auth context), `app/lib` (session, API client), and
`infra` (synth). The synth test asserts no `AWS::SSM::Parameter`, no
`CDK_NEXTJS_DISTRIBUTION_ID_PARAM_NAME`, no physical names, on-demand DynamoDB, HTTP→HTTPS on
every CloudFront behavior, the `Reference` table with PITR and RETAIN, and a JWT authorizer
on `/api/{proxy+}`. `npm run typecheck` is clean.

Deploy: `cd infra && <aws-env> npx cdk deploy --all --require-approval never`. All three
stacks reached `CREATE_COMPLETE`:

- `FinanceAppP3Data`: ✅ (the `Reference` table)
- `FinanceAppP3Api`: ✅
- `FinanceAppP3Web`: ✅

Stack outputs:

- App URL (CloudFront): `https://d1e1bv50ijakn8.cloudfront.net`
- API URL (API Gateway): `https://wnco5u1tzf.execute-api.us-east-2.amazonaws.com`
- Cognito user pool `us-east-2_Kvdey1Rqy`, app client `5mng0a0p212e5bi6e13oooqj73`
- `ApiFn`: `FinanceAppP3Api-ApiFnE0725F78-e04uOCsUMA1T`

Verified on the deployed app (no sign-up, because the agent role cannot create Cognito users
and confirming a sign-up needs a mailbox):

- `GET /` returns 307 to `/sign-in` (the proxy redirect), and `http://…/sign-in` returns
  301 to `https://…/sign-in` (FR-042, HTTP→HTTPS).
- `/sign-in`, `/sign-up`, `/sign-up/confirm` render (200); the sign-in page shows the
  "Sign in" heading.
- A headless-Chrome run at 360 px: signing in with a wrong password shows "Email or password
  is wrong.", sign-up with a bad email and short password shows the two field errors, and the
  page's `scrollWidth` is 360 (nothing scrolls sideways).
- `GET /api/accounts` on the API URL with no token returns `401 {"message":"Unauthorized"}`
  from the JWT authorizer, before `ApiFn` runs.

Demo steps for a person (sign-up needs a real mailbox):

1. Open `https://d1e1bv50ijakn8.cloudfront.net`; it redirects to `/sign-in`.
2. "Create an account", enter an email and a password (8+ chars, a number, upper and lower
   case), submit.
3. Enter the code Cognito emails, confirm, then sign in.
4. The signed-in landing page appears; "Sign out" is under the More menu and returns to
   `/sign-in`.

Still needs a person: a real sign-up with a mailbox (SC-001/SC-002 timings are measured in
US2).

## Phase 3: US1 — 01-S02a Register an account

What it shows: accounts registered and edited, with the card-per-account rule.

Tests (write-first confirmed failing, then passing): `shared/schemas/account.test.ts` (10),
`api/test/unit/account-service.test.ts`, and `accounts-router.test.ts`. `npm test` runs 65
tests across all projects; `npm run typecheck` and `next build` are clean.

Deploy: `cd infra && <aws-env> npx cdk deploy --all --require-approval never` — Data (no
changes), Api, and Web all ✅. App `https://d1e1bv50ijakn8.cloudfront.net`, API
`https://wnco5u1tzf.execute-api.us-east-2.amazonaws.com`.

Verified on the deployed API by invoking `ApiFn` directly with a synthetic user id
(`synthetic-p3-agent`), because the agent role cannot create Cognito users:

- Created the four sample accounts of `docs/samples/README.md` (BAC colones with IBAN
  `CR00010200000123456781` and card 1111; BAC dólares; BN colones with card 2222; BN
  dólares). Each returned `201` with `version: 1`, `transactionCount: 0`, and the IBAN
  stored with spaces removed and upper-cased.
- `PATCH` to add card 1111 to "BN colones" returned `400` with
  `fields.cardLast4s = "Card 1111 is already on BAC colones."` (scenario 2).
- `GET /api/accounts` lists the four accounts; a different user id gets `[]` (FR-041).

The synthetic accounts are kept for the later phases that need accounts (US2, US4, US6) and
removed at the end of the run.

Demo steps for a person (needs a signed-in session):

1. Sign in, open Accounts (More → Accounts), "Add an account" four times with the accounts
   of `docs/samples/README.md`.
2. The four accounts are listed with bank, currency, IBAN in groups of four, and cards as
   "•••• 1111".
3. Add card 1111 to "BN colones": the save is refused with "Card 1111 is already on BAC
   colones." under the cards field, and the dialog stays open.

Still needs a person: the Accounts page and `AccountDialog` in a real signed-in browser
(the proxy redirects an unauthenticated request to `/sign-in`, so a headless check without a
Cognito user cannot reach it).

## Phase 4: US2 — 01-S03 Add a transaction by hand

What it shows: money out recorded from any page with only an amount, listed on today's date
in the account's currency.

Tests (write-first confirmed failing, then passing): `shared/money.test.ts`,
`shared/schemas/transaction.test.ts`, `api/.../transaction-service.create.test.ts`,
`transaction-query-service.test.ts`, `transactions-router.test.ts`. `npm test` runs 88 tests;
`npm run typecheck` and `next build` are clean.

Deploy: all three stacks ✅ (the `Transactions` table and its sparse `review` GSI were added
to `FinanceAppP3Data`, and `ApiFn` was granted read/write).

Verified on the deployed API (synthetic user):

- `POST /api/transactions` with account BAC colones, `amountMinor` 500000, CRC, today, and a
  description returned `201` as `kind: "purchase"`, `direction: "out"`, `sources: ["manual"]`,
  `userSetFields: ["merchantRaw"]`, `version: 1`.
- `GET /api/transactions?from=2026-12-01&to=2026-12-31` lists it and reports
  `latestMonthWithData: "2026-12"`.
- `POST` with `amountMinor: 0` returned `400` `fields.amountMinor` "Enter an amount greater
  than zero." (scenario 4).
- The account's `transactionCount` went from 0 to 1 (written in the same transaction, R6).

Demo steps for a person:

1. From any page, "Add transaction" in the top bar, type only an amount, Save. The dialog
   closes on the same page with the toast "Transaction saved".
2. Transactions shows the amount as money out today on the preselected account, formatted in
   the account's currency (₡ with no decimals, $ with two), with the per-currency summary
   line.
3. A new user with no account who opens "Add transaction" is asked to add one first; after
   saving the account the entry continues with it selected.

Still needs a person (SC-001, SC-002): time the open-to-confirmation flow (amount only) on a
phone — under 10 s — and that the save is confirmed within 1 s. These were not measured here
because the agent cannot sign in on a phone browser; the deployed POST round-trip in us-east-2
returned well under 1 s.

## Phase 5: US3 — 01-S05 Record incoming money

What it shows: money in, in the currency it arrived in, on the date it became available.

Tests (write-first then passing): `transaction-service.create.test.ts` extended (money in →
income; a currency other than the account's kept; the entered date unchanged) and
`app/lib/transaction-summary.test.ts` (income adds to money in, never to spent, per
currency; refunds subtract; transfers excluded). `npm test` runs 94 tests; typecheck and
build clean. US3 touches no API or infrastructure; the save path already mapped money in to
income.

Deploy: Data and Api unchanged, Web ✅.

Verified on the deployed API (synthetic user):

- `POST /api/transactions` with "Money in", a USD amount on the CRC account BAC colones, and a
  past date (2026-11-07) returned `201` `kind: "income"`, `currency: "USD"` (no conversion),
  `localDate: "2026-11-07"` (scenarios 1–3).

Demo steps for a person:

1. "Add transaction" → "Money in", choose an account, an amount, change the currency to USD,
   a past received date, Save.
2. Transactions lists it as money in (a positive, positive-tone amount), in USD, on that
   date, and it is absent from the "Spent" figure of the per-currency summary.
