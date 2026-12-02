# Implementation Plan: Accounts and Transaction Ingestion

**Branch**: `feature/001-accounts-and-transaction-ingestion` | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/001-accounts-and-transaction-ingestion/spec.md`

## Summary

Feature 001 brings transactions into Finance App by three routes (manual entry, BAC and Banco
Nacional statement files, and card alert emails forwarded by a Gmail Apps Script) against
accounts the user registers, keeps one record per purchase across routes, flags a stopped
Gmail connection, and lets the user delete a transaction. It is the first feature, so it also
lays down sign-in, the app shell, the three CDK stacks, and the parts of the API and data
layer its stories need.

The approach follows the fixed design: a Next.js 16 front end whose Server Actions call an
API Gateway HTTP API backed by `ApiFn`, a background `ImportWorkerFn` started by statement
uploads to S3, and DynamoDB tables keyed per user. All three routes end in
`TransactionService`. Templates for the four bank formats are declarative and tested against
the redacted samples. Following the spec and constitution VI, amounts are never converted to
USD; the design's conversion steps are removed from the diagrams in this pull request
(research R1).

## Technical Context

**Language/Version**: TypeScript 5 on Node.js 24 (front end, API, infrastructure, shared
schemas); plain Apps Script (JavaScript) for the Gmail script.

**Primary Dependencies**: Next.js 16.4 and React 19.3 (already in `package.json`), Tailwind
CSS 4; Zod; `@aws-lambda-powertools/event-handler` and `logger`; AWS SDK v3
(`lib-dynamodb`, `client-s3`, `s3-presigned-post`, `client-cognito-identity-provider`);
`mailparser`; `mailauth`; `ulid`. Infrastructure: `aws-cdk-lib`, `cdk-nextjs`, local
`esbuild` for `NodejsFunction`.

**Storage**: DynamoDB on-demand tables `Transactions`, `Reference`, `Ingestion` (PITR,
`RETAIN`); S3 bucket `raw-ingest` (private, 30-day expiry on `raw/` and `imports/`). See
[data-model.md](data-model.md).

**Testing**: Vitest (unit, golden on `docs/samples/`, CDK synth assertions);
`aws-sdk-client-mock` for AWS calls; no live credentials in tests. Signed-in scenarios are
checked on the deployed app ([quickstart.md](quickstart.md)).

**Target Platform**: AWS `us-east-2` (CloudFront global), phone and desktop browsers, down to
360 px wide.

**Project Type**: Web application: Next.js front end, serverless API, CDK infrastructure.

**Performance Goals**: Manual save confirmed within 1 s (SC-002); 5,000-row statement imported
within 15 s of upload (SC-004, research R10); an alert recorded within 15 minutes of reaching
the mailbox (SC-006).

**Constraints**: Only the AWS services and naming rules of `docs/aws-environment.md`; no Docker;
no physical resource names; no `AWS::SSM::Parameter`; integer minor units; no logging of
amounts, merchants, account numbers, or email bodies; upload size 1 byte to 1 MiB.

**Scale/Scope**: A handful of users (the team and test accounts); per user a few accounts,
hundreds of transactions a month. 9 user stories, 8 pages (sign-up, confirm, sign-in,
transactions, review, accounts, import, connections), 17 API routes plus 3 ingest routes.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Pre-research | Post-design |
|---|---|---|
| I. Every requirement traces to a 1-pager story | Pass. All 9 stories carry their IDs; changes are in `requirements-changes.md` | Pass, with one follow-up: R14 shows FR-042 (TLS 1.3) cannot be met, so the spec and `requirements-changes.md` state HTTPS only. The minimum versions were measured on the deployed app on 2026-12-02 (T143): CloudFront accepts TLS 1.0 and up, API Gateway TLS 1.2 and up, and both negotiate TLS 1.3 (`requirements-changes.md`, Transport) |
| II. Behavior in the spec, structure in the plan | Pass. Tables, services, and AWS resources appear only in plan artifacts | Pass |
| III. The stack and the diagrams are fixed | Pass. Next.js, API Gateway, Lambda, DynamoDB, S3, Cognito, CloudFront, CDK | Pass, provided the diagram updates listed below land in this pull request. Pages are server components; client components are only the shell's menu and quick-add dialog, dialogs and their forms, the import wizard, copy fields, and toasts. Every create and delete goes through a Server Action; the only direct browser write is the presigned statement upload. Sign-up, confirm, and sign-in Server Actions call Cognito directly: there is no user token yet and they touch no user data, so the rule about calling the API with the user's token does not apply to them (R11) |
| IV. Test-first; each story phase leaves the app working | Pass by plan: each story phase starts with failing tests; golden tests on all four samples; DKIM DNS and AWS SDK mocked | Pass |
| V. Nothing built ahead of need | Pass. No rollups, categories, budgets, FX, or the two unused tables (R2) | Pass. Foundational holds sign-in, the shell, `Reference`, and the stacks the first story (01-S02a) needs; `Transactions` arrives with 01-S03, `Ingestion` and the bucket with 01-S02, the ingest routes with 01-S08. The sparse `review` index is created with the `Transactions` table (T050) and first used by 01-S04: an index is part of its table, so it is not added on its own later |
| VI. Money is described honestly | Pass. No conversion; per-currency totals; integer minor units; transfers excluded; usable with one account and no linked bank | Pass |
| VII. Secrets and user data stay protected | Pass. No secret is needed in 001; ingest keys stored as hashes; every key `USER#<sub>`; logging rule | Pass |

