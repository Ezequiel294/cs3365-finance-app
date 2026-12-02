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

## Phase 6: US4 — 01-S02 Import a statement file

What it shows: BAC and BN statement exports import with no column mapping, transfers between
own accounts recognized, row errors reported, and safe re-runs.

Tests (write-first then passing): `csv-reader`, `amount-parser`, `date-parser`,
`csv-template-parser`, `kind-resolver`, `process-csv`, `import-service`, `imports-router`,
the `golden/statements.test.ts` golden tests on both samples, and the extended `infra` synth
test. `npm test` runs 145 tests; typecheck and build clean.

Golden tests assert `bank-formats.md` §5 exactly: BAC 65 rows (61 out $2,032.43, 4 in
$1,913.67; 58 transfer, 2 payment_sent, 2 sinpe_sent, 1 purchase, 1 sinpe_received, 1 income)
and the selected rows field by field; BN 5 rows (2 purchases, 3 incomes) with its total row.

Deploy: all three stacks ✅. The `Ingestion` table, the private `raw-ingest` bucket (30-day
expiry, no CORS), `ImportWorkerFn` (1,024 MB, 60 s, S3 event on `imports/*.csv`), and the Web
stack's `PutBucketCors` custom resource. A first deploy set `INGESTION_TABLE` on `ApiFn`
(a one-line fix after the first `POST /api/imports` logged a missing-variable 500).

Verified on the deployed app (synthetic user; the browser presigned upload was reproduced by
`POST /api/imports` then an `aws s3 cp` to the import key, which fires the same S3 event):

- BAC statement into BAC dólares: `DONE`, imported 65, transfers 58, skipped 0, merged 0,
  checksum `ok: true` (out 203243, in 191367), no row errors.
- Re-importing the same file: `409` "This file was already imported." with the first import's
  id (FR-017).
- BN statement into BN dólares: `DONE`, 5 imported, checksum `ok: true`.
- BN statement into BAC colones (wrong bank): `FAILED`, reason "This is a BN statement, but
  the account BAC colones is at BAC.", nothing recorded (FR-013).

Demo steps for a person:

1. Import a statement → choose BAC dólares → the `bac-statement-usd.csv` file. The wizard
   hashes it in the browser, uploads with a presigned POST, polls, and shows: 65 imported,
   58 between your accounts, 0 merged, 0 already imported, "Totals match the statement".
2. Import the BN file into BN dólares; import it again → "This file was already imported."
   with a link to the first result.
3. Import the BN file into BAC colones → refused with the specific reason.

Still needs a person: the browser upload path itself (the presigned POST sent from the
`ImportWizard` with `crypto.subtle`), which a signed-in session exercises; here the same S3
object and event were produced through the API and `aws s3 cp`.

## Phase 7: US5 — 01-S10 Delete a transaction

What it shows: a transaction deleted after a confirmation, gone from every list, and not
brought back by a re-import.

Tests (write-first then passing): `transaction-service.delete.test.ts` (one write deletes the
TXN# with its version, decrements the counter, clears the partner's possibleDuplicateOf; stale
→ 409; unknown → 404; the ROWFP#/MSG# claims stay), `process-csv.test.ts` extended (a deleted
row is skipped on re-import and counted as already imported), and `transactions-router.test.ts`
extended for `DELETE /api/transactions/{id}?version=n` (204/400/404/409). `npm test` runs 155
tests; typecheck and build clean.

Deploy: all three stacks ✅. A second Api deploy fixed two DynamoDB bugs the in-memory fakes
did not catch: a `get()` filter referencing a value it did not supply, and `version` (a
reserved word) used without a `#v` name alias in the conditional delete and update.

Verified on the deployed API (synthetic user):

- `DELETE /api/transactions/{id}?version=99` on a current transaction → `409` (FR-037).
- `DELETE …?version=1` → `204`; the transaction then disappears from the list; a second
  `DELETE` → `404` (FR-035).
- `process-csv` golden path proves a deleted statement row does not reappear: its `ROWFP#`
  claim stays, so a re-import counts all 65 rows as already imported (FR-036).

Demo steps for a person:

1. Open a transaction (a row on Transactions), "Delete"; the confirmation names its amount,
   its merchant or description, and its date.
2. Confirm; the row disappears without a page reload.
3. Re-import a statement that contained a deleted row (or re-import the same file): the row
   does not come back and is counted as already imported.

## Phase 8: US6 — 01-S08 Connect Gmail

What it shows: one Gmail connection through a script, card alerts recorded on the account
holding the card, and revocation at any time.

Tests (write-first then passing): `connection-service`, `html-text`, `email-template-parser`,
`dkim-verifier` (stubbed resolver), `process-email`, `connections-router`, `ingest-router`,
`gmail-script` (loaded into a `node:vm`), and `golden/alerts.test.ts`. `npm test` runs 191
tests; typecheck and build clean. The golden alert tests assert `bank-formats.md` §6c exactly:
BAC ₡2,000.00 purchase at `FM ESC AVENIDA ESCAZU`, card 1111, 2026-11-10T12:18:00-06:00; BN
₡113.00 purchase at `TRANSPORTES JACO CENTRAL CR`, card 2222, 2026-08-31T10:42:00-06:00.