No violations. The one exception to a rule's wording, sign-in calling Cognito directly, is recorded in Complexity Tracking.

## Diagram updates required in this pull request

Constitution III: these structural decisions differ from, or add to, `docs/diagrams/`, and
every changed Mermaid block must render.

| Diagram | Change | Source |
|---|---|---|
| `sequences/01-accounts-and-ingestion.md` | Remove `FxService`/`toUsd` and the 503 rate branch from 01-S02, 01-S03, 01-S05, 01-S08b; remove categorize and budget steps (feature 02/03 add them back); near match = same amount, currency, account, ≤ 3 days, different routes; add the 01-S10 delete sequence; 01-S08a replaces an existing connection; 01-S08c 30-day limit (`410`); 01-S04 dismiss records the declined pair, and merge and dismiss send the transactions' versions | R1–R5, R7, R8 |
| `sequences/README.md` | Convention 3 (save path) without USD conversion; "Where the design differs" currency bullet; keys table: `UNPARSED#`, `MSG#` without TTL, `ACCOUNT#.transactionCount`, `TXN#.declinedDuplicateIds`, and the review GSI's sort key `reviewSK` | R1, R4, R6, R7 |
| `class-diagram.md` | `Transaction` without `amountUsdCents`/`fxRate`/`fxDate`, with `direction`, `sourceRefs`, `declinedDuplicateIds`; `Account.transactionCount`; `IngestMessage` without `ttl`; `UnparsedEntry`; `TransactionService.delete`; `DuplicateMatcher` rule; `GoneError`; `DELETE /api/transactions/{id}`; `createGmail` replaces; 2a/2d: `AuthActions` and the sign-in pages; Transactions page without the USD line under CRC amounts; `Transaction.status` and `reviewReason` replaced by the review index sort key `DUPLICATE#<localDate>#<id>`; §4 `TransactionService` and §5a `processCsv` step 4 without `FxService`, `Normalizer`, `Categorizer`, `BudgetMatcher`, and `RollupPlanner` (features 02 to 05 add them back); 2d Transactions page: the default month comes from `GET /api/transactions` (`latestMonthWithData`) instead of `AnalyticsLoader`, and a row opens a read-only `TransactionDetailDialog` with Delete instead of the editing `TransactionDialog` | R1–R8, R11 |
| `context.md` | "Totals are kept in USD" text and module 05's "CRC→USD conversion" | R1 |
| `architecture.md` | `ImportWorkerFn` no longer calls BCCR; `raw-ingest` lifecycle 30 days; the Web stack's custom resource that sets the bucket's CORS rule; Cognito drawn inside `FinanceAppP3Api` | R1, R7, R11, R13, R15 |

## Project Structure

### Documentation (this feature)

```text
specs/001-accounts-and-transaction-ingestion/
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   ├── api.md           # /api/* routes
│   └── gmail-ingest.md  # Apps Script ↔ /ingest/gmail*
├── demo.md              # demo steps and measurements recorded at the end of each phase
└── tasks.md             # /speckit-tasks (not created here)
```

### Source Code (repository root)