Deploy: all three stacks ✅. The `/ingest/{proxy+}` routes were added to the HTTP API with no
JWT authorizer (they authenticate the bearer ingest key). The Gmail script source was moved
into a bundled TS string after a first deploy showed the ESM bundle has no `__dirname` and
does not carry a loose `.gs` file.

Verified on the deployed app (synthetic user):

- `POST /api/connections/gmail` returns the key once and the script with this deployment's API
  base URL filled in; the connection is created `pending`.
- `GET /ingest/gmail/config` with the key → `200` with the two bank senders and the label;
  with a wrong key → `401`; `POST /ingest/gmail/heartbeat` → `204`. After the first
  authenticated call the connection shows `active`.
- Delivering the redacted `bac-card-alert.eml` to `POST /ingest/gmail` → `200 {"status":
  "rejected"}`. This is the correct outcome: redaction changed the body, so the sample's DKIM
  signature no longer verifies (`docs/samples/README.md`, quickstart). It verifies the
  DKIM-rejection path (FR-022, scenario 8) on the deployed app.

Demo steps for a person (needs a real mailbox whose BAC/BN card sends alerts):

1. Connections → "Connect Gmail"; copy the key (shown once) and the script into
   script.google.com, add `INGEST_TOKEN` in Script properties, run `setup`.
2. The connection shows "Working" after the script's first contact; make a small card
   purchase (or wait for the next real alert); within 15 minutes it appears on the account
   holding that card.
3. "Disconnect" → confirm; the script's next call gets `401` and removes its trigger.

Still needs a person (SC-006): a real alert with a valid bank DKIM signature recorded within
15 minutes, and the phone timing. The two sample alerts are covered by the golden tests
(their signatures were invalidated by redaction, so they cannot be checked end to end over
the wire). Scenario 9 (an unreadable alert listed under "Emails not understood") is shown in
US7, where the review inbox exists.

## Phase 9: US7 — 01-S08c Retry an email that was not understood

What it shows: unread alerts listed under "Emails not understood" with their reason, and a
retry once the cause is fixed.

Tests (write-first then passing): `review-service.retry.test.ts` (reprocess and remove the
entry on success; keep it with the new reason on failure; `409` when not unparsed; `404`
unknown; `410` and remove when older than 30 days; `listUnparsed` hides entries past 30 days)
and `review-router.test.ts` (`GET /api/review`, `POST …/retry` with 200/404/409/410).
`npm test` runs 200 tests; typecheck and build clean.

Deploy: all three stacks ✅. `GoneError` (410) was added; the review router mounted; the
pipeline gained `reprocessFromStore` (processEmail without the claim), and Review joined the
primary nav with a count badge.

Verified on the deployed API (synthetic user): `GET /api/review` returns
`{duplicates: [], unparsed: [], count: 0}`; `POST /api/review/messages/{unknown}/retry`
returns `404`.

Demo steps for a person:

1. With a connected mailbox, remove the card from its account before an alert arrives, then
   deliver the alert: Review → "Emails not understood" shows "Card ending {last4} isn't
   linked to an account…".
2. Add the card back to the account, "Try again": the purchase is recorded and the email
   leaves the inbox.

Still needs a person: reaching the "Emails not understood" state over the wire needs an alert
with a valid bank DKIM signature (the redacted samples are rejected at DKIM before they can
be stored as unparsed). The unparsed path and retry are covered by the `process-email` and
`review-service` unit tests. This also covers 01-S08 scenario 9.

## Phase 10: US8 — 01-S04 Keep one record per purchase

What it shows: an exact alert/statement match merged automatically, and near matches proposed
in the review inbox for the user to decide.

Tests (write-first then passing): `duplicate-matcher.test.ts` (exact only between csv and
gmail with the same account/currency/amount/date; near up to 3 days apart from different
routes; declined pairs skipped; same-statement rows never matched), `transaction-service.merge.test.ts`
(the kept transaction takes the union of sources, the richer field values, and a hand-set
merchant; the other is deleted and its counter decremented), `review-service.duplicates.test.ts`
(list pairs, dismiss records the declined ids), and an extended create test (a near manual
entry is flagged, not merged). `npm test` runs 210 tests; typecheck and build clean.

Deploy: all three stacks ✅ (the `review` GSI already existed; this phase added `findNear`,
`listReview`, `dismissDuplicate`, the matcher, `merge`, and the review merge/dismiss routes).

Verified on the deployed API (a throwaway user): two manual entries of the same amount two
days apart on one account are **not** proposed — correctly, because a near match requires two
different routes (research R3); both are the `manual` route. `GET /api/review` returns the
`{duplicates, unparsed, count}` shape.

Demo steps for a person:

1. Add a transaction by hand for the amount of a purchase that also arrived by alert, on the
   same account and currency, dated two days before the alert: Review → "Possible duplicates"
   shows the pair side by side (source, date, account, amount).
2. "Different purchases, keep both" removes the pair and it is never proposed again; "Same
   purchase, merge them" leaves one transaction with both sources.
3. An alert and a statement row for the same purchase on the same day merge automatically and
   the import counts the row under "Merged with existing".

Still needs a person: the automatic exact merge and the manual+alert near pair need a real
alert (a valid-DKIM email) alongside a statement or a manual entry; the matcher, merge, and
dismiss are covered by the unit tests above.

## Phase 11: US9 — 01-S09 Notice when bank emails stop arriving

What it shows: a connection whose script has been silent for more than 24 hours is marked
stopped, every signed-in page shows the notice with the date of the last contact, and
Reconnect issues a new key and refuses the old one.

Tests (write-first then passing): `connection-service.test.ts` extended (`stale` only for an
`active` connection last seen more than 24 hours ago, not at exactly 24 hours; never for a
`pending` or `revoked` one; daily heartbeats with no new email keep it fresh for a week) and
`app/lib/stale-banner.test.ts` (picks the stale connection among several and formats "Bank
emails stopped arriving on Oct 29."; `null` when none is stale). The `stale` flag and the
`reconnect=1` handling already existed from Phase 8, so the new tests were checked against
mutations: with `stale` forced to `false` and `staleNotice` returning `null`, 3 tests failed;
with the `active` check removed, the pending/revoked test failed. `npm test` runs 216 tests;
`npm run typecheck` and `next build` are clean.

Deploy: Data and Api unchanged, Web ✅ (the `StaleBannerSlot` in the app shell).

Verified on the deployed app (synthetic user, `ApiFn` invoked directly; the ingest routes
called over HTTPS on the API URL):

- With the connection's `lastSeenAt` set back to 2026-11-29T15:00Z in the `Ingestion` table,
  `GET /api/connections` returned `stale: true` (scenario 1). `staleNotice` turns that into
  "Bank emails stopped arriving on Nov 29."
- `POST /api/connections/gmail/{id}/rotate` (what Reconnect's "Replace the key" does) returned
  `201` with a new key and the script; the connection went to `pending`, `stale: false`
  (scenario 4).
- `POST /ingest/gmail/heartbeat` with the new key → `204`, and the connection went back to
  `active`. After a second rotation, the previous key got `401` "The key was not accepted."
  and the newest key `204`.
- A heartbeat updates `lastSeenAt` with no email (scenario 2), covered on the deployed API by
  the `204` above and over a week by the unit test.

Demo steps for a person (needs a signed-in session with a Gmail connection):

1. Stop the script's trigger in script.google.com and wait more than 24 hours (or set the
   connection's `lastSeenAt` back by a day in a test account).
2. Open any page (Transactions, Accounts, Review, Connections): under the top bar a notice
   says "Bank emails stopped arriving on {date}." with a Reconnect link.
3. Reconnect opens Connections with the "Replace the key?" confirmation already open; confirm
   it: the new key (shown once) and the three setup steps appear. The old key is refused by
   the script's next call, and the connection waits for its first contact.

Still needs a person: the banner and the pre-opened confirmation in a real signed-in browser
(the agent cannot create a Cognito user, so it checked the API and the helper that formats
the notice).

## Phase 12: Polish

What it shows: the checks that span every story, run on the deployed app on 2026-12-02.

Tests: `npm test` runs 225 tests in 42 files; `npm run typecheck` and `next build` are clean.
New in this phase: `api/test/unit/logging.test.ts` (3), `api/test/unit/generate-statement.test.ts`
(2), and 4 more in `api/test/unit/ingest/process-csv.test.ts`.

Deploy: all three stacks ✅ (the Api stack with the logger, import, and message fixes below;
the Web stack with the T144 fixes). App `https://d1e1bv50ijakn8.cloudfront.net`, API
`https://wnco5u1tzf.execute-api.us-east-2.amazonaws.com`.

### T141: logs carry no user data

`logging.test.ts` sends a manual entry, a statement import, and an email (the BAC sample
alert) through the real handlers with mocked services, each once saved and once failing. It
captures everything that reaches the Powertools logger and the console. The email case
failed first and found a real leak: `requestFailed` logged the first five lines of the stack
as frames, and a multi-line error message (here an email body) fills those lines. The logger
now keeps only lines that start with `at `. All three cases then passed.

### T142: SC-004, a 5,000-row statement

`api/scripts/generate-statement.ts` writes a BAC export in the sample's layout (ISO-8859-1,
CRLF, a summary whose `Total` line matches the rows); `node api/scripts/generate-statement.ts
<out.csv> 5000` gives 5,000 rows in 423,145 bytes. Its test parses the file with the real
BAC template without a row error.

1. First run (synthetic user `synthetic-p3-perf`): the file uploaded through the presigned
   POST, and `ImportWorkerFn` ran for 60,000 ms and hit its timeout (`Status: timeout`). The
   job stayed `UPLOADING`, so the user would never see a result. The cause: `processCsv` did
   not do what research R10 and T081/T131 describe. It ran one duplicate query per row and
   wrote rows one at a time. Tests were added for R10 (one range query per statement, 16
   writes in flight, each existing transaction matched to at most one row); all three failed
   on the old code. `processCsv` now loads the range once, matches in memory, and writes 16
   rows at a time.
2. Second run (synthetic user `synthetic-p3-perf2`, cold start): `DONE`, 5,000 imported,
   0 row errors, totals match (out 33,401,363, in 16,616,742 minor units).
   `ImportWorkerFn` reported `Duration: 10556.38 ms` (init 381 ms). Polling from the agent's
   machine first saw `DONE` 13.1 s after the upload completed. Each poll was a Lambda invoke
   that took about 1.1 s, so the polling adds up to about 1 s on top of the worker time.

**SC-004 (10 s) is not met**: about 10.6 s of processing, plus the browser's 2 s poll. The
remaining cost is about 2 ms per row across 16 concurrent `TransactWriteItems`. Getting under
10 s needs a design decision (more concurrency, more memory, or a different SC-004 target),
so it was not changed here.

> **SC-004 revised later.** Commit `4e54ea6` set SC-004 to 15 s from the Phase 13
> measurements (`docs/requirements-changes.md`, Import speed). This run's 10.6 s of worker
> time is within it.

### T143: TLS

`openssl s_client` (OpenSSL 4.0.3 with `@SECLEVEL=0`, so the client offers TLS 1.0 and 1.1)
against both endpoints:

| Endpoint | TLS 1.0 | TLS 1.1 | TLS 1.2 | TLS 1.3 |
|---|---|---|---|---|
| `d1e1bv50ijakn8.cloudfront.net` | accepted | accepted | accepted | accepted (default) |
| `wnco5u1tzf.execute-api.us-east-2.amazonaws.com` | refused (protocol version alert) | refused | accepted | accepted (default) |

Recorded in the Transport row of `docs/requirements-changes.md`.

### T144: 360 px, states, and accessibility

- Headless Chrome with a 360 px mobile viewport (over the DevTools protocol) on the deployed
  `/sign-in`, `/sign-up`, `/sign-up/confirm`, and `/transactions`, which redirects to
  `/sign-in` without a session: `scrollWidth` 360 on each, so nothing scrolls sideways. Submitting
  sign-up with a bad email and a short password shows both field errors.
- Every signed-in route (`/`, `accounts`, `transactions`, `import`, `review`, `connections`)
  and the auth group has its own `loading.tsx` and `error.tsx`. Accounts, Transactions,
  Review, and Connections render an `EmptyState` when there is nothing to show.
- Contrast of the text tokens against the page and surface: text 18.7:1, secondary 7.5:1,
  accent 5.1:1, positive 7.2:1, negative 6.1:1, critical 4.6:1. `warning` (#fab219) is
  1.7:1 and `good` 3.2:1. They are used as text only in `StatusBadge` icons (decorative,
  `aria-hidden`, always next to a text label) and in one Connections message.
- Fixed: the Connections "This key is shown only once. Copy it now." message was in
  `text-warning` (1.7:1). It is now body text with a decorative ◷ icon. The import wizard's
  file input had no visible label; it now has "Statement file". The stale banner's text on
  its tinted background measures 17.6:1, and its Reconnect link 4.8:1.
- Keyboard: every action is a `button` or a link (no click handlers on rows or divs);
  `:focus-visible` draws a 2 px accent outline everywhere; form fields have visible labels
  through `FormField`.

Still needs a person: the signed-in pages at 360 px, their loading and error states in a
browser, and a keyboard and screen-reader pass through the dialogs. The agent cannot create a
Cognito user, so no headless session could get past `/sign-in`.

### T145: quickstart scenarios on the deployed app

Run through `ApiFn` (synthetic user `synthetic-p3-t145`) and the public ingest routes:

| Story | Result |
|---|---|
| 01-S02a | The four sample accounts created and listed; adding card 1111 to BN colones → `400` "Card 1111 is already on BAC colones." ✅ |
| 01-S03 | Amount only (₡5,000, BAC colones, today) → `purchase`, CRC, 2026-12-02 ✅ |
| 01-S03 (no account) | A new user's account list is `[]`, which the form reacts to by asking for an account; the dialog itself needs a person |
| 01-S05 | Money in, $250.00 on BAC colones, 2026-11-20 → `income`, USD, that date ✅ |
| 01-S02 | BAC statement into BAC dólares → DONE, 65 imported, 58 transfers, 0 merged, 0 skipped, totals match ✅ |
| 01-S02 | BN statement into BN dólares → DONE, 5 imported, totals match; the same file again → `409` ✅ |
| 01-S02 | BN statement into BAC colones → FAILED. The reason first read "This is a BN statement, but…", which differs from quickstart and `bank-formats.md`. Fixed test-first to use the bank's name; on the deployed app it now reads "This is a Banco Nacional statement, but the account BAC colones is at BAC." ✅ |
| 01-S10 | Delete the ₡5,000 entry → `204`; December's list is empty ✅ |
| 01-S10 (overlap) | No second BN export is available; covered by the unit test |
| 01-S08 | Connect → key shown; `config` with the key `200`, status `active`; Disconnect → `204`, status `revoked`, the next heartbeat `401` ✅. A real alert needs a person |
| 01-S08c | `GET /api/review` shape checked; reaching "Emails not understood" needs a valid-DKIM alert (person) |
| 01-S04 | Needs an alert next to a manual entry or a statement row (person); covered by unit tests |
| 01-S09 | Phase 11 above: `stale: true` after 24 h, Reconnect issues a new key, the old key `401` ✅ |
| Isolation | Another user id reads 0 transactions (FR-041) ✅ |

### Synthetic data clean-up

After the checks, every item whose owner was a synthetic user was deleted from the
`FinanceAppP3` tables, and so were their objects in the raw-ingest bucket. The owner is the
`USER#<id>` partition, or the `userId` attribute of a `TOKEN#` item. Users:
`synthetic-p3-agent` (Phases 3–11), `-` (the Phase 10 "throwaway user": the account "Dup BAC"
and its two manual entries), `synthetic-p3-perf` and `synthetic-p3-perf2` (T142), and
`synthetic-p3-t145` (T145). No `dupuser-*` items existed.

| Store | synthetic-p3-agent | - | synthetic-p3-perf | synthetic-p3-perf2 | synthetic-p3-t145 | Total |
|---|---|---|---|---|---|---|
| `Reference` items | 4 | 1 | 1 | 1 | 4 | 11 |
| `Transactions` items | 72 | 2 | 1,067 | 5,000 | 71 | 6,212 |
| `Ingestion` items | 79 | 0 | 1,069 | 5,002 | 79 | 6,229 |
| Raw-ingest objects (`imports/`, `raw/`) | 4 | 0 | 1 | 1 | 4 | 10 |

Afterwards a scan found no items in any of the three tables and no objects in the bucket,
which is unversioned. No other user had data there. No table, bucket, or stack was deleted.

## Phase 13: Convergence

What it shows: the fixes for the gaps `speckit.converge` found in code that earlier phases
marked done (T146–T177), each with a test that failed on the old code first.

UI fixes are tested through small helpers moved out of the components into `app/lib/`
(`account-form.ts`, `quick-add.ts`), because the test setup has no DOM (backlog TECH-02). Each
helper's test was first run against a copy of the old behavior and failed.

### T146–T155

| Task | Test that failed first | Fix |
|---|---|---|
| T146 | `app/lib/account-form.test.ts`: one dialog key for every account; a locked BN/USD account submitted BAC/CRC | The edit dialog is keyed by account id and mounted per account; a locked account always sends its own bank and currency |
| T147 | same file: the typed values were not kept | The dialog keeps the submitted values in state and shows them again after a refused save |
| T148 | `app/lib/quick-add.test.ts`: `pickerAccounts` | The quick-add picker is derived from the `accounts` prop plus accounts added from the entry |
| T149 | same file: `-50`, `5,000`, `12a`, `12.345` were read as amounts | `toMinor` accepts only digits with up to two decimals |
| T150 | `process-csv.test.ts` (PROCESSING at start; a write error ended in a throw), `import-service.test.ts` (upload failure, stuck jobs), `imports-router.test.ts`, `ingestion-repository.test.ts` (claim rule) | The worker sets the job and `FILE#` claim to `PROCESSING`; an error ends them `FAILED` with a reason; the wizard reports a failed upload through `POST /api/imports/{id}/upload-failed`; a claim stuck in `UPLOADING` over 5 minutes or `PROCESSING` over 2 can be claimed again, and `GET /api/imports/{id}` reports such a job as `FAILED` |
| T151 | `synth.test.ts`: worker memory | `ImportWorkerFn` memory 1,024 → 3,008 MB. SC-004 is still not met (below; met once SC-004 became 15 s) |
| T152 | `process-csv.test.ts`: a BAC file with a changed detail header imported with row errors | The BAC detail header is compared with the template; a difference fails the file with "The statement's columns are not the expected ones for BAC." The BN header is line 1, which detection already compares in full, so a BN file with other columns is "not a BAC or Banco Nacional statement" |
| T153 | `ingestion-repository.test.ts`, `app/lib/review-reasons.test.ts` | `deleteUnparsed` deletes the item; `listUnparsed` skips entries an earlier retry left without a reason; `reasonText(undefined)` gives the default text |
| T154 | `process-email.test.ts`: a failed save left the claim, so the resend was `duplicate`; `ingestion-repository.test.ts` | The claim is released when processing throws, and a `processing` claim over 1 minute old can be claimed again |
| T155 | `transaction-service.delete.test.ts`: deleting the older side left the newer one flagged; `review-service.duplicates.test.ts`: a pair with no partner was listed | Delete clears every transaction whose `possibleDuplicateOf` is the deleted id (found through the review index); `listDuplicates` skips a pair with no partner |

### T151: SC-004 with more memory

Measured as in T142: `api/scripts/generate-statement.ts` (5,000 rows, 423,145 bytes) uploaded
through the presigned POST into a new synthetic user's "BAC dólares", then
`GET /api/imports/{id}` polled through `ApiFn`. Worker time is the `Duration` of the
`ImportWorkerFn` `REPORT` log line; "upload to DONE" is the job's `updatedAt` at `DONE` minus
the object's `LastModified` (whole seconds).

| Memory | Run | Worker `Duration` | Init | Upload to `DONE` | Result |
|---|---|---|---|---|---|
| 1,024 MB | T142 (Phase 12), cold | 10,556 ms | 381 ms | — (13.1 s to the first poll that saw it) | DONE, 5,000 rows |
| 1,769 MB | `synthetic-p3-p13perf1`, cold | 9,913 ms | 478 ms | 11.9 s | DONE, 5,000 rows, 0 row errors, totals match |
| 1,769 MB | `synthetic-p3-p13perf2`, warm | 10,491 ms | — | 11.0 s | same |
| 3,008 MB | `synthetic-p3-p13perf3`, cold | 10,090 ms | 345 ms | 11.0 s | same |
| 3,008 MB | `synthetic-p3-p13perf4`, warm | 9,829 ms | — | 10.3 s | same |

**SC-004 (10 s after upload) is still not met.** Memory does not move the worker's time: it
waits on 5,000 conditional `TransactWriteItems`, 16 in flight (about 31 ms per round of 16),
not on CPU. 3,008 MB is kept as the best measured setting (research R10 records it), T151 stays
unchecked, and the SC-004 target is unchanged. Meeting it needs another decision: more writes
in flight, or a different target.

> **SC-004 revised later.** The team chose a different target: commit `4e54ea6` set SC-004 to
> 15 s after the upload completes (`docs/requirements-changes.md`, Import speed; spec.md
> SC-004; research R10) and checked T151. The runs above, 10.3 to 11.9 s from upload to
> `DONE`, meet it.

### T156–T166

| Task | Test that failed first | Fix |
|---|---|---|
| T156 | `dkim-verifier.test.ts`: a `temperror` and a throwing DNS lookup were answered `false` (rejected) | A DNS failure or a `temperror` on the bank's signature throws `ServiceUnavailableError` (503), which releases the message claim (T154) so the script sends the alert again; only a definite failure is `rejected` (contract revised first) |
| T157 | `transaction-service.merge.test.ts`, `review-service.duplicates.test.ts`: a stale version came back as `TransactionCanceledException` (500) | Merge and dismiss map a failed version condition to `409` "One of these transactions changed since you opened it. Reload and try again." |
| T158 | `connection-service.test.ts`: `list` returned `tokenHash`, `userId`, and `type` | `GET /api/connections` returns only `id, status, tokenPrefix, lastSeenAt, createdAt, revokedAt` |
| T159 | `app/lib/duplicate-pair.test.ts`: `pairSide` | Each side of a pair shows its account (and its source in words) |
| T160 | `synth.test.ts`: the Ingestion table had no `TimeToLiveSpecification` | `timeToLiveAttribute: 'ttl'` on the Ingestion table |
| T161 | `app/lib/load.test.ts`: `loaded` | The transaction, review, and connection loaders throw a `LoadError` instead of returning an empty list, so the page's `error.tsx` renders. `StaleBannerSlot` sits in the shared layout, outside every page's `error.tsx`, so a failed check shows its own error bar ("The Gmail connection could not be checked. Reload the page to try again.") instead of nothing |
| T162 | `gmail-script.test.ts` (passes on the current script; no fix) | See below |
| T163 | — (structure; `next build` and the type check cover it) | `TransactionTable`, the review inbox, the duplicate pairs, and the Connections page are server components. The browser runs only `TransactionRow` (opens the detail dialog), `ReviewRow` (Try again), `PairActions` (the two decisions), and `GmailActions` (Connect, Replace the key, Disconnect, their confirmations, and the one-time key). `GmailActions` stays at one place in the tree, so the key survives the page re-rendering after Connect |
| T164 | `process-csv.test.ts`: a re-run reported actual totals of 0 against the bank's | Rows skipped as already imported count towards the totals check |
| T165 | `date-parser.test.ts` (31/02/2026 was read), `shared/schemas/transaction.test.ts` (2026-02-30 accepted), `parsed-row-schema.test.ts` (the reason was the validator's JSON) | `DateParser.dmy`, `NewTransaction`, and `ParsedRowSchema` refuse dates that do not exist; a schema failure becomes "The date could not be read.", "The amount could not be read.", or "The currency could not be read." |
| T166 | `process-csv.test.ts`: after a write error the counter missed the saved rows, and writers kept going | Recorded as an exception in spec.md (Edge Cases, FR-004) in a `revise(implement)` commit: an import cut off at the worker's time limit may not count its rows. The code now stops every writer at the first error and counts the rows saved before it |

### T162: does the Gmail script skip a later alert in a labelled thread?

No, so the script is unchanged. Gmail search terms match messages, and a thread is returned
when any of its messages matches. Apps Script labels whole threads (`GmailThread.addLabel`
applies the label to the messages the thread has at that moment), and a message that joins
the thread later does not carry it. So `from:(…) -label:financeapp-processed` finds the thread
again through the new, unlabelled alert, and `run()` sends every message of each thread it
finds: the old ones are answered `duplicate` (their `MSG#` claims are permanent) and the new
one is recorded. Sources: a Stack Overflow answer on searching by star, where a thread
matches "if any message in a thread does not have the specified star"
(stackoverflow.com/questions/77760585), and one on labelling, where new messages arriving in
an already processed thread are not marked as processed (stackoverflow.com/questions/27055359).
The new test in `gmail-script.test.ts` pins the script's side: the query keeps the
`-label:` term, and both messages of a returned thread are sent. Whether Gmail ever gives a
new message its thread's user label is Gmail's behavior, which no test here can check; a
person with a mailbox can confirm it by replying in a labelled alert thread.

### T167–T177

| Task | Test that failed first | Fix |
|---|---|---|
| T167 | `process-csv.test.ts`: a `Total` line with 60 debits for 61 rows matched | The BAC `Total` line's debit and credit counts are kept and compared with the rows' (data-model.md revised first); a difference is a totals warning |
| T168 | `import-service.test.ts`, `imports-router.test.ts`: every job was named "statement.csv" | The job keeps the uploaded file's name |
| T169 | — (wiring; `pickerAccounts` is tested) | With no account, the import wizard opens the account form itself and continues with the new account selected |
| T170 | `app/lib/transaction-row.test.ts`: `rowAmount` | A transfer row stays muted ("Not counted") but is signed by its direction (+ in, − out) |
| T171 | — | Needs a person with a phone (below); not checked |
| T172 | `process-email.test.ts`: the response and the `MSG#` claim had no `transactionId` | `saveParsed` and `saveMatched` return the id saved or merged into; `POST /ingest/gmail` returns it and the claim keeps it |
| T173 | `connection-service.test.ts`, `review-service.duplicates.test.ts` | Rotate and revoke of an unknown connection, and dismiss of an unknown transaction, answer `404` |
| T174 | `connection-service.test.ts` (two writes), `ingestion-repository.test.ts` | `createGmail` revokes the old connections and creates the new one in one `TransactWriteItems` |
| T175 | `app/lib/duplicate-pair.test.ts`: `mergeArgs` | Code fix: each pair asks which transaction to keep ("The first (date)" / "The second (date)"); the merge keeps that one and its date |
| T176 | `transaction-service.merge.test.ts`: an alert merging into a statement row kept the row's "FM ESC" | The alert's merchant is taken, unless the merchant was set by hand |
| T177 | `app/lib/transaction-row.test.ts`: `lastContactLabel` | Connections reads "Last contact from your script …" (or "Your script has not made contact yet") |

### Phase 13 on the deployed app

Tests: `npx vitest run`, 50 files, 288 tests, all pass (Phase 12 ended at 42 files and 225
tests). `npm run typecheck` and `npx next build` are clean. `cdk synth` showed no
`AWS::SSM::Parameter` before each of the three deploys. Deploy: all three stacks ✅
(`UPDATE_COMPLETE`): Data with the Ingestion table's TTL, Api with the new code and
`ImportWorkerFn` at 3,008 MB, Web with the new pages. App
`https://d1e1bv50ijakn8.cloudfront.net`, API `https://wnco5u1tzf.execute-api.us-east-2.amazonaws.com`.

Run through `ApiFn` for the synthetic user `synthetic-p3-p13` (accounts "BN dólares" and "BAC
dólares"), and through the public ingest routes:

| Fix | Scenario | Result |
|---|---|---|
| T146 | BN dólares with 1 transaction: PATCH with BAC/CRC (what the old dialog sent) | `400` "The bank and currency can't change once the account has transactions." |
| T146 | Same account, PATCH with its own BN/USD and card 3333 (what the dialog sends now) | `200`, cards `["3333"]` ✅ |
| T165 | Manual entry dated 2026-02-30 | `400`, `fields.localDate` "Enter a date." ✅ |
| T150 | `POST /api/imports` (BN sample), then `upload-failed` | `200`, `FAILED`, "The file could not be uploaded. Try again."; again → `409`; the same file → `201` at once ✅ |
| T168, T164 | BN sample into BN dólares, then the same rows in a copy with one more blank line | `DONE`, 5 imported, `fileName` "bn-statement-usd.csv", totals match; the copy: 0 imported, 5 already imported, totals **match** (before T164 a re-run showed a mismatch) ✅ |
| T167 | BAC sample into BAC dólares | `DONE`, 65 imported, totals match with counts out 61/61, in 4/4 ✅ (2 transfers, not 58: this user registered only the two dólares accounts, so the colones IBAN is not their own) |
| T152 | BAC sample with "Balance de Transacción" renamed | `FAILED` "The statement's columns are not the expected ones for BAC." ✅ |
| T155 | A manual $15.49 on 2026-09-29 next to the statement's $15.49 row of 2026-10-01 | One pair in the review list; deleting the manual entry → `204`, then 0 pairs and no flag left on the row ✅ |
| T157 | Dismiss and merge of that pair with stale versions | `409` "One of these transactions changed since you opened it. Reload and try again." ✅ |
| T173 | Dismiss an unknown id; rotate and revoke an unknown connection | `404`, `404`, `404` ✅ |
| T174, T158 | Connect Gmail twice | The first key `401` at once, the second `200`; `GET /api/connections` fields are `createdAt, id, status, tokenPrefix` (plus `lastSeenAt`, `revokedAt` when set), no `tokenHash` or `userId` ✅ |
| T156 | `bac-card-alert.eml` (its redacted signature no longer verifies) to `POST /ingest/gmail` | `200 {"status":"rejected"}`, a definite failure is still rejected; sent again → `duplicate` ✅ |
| T160 | `describe-time-to-live` on the Ingestion table | `ENABLED`, attribute `ttl` ✅ |
| T151 | `get-function-configuration` of `ImportWorkerFn` | `MemorySize` 3008 |

Without a session the app's `/transactions`, `/review`, `/connections`, and `/import` redirect
to `/sign-in` (`307`), and `/sign-in` serves `200`.

**Still needs a person** (the agent cannot create a Cognito user or receive a real alert):

- **T171 (SC-001, SC-002), not checked**: on a phone, on the deployed app, time from opening
  "Add transaction" to the confirmation with only an amount typed (target under 10 s), and
  from Save to the confirmation (target 1 s), and record both here.
- The UI fixes in a browser: editing a BN or USD account (T146), a refused save keeping what was
  typed (T147), a new account appearing in the quick-add picker (T148), "-50" refused (T149),
  the import wizard adding the first account (T169), signed transfer amounts (T170), the
  pair's account and keep choice (T159, T175), "Last contact from your script" (T177), and the
  server-rendered lists with their dialogs (T163), including that the Gmail key stays shown
  after Connect.
- With a real bank alert: an alert merged into a statement row keeps the alert's merchant
  (T176), `POST /ingest/gmail` returns its `transactionId` (T172), and a reply in a labelled
  alert thread is still sent by the script (T162).
- SC-004 (T151) is still open: about 10 s of worker time for 5,000 rows at any memory size.
  **Revised later:** since `4e54ea6` SC-004 is 15 s (`docs/requirements-changes.md`, Import
  speed) and T151 is checked; the measured 10.3 to 11.9 s from upload to `DONE` meet it.

### Phase 13 synthetic data clean-up

After the checks, every item owned by a Phase 13 synthetic user was deleted from the
`FinanceAppP3` tables (owner: the `USER#<id>` partition, or the `userId` of a `TOKEN#` item),
and so were their objects in the raw-ingest bucket. Before deleting, a scan found no other
owner in any table.

| Store | synthetic-p3-p13perf1 | -perf2 | -perf3 | -perf4 | synthetic-p3-p13 | Total |
|---|---|---|---|---|---|---|
| `Reference` items | 1 | 1 | 1 | 1 | 2 | 6 |
| `Transactions` items | 5,000 | 5,000 | 5,000 | 5,000 | 71 | 20,071 |
| `Ingestion` items | 5,002 | 5,002 | 5,002 | 5,002 | 82 | 20,090 |
| Raw-ingest objects (`imports/`, `raw/`) | 1 | 1 | 1 | 1 | 5 (4 `imports/`, 1 `raw/`) | 9 |

Afterwards a scan found no items in any of the three tables and no objects in the bucket.
No table, bucket, or stack was deleted.

### T178: the Accounts page on the server

Added after the final `speckit.analyze` run of 2026-12-02 (finding C2): the Accounts page body
was one client component.

| Task | Test that failed first | Fix |
|---|---|---|
| T178 | `app/lib/account-row.test.ts`: `accountRow` (bank name, IBAN in fours, masked cards, "—" when missing) did not exist | `accounts/page.tsx` renders the header, empty state, and table on the server with `accountRow`; the browser runs only `AccountButton` ("Add an account" and each row's "Edit") with its `AccountDialog`, keyed by account as in T146. `AccountsClient.tsx` and `accounts/formatting.ts` are removed |

Tests: `npx vitest run`, 51 files, 291 tests, all pass. `npm run typecheck` and
`npx next build` are clean.

**Not deployed from this branch.** The `FinanceAppP3` stacks are being deployed by feature
002 at the same time, so T178 reaches AWS with feature 002's next deploy after 001 is merged
into it. On that deployed app a person checks, signed in, that the Accounts page lists the
accounts, that "Add an account" and "Edit" open the form, and that editing a BN or USD account
still starts from its own bank and currency.

### T179: a failed retry keeps the email retryable

Added after the final `speckit.analyze` run of 2026-12-02 (finding I6): `ReviewService.retry`
set the `MSG#` record to `processing` and deleted the `UNPARSED#` entry before reprocessing, so
a retry that threw (a DKIM `503`, a failed read or write) left the email in no list, a second
retry answered `404`, and the script never resent it because it had labelled it.

| Task | Test that failed first | Fix |
|---|---|---|
| T179 | `review-service.retry.test.ts`: after a throwing retry the record stayed `processing` and a second retry answered `409`; a retry left `processing` over a minute could not be retried; the pipeline was not given the stored `receivedAt`. `process-email.test.ts` (the real pipeline): `reprocessFromStore` deleted the record it did not claim, and after a failed save or a DKIM `503` the `MSG#` record was gone | `retry` keeps the reason on the `processing` record, reprocesses with the stored `receivedAt`, and deletes the `UNPARSED#` entry only once the retry ends `imported` or `rejected` (a still-`unparsed` outcome rewrites the same entry). When reprocessing throws, the record goes back to `unparsed` with its reason, the entry stays, and the error reaches the user; a second retry then records the alert. `processEmail` no longer releases a claim on a retry (`skipClaim`), and a retry left `processing` for over a minute can be retried again (T154) |

Seven of the ten new tests failed on the old code; the other three guard outcomes that already
worked (a retry ending `rejected`, a still-unknown card, and the `409` cases). Tests: `npx vitest run`, 51
files, 301 tests, all pass. `npm run typecheck` and `npx next build` are clean.

**Not deployed from this branch**, for the same reason as T178: T179 reaches AWS with feature
002's next deploy after 001 is merged into it. On that deployed app a person checks, signed in,
that a retry of an email under "Emails not understood" still records it once its card is added.