```text
package.json             # root: Next.js app + npm workspaces (api, infra); scripts test, typecheck
.npmrc
vitest.config.ts         # projects: shared, api, app/lib, infra
proxy.ts                 # Next.js 16 proxy: redirect to /sign-in without a session cookie
app/
├── globals.css          # Theme tokens (@theme), light only
├── (auth)/sign-in/  (auth)/sign-up/  (auth)/sign-up/confirm/
├── (app)/page.tsx       # `/` inside the shell: a signed-in landing in Foundational, then a redirect
│                        # to /accounts (US1) and to /transactions (US2; the dashboard arrives with feature 04)
├── (app)/layout.tsx     # AppShell: nav of the pages built in 001 (R2), Add transaction, stale banner
├── (app)/transactions/  # page, loading, error, TransactionTable, TransactionRow, TransactionDetailDialog
├── (app)/review/        # page, loading, error, ReviewInbox, ReviewRow, DuplicatePairs, PairActions
├── (app)/accounts/      # page, loading, error, AccountButton, AccountDialog
├── (app)/import/        # page, loading, error, ImportWizard, ResultView
├── (app)/connections/   # page, loading, error, GmailActions
├── actions/             # Server Actions: auth, accounts, transactions, imports, review, connections
├── lib/                 # session.ts, api-client.ts
└── ui/                  # UI kit of class diagram 2b (only the components 001 uses)
shared/
├── schemas/             # Zod: NewAccount, AccountChanges, NewTransaction, NewImport, …
├── types.ts
└── money.ts             # minor units, formatting per currency, flow()
api/
├── package.json  .npmrc  tsconfig.json
├── src/
│   ├── handlers/        # api.ts (ApiFn), import-worker.ts (ImportWorkerFn)
│   ├── routers/         # accounts, transactions, imports, review, connections, ingest
│   ├── services/        # AccountService, TransactionService, TransactionQueryService,
│   │                    # ImportService, ReviewService, ConnectionService
│   ├── ingest/          # IngestPipeline, CsvReader, AmountParser, DateParser, HtmlText,
│   │                    # CsvTemplateParser, EmailTemplateParser, KindResolver,
│   │                    # TemplateRegistry, DkimVerifier, DuplicateMatcher, templates/
│   ├── repositories/    # DynamoStore, keys.ts, Transaction/Reference/Ingestion repos, RawObjectStore
│   ├── config.ts  factory.ts  errors.ts  clock.ts
│   └── gmail-script/code.ts   # the Apps Script source (pasted as Code.gs) as a string, served
│                              # by createGmail with the API URL filled in
├── scripts/             # generate-statement.ts: a 5,000-row BAC file for the SC-004 check
└── test/
    ├── unit/            # services, parsers, matcher, routers (SDK mocked)
    └── golden/          # docs/samples/* → bank-formats.md expected results
infra/
├── package.json  .npmrc  cdk.json
├── bin/app.ts           # FinanceAppP3Data, FinanceAppP3Api, FinanceAppP3Web
├── lib/data-stack.ts  api-stack.ts  web-stack.ts
└── test/synth.test.ts   # no AWS::SSM::Parameter or CDK_NEXTJS_DISTRIBUTION_ID_PARAM_NAME; no physical names; prefix
```

**Structure Decision**: The layout of the class diagram's conventions (`app/`, `shared/`,
`api/src/`), plus `infra/` for CDK. The existing Next.js app stays at the root; `api` and
`infra` are npm workspaces with their own `.npmrc`. `shared/` is imported by both the app and
the API through a TypeScript path alias, and bundled into each.

## Phase 0 and Phase 1 outputs

- [research.md](research.md): R1–R16, every unknown resolved. Open risk: `cdk-nextjs` with
  Next.js 16.4 (R15), verified in Setup. The deployed endpoints' minimum TLS versions were measured in T143 (R14).
- [data-model.md](data-model.md): entities, keys, validation, state transitions.
- [contracts/api.md](contracts/api.md), [contracts/gmail-ingest.md](contracts/gmail-ingest.md).
- [quickstart.md](quickstart.md): tests, deploy, and the story scenarios on the deployed app.

## Complexity Tracking

| Exception | Why it is needed | Simpler alternative rejected because |
|---|---|---|
| Sign-up, confirm, and sign-in Server Actions call Cognito directly, not the API with the user's token (III) | There is no user token before sign-in, and these actions read or write no user data (R11) | An unauthenticated API route that only forwards to Cognito would add a public endpoint and a hop with no check of its own |
