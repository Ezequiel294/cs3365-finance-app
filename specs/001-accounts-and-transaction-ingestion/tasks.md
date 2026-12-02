---

description: "Task list for feature 001: Accounts and Transaction Ingestion"
---

# Tasks: Accounts and Transaction Ingestion

**Input**: Design documents from `/specs/001-accounts-and-transaction-ingestion/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Required. Constitution IV makes tests first non-negotiable: in every story phase the
test tasks come first and MUST fail before that story's implementation tasks run. Ingestion
stories include golden tests on `docs/samples/`.

**Organization**: Tasks are grouped by user story so each story can be built, tested, and
demonstrated on its own. Story labels map to spec.md: US1 = 01-S02a, US2 = 01-S03, US3 =
01-S05, US4 = 01-S02, US5 = 01-S10, US6 = 01-S08, US7 = 01-S08c, US8 = 01-S04, US9 = 01-S09.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story the task belongs to
- Field rules are cited as `data-model.md Entity.field`; wording comes from the class
  diagram's section 2d copy tables unless the task says otherwise

## Path Conventions

Per plan.md: Next.js app at the root (`app/`, `proxy.ts`), shared Zod schemas and types in
`shared/`, API in `api/src/` with tests in `api/test/`, CDK in `infra/`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Bring the design documents in line with the plan, then initialize the workspaces.

- [X] T001 [P] Update `docs/diagrams/sequences/01-accounts-and-ingestion.md` per plan.md "Diagram updates required": remove `FxService`/`toUsd` and the 503 branch (01-S02, 01-S03, 01-S05, 01-S08b), remove categorize and budget steps, near match rule (research R3), 01-S04 dismiss records the declined pair and merge/dismiss send versions, 01-S08a replaces an existing connection, 01-S08c `410` after 30 days, and add a new `01-S10 — Delete a transaction` sequence (research R5)
- [X] T002 [P] Update `docs/diagrams/sequences/README.md`: convention 3 without USD conversion, the currency bullet of "Where the design differs", and the keys table (`UNPARSED#`, `MSG#` without TTL, `ACCOUNT#.transactionCount`, `TXN#.declinedDuplicateIds`, review GSI `reviewSK`)
- [X] T003 [P] Update `docs/diagrams/class-diagram.md` with every class-diagram item of plan.md "Diagram updates required" (sections 1a, 1b, 2a, 2d, 3a, 3c, 4, 5a, 5b), including `AuthActions`, the sign-in pages, and `TransactionDetailDialog`
- [X] T004 [P] Update `docs/diagrams/context.md`: remove "totals are kept in USD" and module 05's "CRC→USD conversion" wording per research R1
- [X] T005 [P] Update `docs/diagrams/architecture.md`: `ImportWorkerFn` no longer calls BCCR, `raw-ingest` 30-day lifecycle, the Web stack's CORS custom resource, Cognito inside `FinanceAppP3Api` (research R7, R11, R13, R15)
- [X] T006 Parse every Mermaid block changed by T001–T005 with a scratch validator outside the repository (`mermaid@11` and `jsdom` from `https://registry.npmjs.org/`, running `mermaid.parse` on each block) and fix any syntax error (constitution, Definition of Done)
- [X] T007 Add npm workspaces (`api`, `infra`) and scripts `test`, `typecheck`, `golden` to `package.json`, and create the root `.npmrc` with `registry=https://registry.npmjs.org/`
- [X] T008 [P] Create `api/package.json`, `api/.npmrc`, and `api/tsconfig.json` with the dependencies of plan.md Technical Context (Zod, Powertools event-handler and logger, AWS SDK v3 clients, `mailparser`, `mailauth`, `ulid`) and `aws-sdk-client-mock` for tests
- [X] T009 [P] Create `infra/package.json`, `infra/.npmrc`, `infra/cdk.json`, `infra/tsconfig.json` with `aws-cdk-lib`, `constructs`, `cdk-nextjs`, and `esbuild`
- [X] T010 Add the `@shared/*` path alias to `tsconfig.json` and `api/tsconfig.json`, and create `vitest.config.ts` with projects `shared`, `api`, `app/lib`, `infra` (research R16)
- [X] T011 Verify the R15 risk: run `next build` and a `cdk synth` of a minimal `infra/lib/web-stack.ts` using `cdk-nextjs` with Next.js 16.4; if either fails, record the error in research.md R15 as a `revise(implement)` commit before going on

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: What the first story (US1, 01-S02a) needs: sign-in, the shell, the API skeleton,
the `Reference` table, and the three stacks. Nothing else (constitution V).

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

### Tests for the foundation (write first, must fail)

- [X] T012 [P] Write `infra/test/synth.test.ts`: no template contains `AWS::SSM::Parameter`; no function has `CDK_NEXTJS_DISTRIBUTION_ID_PARAM_NAME`; no resource sets a physical name; every stack name starts with `FinanceAppP3` (research R15); the CloudFront distribution redirects HTTP to HTTPS (FR-042)
- [X] T013 [P] Write `api/test/unit/error-handler.test.ts`: `ValidationError` 400 with `fields`, `UnauthorizedError` 401, `NotFoundError` 404, `ConflictError` 409, unknown 500, always `{code, message}` (contracts/api.md); and `api/test/unit/logger.test.ts`: the logger of `api/src/logger.ts` drops amount, merchant, IBAN, card, and email-body fields, and the error log of a failed request contains none of its body (constitution VII)
- [X] T014 [P] Write `api/test/unit/auth-context.test.ts`: `userId` comes from the JWT `sub` claim only, never from the body or query
- [X] T015 [P] Write `app/lib/session.test.ts` and `app/lib/api-client.test.ts`: tokens kept in `HttpOnly`, `Secure`, `SameSite=Strict` cookies; refresh when expired; `ApiClient` sends the ID token as bearer and returns `{ok, data}` or `{ok: false, code, message, fields}` (Cognito and `fetch` mocked)

### Implementation for the foundation

- [X] T016 [P] Implement `api/src/errors.ts` (`AppError` and subclasses) and the central handler in `api/src/error-handler.ts`
- [X] T017 [P] Implement `api/src/config.ts` (`getRequired`, `getOptional`; table and bucket names from environment) and `api/src/clock.ts` (`Clock`, `SystemClock`, `today('America/Costa_Rica')`)
- [X] T018 [P] Implement `api/src/repositories/dynamo-store.ts` (`get`, `query`, `put`, `update`, `transactWrite`, typed `TransactItem`) and `api/src/repositories/keys.ts` with `user()` (other keys are added by the stories that use them)
- [X] T019 Implement `api/src/auth-context.ts`, `api/src/logger.ts` (Powertools `Logger` configured so no amount, merchant, account number, or email body is logged), and `api/src/handlers/api.ts` (Powertools HTTP router and error handler) (research R12)
- [X] T020 Implement `api/src/factory.ts` (`ServiceFactory`, singletons per container)
- [X] T021 Implement `infra/lib/data-stack.ts` with the `Reference` table (on-demand, PITR, `RETAIN`, no physical name) and `infra/bin/app.ts` creating `FinanceAppP3Data`, `FinanceAppP3Api`, `FinanceAppP3Web`
- [X] T022 Implement `infra/lib/api-stack.ts`: Cognito user pool (self sign-up, email username, email verification) and app client without secret, HTTP API with a JWT authorizer on `/api/*`, `ApiFn` (`NodejsFunction`, local esbuild) with read/write on `Reference`; outputs API URL, pool id, client id (research R11, R15)
- [X] T023 Implement `infra/lib/web-stack.ts` with `cdk-nextjs` and the full workaround of `docs/aws-environment.md` (remove `DistributionIdParameter` and `InvalidationPolicy`, delete `CDK_NEXTJS_DISTRIBUTION_ID_PARAM_NAME` on every function group); pass API URL and Cognito ids as environment variables
- [X] T024 [P] Replace the starter styles in `app/globals.css` with the class diagram 2b `Theme` tokens under `@theme`, light only (remove the dark block), and switch `app/layout.tsx` to the system font stack and the title "Finance App"
- [X] T025 [P] Create the UI kit components US1 needs in `app/ui/`: `PageHeader`, `Section`, `DataTable` (stacked cards under 640 px), `Dialog` (native `<dialog>`, full screen under 640 px), `FormField`, `Button` (pending state "Saving…"), `EmptyState`, `ErrorState`, `Skeleton`, `Toast`
- [X] T026 Implement `app/lib/session.ts` (`SessionService`) and `app/lib/api-client.ts` (`ApiClient`)
- [X] T027 Implement `app/actions/auth.ts` (`signUp`, `confirmSignUp`, `signIn`, `signOut` with `@aws-sdk/client-cognito-identity-provider`) and the pages `app/(auth)/sign-up/page.tsx`, `app/(auth)/sign-up/confirm/page.tsx`, `app/(auth)/sign-in/page.tsx`, with `app/(auth)/loading.tsx` and `app/(auth)/error.tsx` shared by the three (constitution III; the forms load no data, so they have no empty state)
- [X] T028 Implement `proxy.ts`: redirect requests without a session cookie to `/sign-in`, except the `(auth)` pages and static assets (Next.js 16 Proxy, research R11)
- [X] T029 Implement `app/(app)/layout.tsx` (`AppShell`) with `PrimaryNav` (client component; bottom tab bar under 640 px) holding only Sign out; each story adds its own item (research R2). Replace the starter `app/page.tsx` with `app/(app)/page.tsx`, the signed-in landing at `/` inside the shell, so sign-in has a page to land on
- [X] T030 Build, run all tests, deploy with the commands of quickstart.md §2, and record in `specs/001-accounts-and-transaction-ingestion/demo.md` the foundation demo: sign up, confirm, sign in, sign out

**Checkpoint**: Foundation ready; user story work can begin

---

## Phase 3: User Story 1 - 01-S02a Register an account (Priority: P1) 🎯 MVP

**Goal**: Register and edit accounts with bank, currency, IBAN, and cards.

**Independent Test**: Register the four accounts of `docs/samples/README.md`, see them listed
and in every account picker; adding card 1111 to a second account is refused.

### Tests for User Story 1 ⚠️

> Write these first and make sure they fail.

- [X] T031 [P] [US1] Write `shared/schemas/account.test.ts` for `NewAccount` and `AccountChanges` (`data-model.md Account.name`, `Account.bank`, `Account.currency`, `Account.iban`, `Account.cardLast4s`)
- [X] T032 [P] [US1] Write `api/test/unit/account-service.test.ts`: create; card already on another account refused with its name; edit adds a card; bank or currency change refused while `transactionCount > 0` (`data-model.md Account.transactionCount`); stale `version` → `ConflictError`
- [X] T033 [P] [US1] Write `api/test/unit/accounts-router.test.ts` against contracts/api.md "Accounts": status codes, bodies, and `fields` errors

### Implementation for User Story 1

- [X] T034 [P] [US1] Add `Bank`, `Currency`, and `Account` to `shared/types.ts`
- [X] T035 [P] [US1] Implement `shared/schemas/account.ts` (`NewAccount`, `AccountChanges`) per `data-model.md Account.name`, `Account.bank`, `Account.currency`, `Account.iban` (spaces removed, upper-cased), `Account.cardLast4s`, `Account.version`
- [X] T036 [US1] Add `account()` to `api/src/repositories/keys.ts` and implement `api/src/repositories/reference-repository.ts` (`getAccount`, `listAccounts`, `findAccountByCard`, `putAccount`, `updateAccount` with `version` condition)
- [X] T037 [US1] Implement `api/src/services/account-service.ts` (`list`, `create`, `update`, `validateCards`) including the lock on `data-model.md Account.bank` and `Account.currency` while `Account.transactionCount > 0`
- [X] T038 [US1] Implement `api/src/routers/accounts.ts` and mount it in `api/src/handlers/api.ts`
- [X] T039 [US1] Implement `app/actions/accounts.ts` (`listAccounts`, `createAccount`, `updateAccount`)
- [X] T040 [US1] Build `app/(app)/accounts/page.tsx`, `loading.tsx`, `error.tsx`, and `app/(app)/accounts/AccountDialog.tsx` (client) per class diagram 2d "Accounts": IBAN in groups of four, cards as "•••• 1111", bank and currency read-only once the account has transactions, "No accounts yet" empty state
- [X] T041 [US1] Add Accounts under More in `app/(app)/layout.tsx`, and make `app/(app)/page.tsx` redirect to `/accounts` (US2 moves it to `/transactions`)
- [X] T042 [US1] Build, run all tests, deploy, run the 01-S02a scenario of quickstart.md, and record the demo steps in `specs/001-accounts-and-transaction-ingestion/demo.md`

**Checkpoint**: Accounts can be registered and edited on the deployed app

---

## Phase 4: User Story 2 - 01-S03 Add a transaction by hand (Priority: P1)

**Goal**: Record money out from any page with only an amount, and see it in the transaction
list.

**Independent Test**: With one account, open "Add transaction" from any page, type only an
amount, save, and see it on today's date in the account's currency.

### Tests for User Story 2 ⚠️

- [X] T043 [P] [US2] Write `shared/schemas/transaction.test.ts` for `NewTransaction` (`data-model.md Transaction.amountMinor`, `Transaction.localDate`, `Transaction.currency`, `Transaction.direction`, `Transaction.merchantRaw`)
- [X] T044 [P] [US2] Write `shared/money.test.ts`: CRC formatted "₡14,000" (no decimals), USD "$1,234.56", minus sign "−", and `flow()` per the `Flow` table of data-model.md
- [X] T045 [P] [US2] Write `api/test/unit/transaction-service.create.test.ts`: money out saved as `purchase` with `sources = [manual]`, today's Costa Rica date, account currency by default; `TXN#` put and `ACCOUNT#` `transactionCount` increment in one `transactWrite`; unknown account → `NotFoundError`; nothing written on failure
- [X] T046 [P] [US2] Write `api/test/unit/transaction-query-service.test.ts`: list by date range newest first; `latestMonthWithData` from the newest `TXN#`
- [X] T047 [P] [US2] Write `api/test/unit/transactions-router.test.ts` for `POST` and `GET /api/transactions` per contracts/api.md

### Implementation for User Story 2

- [X] T048 [P] [US2] Add `Direction`, `TransactionKind`, `Flow`, `TransactionSource`, and `Transaction` to `shared/types.ts`, and implement `shared/money.ts`
- [X] T049 [P] [US2] Implement `shared/schemas/transaction.ts` (`NewTransaction`) per `data-model.md Transaction.accountId`, `Transaction.direction`, `Transaction.amountMinor`, `Transaction.currency`, `Transaction.localDate`, `Transaction.merchantRaw`
- [X] T050 [US2] Add the `Transactions` table with the sparse `review` GSI (`reviewPK`, `reviewSK`) to `infra/lib/data-stack.ts` and grant `ApiFn` read/write in `infra/lib/api-stack.ts`
- [X] T051 [US2] Add `txn()` to `api/src/repositories/keys.ts` and implement `api/src/repositories/transaction-repository.ts` (`get`, `listByDate`, `latest`, `putItem`, `updateItem`, `deleteItem`)
- [X] T052 [US2] Implement `api/src/services/transaction-service.ts` `create` (manual path; `data-model.md Transaction.kind`, `Transaction.sources`, `Transaction.userSetFields`, `Transaction.version`) with the account counter in the same write (research R6)
- [X] T053 [US2] Implement `api/src/services/transaction-query-service.ts` and `api/src/routers/transactions.ts` (`POST`, `GET`), mounted in `api/src/handlers/api.ts`
- [X] T054 [US2] Implement `app/actions/transactions.ts` (`createTransaction`, `listTransactions`)
- [X] T055 [P] [US2] Add `Money`, `MonthPicker`, and `Badge` to `app/ui/`
- [X] T056 [US2] Build `app/(app)/QuickAddTransaction.tsx` (client) opened by "Add transaction" in `app/(app)/layout.tsx`: amount required, date today, account preselected when there is one, currency follows the account, optional merchant or description; closes on the same page with toast "Transaction saved"; keeps values and shows the error when the save fails; with no account, asks to add one first and opens `AccountDialog`, then continues with the new account selected and typed values kept (FR-005a)
- [X] T057 [US2] Build `app/(app)/transactions/page.tsx`, `loading.tsx`, `error.tsx`, and `TransactionTable.tsx`: grouped by day newest first, with columns merchant or description, account, type, and amount marked money in or out (FR-040), summary of count, spent, and money in **per currency** (no USD), transfers in secondary text with "Not counted", empty-month and no-transactions states (class diagram 2d "Transactions", without the USD line under CRC amounts)
- [X] T058 [US2] Add Transactions as the first primary item in `app/(app)/layout.tsx` and make `app/(app)/page.tsx` redirect to `/transactions`
- [X] T059 [US2] Build, run all tests, deploy, run the 01-S03 scenarios of quickstart.md, measure SC-001 (opening the form to the confirmation, amount only, under 10 s) and SC-002 (save confirmed within 1 s) on a phone, and record the demo steps and both measurements in `specs/001-accounts-and-transaction-ingestion/demo.md`

**Checkpoint**: US1 and US2 work on the deployed app

---

## Phase 5: User Story 3 - 01-S05 Record incoming money (Priority: P1)

**Goal**: Record money in, in the currency it arrived in, on the date it became available.

**Independent Test**: Record a USD payment as money in on a CRC account with a past date; it
is listed as money in, in USD, on that date, and is absent from spending.

### Tests for User Story 3 ⚠️

- [X] T060 [P] [US3] Extend `api/test/unit/transaction-service.create.test.ts`: money in saved as `income`; a currency other than the account's is kept as entered; the entered date is stored unchanged
- [X] T061 [P] [US3] Write `app/lib/transaction-summary.test.ts` for the summary helper: income adds to money in, never to spent, per currency

### Implementation for User Story 3

- [X] T062 [US3] Handle `direction = in` → `kind = income` in `api/src/services/transaction-service.ts` (`data-model.md Transaction.direction`, `Transaction.kind`)
- [X] T063 [US3] Add the "Money out / Money in" choice and an editable currency field to `app/(app)/QuickAddTransaction.tsx`
- [X] T064 [US3] Implement `app/lib/transaction-summary.ts` and show money in as `signed` with positive tone in `TransactionTable.tsx`
- [X] T065 [US3] Build, run all tests, deploy, run the 01-S05 scenario of quickstart.md, and record the demo steps in `specs/001-accounts-and-transaction-ingestion/demo.md`

**Checkpoint**: Money in and out are both recorded

---

## Phase 6: User Story 4 - 01-S02 Import a statement file (Priority: P1)

**Goal**: Import BAC and Banco Nacional statement exports with no column mapping, row errors
reported, transfers between own accounts recognized, and safe re-runs.

**Independent Test**: Import both sample statements into the sample accounts and check the
results of `bank-formats.md` §5.

### Tests for User Story 4 ⚠️

- [X] T066 [P] [US4] Write `api/test/unit/ingest/csv-reader.test.ts`: UTF-8 with `fatal`, Windows-1252 fallback, BOM stripped, `normalize` (bank-formats.md §1)
- [X] T067 [P] [US4] Write `api/test/unit/ingest/amount-parser.test.ts` and `date-parser.test.ts` with every example of bank-formats.md §1
- [X] T068 [P] [US4] Write `api/test/unit/ingest/csv-template-parser.test.ts`: BN table layout and total row skipped; BAC sectioned state machine (preamble, detail marker, header, rows until blank, `Total` line); both-or-neither amounts is a row error with its line number
- [X] T069 [P] [US4] Write `api/test/unit/ingest/kind-resolver.test.ts` covering every rule of bank-formats.md §4, including `ownAccount` against registered IBANs and `holderName`
- [X] T070 [P] [US4] Write `api/test/golden/statements.test.ts`: `bac-statement-usd.csv` and `bn-statement-usd.csv` give the rows, totals, checksums, kinds, and every selected row of bank-formats.md §5, with the accounts of `docs/samples/README.md`
- [X] T071 [P] [US4] Write `api/test/unit/ingest/process-csv.test.ts`: the four file-level refusals with their reasons and nothing recorded; row errors do not stop the file; checksum mismatch is a warning; each row saved with its `ROWFP#` claim in one write; a re-run skips saved rows and counts them as already imported; transfers counted; the account counter updated once at the end (research R6, R10)
- [X] T072 [P] [US4] Write `api/test/unit/import-service.test.ts`: account must exist; `FILE#` claim returns `409` with the import id when done and can be re-claimed when failed; presigned POST limited to `imports/<userId>/<importId>.csv`, 1 byte to 1 MiB, 5 minutes
- [X] T073 [P] [US4] Write `api/test/unit/imports-router.test.ts` per contracts/api.md "Statement imports"
- [X] T074 [P] [US4] Extend `infra/test/synth.test.ts`: the bucket has no CORS configuration and a 30-day expiry on `raw/` and `imports/`; `ObjectCreated` on `imports/*.csv` invokes `ImportWorkerFn`; the Web stack's custom resource sets CORS for the CloudFront origin and `http://localhost:3000` (research R13)

### Implementation for User Story 4

- [X] T075 [P] [US4] Implement `api/src/ingest/csv-reader.ts`, `amount-parser.ts`, and `date-parser.ts`
- [X] T076 [P] [US4] Implement the statement templates `api/src/ingest/templates/bn-consulta-saldos.ts` and `bac-transacciones-mes.ts` exactly as bank-formats.md §2–§4
- [X] T077 [US4] Implement `api/src/ingest/template-registry.ts` (`detect`), `csv-template-parser.ts` (`extract`, `parseRow`), `kind-resolver.ts`, and `parsed-row-schema.ts`
- [X] T078 [US4] Add `importJob()`, `file()`, `rowFingerprint()` to `api/src/repositories/keys.ts` and implement `api/src/repositories/ingestion-repository.ts` (`claimFile`, `setFileStatus`, `rowClaimItem`, `putImport`, `updateImport`, `getImport`) per `data-model.md ImportJob.fileHash`, `ImportJob.status`, `ImportJob.failureReason`, `ImportJob.rowErrors`, `ImportJob.checksum`, `FileClaim.status`, and `RowClaim.hash`
- [X] T079 [US4] Implement `api/src/repositories/raw-object-store.ts` (`presignCsvUpload`, `getObject`)
- [X] T080 [US4] Add `save(userId, parsed, extraItems)` and `AlreadyClaimedError` to `api/src/services/transaction-service.ts`, storing `data-model.md Transaction.sourceRefs` and `Transaction.occurredAt`
- [X] T081 [US4] Implement `processCsv` in `api/src/ingest/ingest-pipeline.ts` per class diagram 5a without FX or categorization: parse and validate all rows, write with concurrency 16, update the account counter once, compare totals, set `IMPORT#` and `FILE#` (research R10)
- [X] T082 [US4] Implement `api/src/services/import-service.ts`, `api/src/routers/imports.ts` (mounted in `api/src/handlers/api.ts`), and `api/src/handlers/import-worker.ts`
- [X] T083 [US4] Add the `Ingestion` table to `infra/lib/data-stack.ts`; add the `raw-ingest` bucket (no CORS, lifecycle), `ImportWorkerFn` (1,024 MB, later 3,008 MB by research R10; 60 s, S3 event) and grants to `infra/lib/api-stack.ts`; add the CORS custom resource to `infra/lib/web-stack.ts`
- [X] T084 [P] [US4] Add `Stepper`, `StatTile`, and `StatusBadge` to `app/ui/`
- [X] T085 [US4] Implement `app/actions/imports.ts` (`startImport`, `getImport`)
- [X] T086 [US4] Build `app/(app)/import/page.tsx`, `loading.tsx`, `error.tsx`, and `ImportWizard.tsx` (client) per class diagram 2d "Import a statement": SHA-256 in the browser, files over 1 MiB or empty refused before upload, presigned POST, polling every 2 s, the four result tiles, totals badge, unreadable-rows table, "already imported" link, failure reason, help text per bank; with no account, an `EmptyState` asking to add one first, linking to Accounts (spec Edge Cases; superseded by T169, which opens the account form in the wizard)
- [X] T087 [US4] Add "Import a statement" under More in `app/(app)/layout.tsx`
- [X] T088 [US4] Build, run all tests, deploy, run the 01-S02 scenarios of quickstart.md, and record the demo steps in `specs/001-accounts-and-transaction-ingestion/demo.md`

**Checkpoint**: Statements import on the deployed app with the expected results

---

## Phase 7: User Story 5 - 01-S10 Delete a transaction (Priority: P2)

**Goal**: Delete a transaction after a confirmation, without it coming back on re-import.

**Independent Test**: Add a transaction, open it, delete it after confirming, and see it gone
without reloading.

### Tests for User Story 5 ⚠️

- [X] T089 [P] [US5] Write `api/test/unit/transaction-service.delete.test.ts`: one write deletes `TXN#` with its `version`, decrements `transactionCount`, and clears `possibleDuplicateOf` on a partner; stale version → `ConflictError`; `ROWFP#` and `MSG#` claims untouched
- [X] T090 [P] [US5] Extend `api/test/unit/ingest/process-csv.test.ts`: a deleted row is skipped on re-import and counted as already imported
- [X] T091 [P] [US5] Extend `api/test/unit/transactions-router.test.ts` for `DELETE /api/transactions/{id}?version=n` (204, 404, 409 with its message)

### Implementation for User Story 5

- [X] T092 [US5] Implement `delete` in `api/src/services/transaction-service.ts` (research R5; `data-model.md Transaction.version`, `Transaction.possibleDuplicateOf`) and the `DELETE` route in `api/src/routers/transactions.ts`
- [X] T093 [US5] Add `deleteTransaction` to `app/actions/transactions.ts`, revalidating the transactions page
- [X] T094 [P] [US5] Add `ConfirmDialog` to `app/ui/`
- [X] T095 [US5] Build `app/(app)/transactions/TransactionDetailDialog.tsx` (client): read-only date, account, amount, currency, merchant or description, money in or out, type, and sources; "Delete" opens a `ConfirmDialog` naming the amount, merchant or description, and date; the row disappears without reload (FR-034, FR-034a)
- [X] T096 [US5] Build, run all tests, deploy, run the 01-S10 scenarios of quickstart.md, and record the demo steps in `specs/001-accounts-and-transaction-ingestion/demo.md`

**Checkpoint**: Transactions can be removed safely

---

## Phase 8: User Story 6 - 01-S08 Connect Gmail so bank alerts arrive by themselves (Priority: P2)

**Goal**: Connect one Gmail mailbox through the script, receive BAC and BN card alerts, and
revoke access at any time.

**Independent Test**: Connect Gmail, install the script, and see a real card alert recorded
on the account holding the card; the golden tests cover both sample alerts.

### Tests for User Story 6 ⚠️

- [X] T097 [P] [US6] Write `api/test/unit/connection-service.test.ts`: `createGmail` revokes any non-revoked connection first and returns the key once; only its SHA-256 is stored; `authenticate` accepts a valid key and refuses unknown or revoked ones; first contact moves `pending` → `active`; every call updates `lastSeenAt`; `rotate` and `revoke` invalidate the old key at once
- [X] T098 [P] [US6] Write `api/test/unit/ingest/html-text.test.ts` and `email-template-parser.test.ts` (fields of bank-formats.md §6a–§6b; BN decimal comma; BAC `DEVOLUCION` → `refund`; `FIELD_MISSING`, `UNKNOWN_TYPE`)
- [X] T099 [P] [US6] Write `api/test/unit/ingest/dkim-verifier.test.ts` with a stubbed DNS resolver: a valid `d=baccredomatic.cr` or subdomain passes; an `amazonses.com` signature alone does not
- [X] T100 [P] [US6] Write `api/test/golden/alerts.test.ts`: both sample emails give exactly the rows of bank-formats.md §6c
- [X] T101 [P] [US6] Write `api/test/unit/ingest/process-email.test.ts`: raw stored under `raw/<userId>/<messageId>.eml`; repeated Message-ID → `duplicate`, including after its transaction was deleted (FR-036); disallowed sender or failed DKIM → `rejected`; `NO_TEMPLATE`, `FIELD_MISSING`, `UNKNOWN_TYPE`, `UNKNOWN_CARD` → `unparsed` with an `UNPARSED#` entry; routed by card → `imported`
- [X] T102 [P] [US6] Write `api/test/unit/connections-router.test.ts` and `ingest-router.test.ts` per contracts/api.md "Connections" and contracts/gmail-ingest.md (config, email statuses, heartbeat, `401`)
- [X] T102a [P] [US6] Write `api/test/unit/gmail-script.test.ts`: load `api/src/gmail-script/Code.gs` into a `node:vm` context with stubbed `GmailApp`, `UrlFetchApp`, `PropertiesService`, `ScriptApp`, and `Utilities`; `setup()` creates the 5-minute trigger only on a `200` from config; `run()` labels a message only after a `200` (every status of the table), leaves it unlabelled after a `5xx` or network error so the next run sends it again, and on a `401` deletes the trigger and stops; a heartbeat is sent on every run, even with no new email; the key is read from Script Properties and never logged; no fetch sets `validateHttpsCertificates: false` (FR-021, contracts/gmail-ingest.md)

### Implementation for User Story 6

- [X] T103 [US6] Add `connection()`, `token()`, `message()`, `unparsed()` to `api/src/repositories/keys.ts` and extend `api/src/repositories/ingestion-repository.ts` (`claimMessage`, `getMessage`, `updateMessage`, `putUnparsed`, `getToken`, `listConnections`, `writeConnection`, `touchConnection`) per `data-model.md Connection.status`, `Connection.tokenPrefix`, `Connection.lastSeenAt`, `IngestToken.userId`, `IngestToken.connectionId`, `MessageClaim.status`, and `UnparsedEntry.ttl`
- [X] T104 [US6] Add `putRawEmail` to `api/src/repositories/raw-object-store.ts`
- [X] T105 [P] [US6] Implement `api/src/ingest/html-text.ts`, the email templates `api/src/ingest/templates/bac-notificacion.ts` and `bn-voucher-digital.ts`, and `match`/`senderAllowlist` in `template-registry.ts`
- [X] T106 [US6] Implement `api/src/ingest/email-template-parser.ts` (`mailparser`) and `api/src/ingest/dkim-verifier.ts` (`mailauth`, injectable resolver)
- [X] T107 [US6] Implement `processEmail` in `api/src/ingest/ingest-pipeline.ts` per contracts/gmail-ingest.md processing order, using `TransactionService.save`, setting `data-model.md MessageClaim.reason` and `UnparsedEntry.reason`
- [X] T108 [US6] Implement `api/src/services/connection-service.ts` (research R8) and `api/src/gmail-script/Code.gs` (class diagram 11: `setup`, `run`, label after `2xx`, `401` removes the trigger, heartbeat, key from Script Properties, certificates validated)
- [X] T109 [US6] Implement `api/src/routers/connections.ts` and `api/src/routers/ingest.ts`, mounted in `api/src/handlers/api.ts`; add the `/ingest/gmail*` routes without the JWT authorizer to `infra/lib/api-stack.ts`
- [X] T110 [P] [US6] Add `CopyField` to `app/ui/`
- [X] T111 [US6] Implement `app/actions/connections.ts` (`connectGmail`, `listConnections`, `rotateGmail`, `revokeConnection`)
- [X] T112 [US6] Build `app/(app)/connections/page.tsx`, `loading.tsx`, `error.tsx`, `ConnectionCard.tsx`, and `GmailSetupPanel.tsx` (client) per class diagram 2d "Connections", without the last-7-days tiles: status badge, last contact, "Replace the key" and "Disconnect" with confirmations, key shown once, three steps, script, past connections
- [X] T113 [US6] Add Connections under More in `app/(app)/layout.tsx`
- [X] T114 [US6] Build, run all tests, deploy, run the 01-S08 scenarios of quickstart.md with a real alert, and record the demo steps in `specs/001-accounts-and-transaction-ingestion/demo.md`; for scenario 9, record that the email is stored as not understood (the review inbox that lists it arrives in US7, where T123 demonstrates it)

**Checkpoint**: Card alerts arrive by themselves

---

## Phase 9: User Story 7 - 01-S08c Retry an email that was not understood (Priority: P3)

**Goal**: List unread alerts with their reason and retry them once the cause is fixed.

**Independent Test**: An alert for a card on no account appears under "Emails not
understood"; after adding the card, "Try again" records it.

### Tests for User Story 7 ⚠️

- [X] T115 [P] [US7] Write `api/test/unit/review-service.retry.test.ts`: retry reprocesses the stored email and removes the `UNPARSED#` entry on success; a still-failing email keeps its entry with the new reason; not unparsed → `ConflictError`; older than 30 days by `receivedAt` → `GoneError` and the entry is removed; `listUnparsed` hides entries older than 30 days (research R7)
- [X] T116 [P] [US7] Write `api/test/unit/review-router.test.ts` for `GET /api/review` (unparsed list) and `POST /api/review/messages/{messageId}/retry` (200, 404, 409, 410)

### Implementation for User Story 7

- [X] T117 [US7] Add `GoneError` (410) to `api/src/errors.ts` and `api/src/error-handler.ts`
- [X] T118 [US7] Implement `api/src/services/review-service.ts` (`list` with unparsed emails only, `retry`) and `listUnparsed` in `api/src/repositories/ingestion-repository.ts` (`data-model.md UnparsedEntry.ttl`)
- [X] T119 [US7] Implement `api/src/routers/review.ts` (mounted in `api/src/handlers/api.ts`) and `app/actions/review.ts` (`listReview`, `retryMessage`)
- [X] T120 [P] [US7] Add `Tabs` to `app/ui/`
- [X] T121 [US7] Build `app/(app)/review/page.tsx`, `loading.tsx`, `error.tsx`, and `ReviewInbox.tsx` (client) with the "Emails not understood" tab: date received, reason in words (the reasons table of `data-model.md UnparsedEntry.reason`, and `MessageClaim.reason`), "Try again"; "All caught up" when empty
- [X] T122 [US7] Add Review with its count badge as a primary item in `app/(app)/layout.tsx`
- [X] T123 [US7] Build, run all tests, deploy, run the 01-S08c scenario of quickstart.md and 01-S08 scenario 9 (the email listed under "Emails not understood" with its reason), and record the demo steps in `specs/001-accounts-and-transaction-ingestion/demo.md`

**Checkpoint**: Unread alerts can be recovered

---

## Phase 10: User Story 8 - 01-S04 Keep one record per purchase (Priority: P3)

**Goal**: Merge exact alert/statement matches automatically and let the user decide near
matches.

**Independent Test**: An alert and a statement row for the same purchase become one
transaction; a hand entry two days before an alert is proposed and, once declined, never
again.

### Tests for User Story 8 ⚠️

- [X] T124 [P] [US8] Write `api/test/unit/ingest/duplicate-matcher.test.ts`: exact only between `csv` and `gmail` with same account, currency, amount, and date; near when dates are up to 3 days apart and no source is shared; declined pairs skipped; same-statement rows never matched; each existing transaction matched to at most one row of an import (research R3, R4)
- [X] T125 [P] [US8] Write `api/test/unit/transaction-service.merge.test.ts`: each field of the kept transaction follows research R3 "Merged fields" (one case per field, including a hand-set `merchantRaw` on either side, an alert `occurredAt`, a statement `statementRef` and `kind`, and a BN merchant cut at 30 characters losing to the alert's); the dropped one is deleted and its account counter decremented; versions checked
- [X] T126 [P] [US8] Extend `process-csv.test.ts`, `process-email.test.ts`, and `transaction-service.create.test.ts`: exact matches merge and count as merged; near matches are saved flagged
- [X] T127 [P] [US8] Write `api/test/unit/review-service.duplicates.test.ts` and extend `review-router.test.ts` for listing pairs, merge, and dismiss (declined ids recorded on both)

### Implementation for User Story 8

- [X] T128 [US8] Add `findNear` to `api/src/repositories/transaction-repository.ts` and `listReview` over the `review` GSI (`data-model.md Transaction.reviewPK`, `Transaction.reviewSK`)
- [X] T129 [US8] Implement `api/src/ingest/duplicate-matcher.ts` per research R3 and R4 (`data-model.md Transaction.declinedDuplicateIds`, `Transaction.sources`)
- [X] T130 [US8] Implement `merge` in `api/src/services/transaction-service.ts` per research R3 "Merged fields" and call the matcher from `create`, setting `data-model.md Transaction.possibleDuplicateOf` on near matches
- [X] T131 [US8] Use the matcher in `processCsv` (preloaded range, one match per row) and `processEmail` in `api/src/ingest/ingest-pipeline.ts`
- [X] T132 [US8] Add `listDuplicates` and `dismiss` to `api/src/services/review-service.ts` and the merge and dismiss routes to `api/src/routers/review.ts`
- [X] T133 [US8] Add `mergeDuplicate` and `dismissDuplicate` to `app/actions/review.ts`, and the "Possible duplicates" tab to `app/(app)/review/ReviewInbox.tsx` (pair side by side with source, date, account, amount; "Same purchase, merge them" and "Different purchases, keep both")
- [X] T134 [US8] Build, run all tests, deploy, run the 01-S04 scenario of quickstart.md, and record the demo steps in `specs/001-accounts-and-transaction-ingestion/demo.md`

**Checkpoint**: One record per purchase

---

## Phase 11: User Story 9 - 01-S09 Notice when bank emails stop arriving (Priority: P3)

**Goal**: Show a notice on every page when the script has been silent for 24 hours, with a
way to reconnect from it.

**Independent Test**: With `lastSeenAt` older than 24 hours, every page shows the notice with
its date; Reconnect issues a new key and the old one is refused.

### Tests for User Story 9 ⚠️

- [X] T135 [P] [US9] Extend `api/test/unit/connection-service.test.ts`: `stale` is true only for an `active` connection whose `lastSeenAt` is more than 24 hours old; a heartbeat with no new email keeps it fresh
- [X] T136 [P] [US9] Write `app/lib/stale-banner.test.ts` for the helper that picks the stale connection and formats "Bank emails stopped arriving on {date}."

### Implementation for User Story 9

- [X] T137 [US9] Return `stale` from `list` in `api/src/services/connection-service.ts` (`data-model.md Connection.lastSeenAt`, `Connection.status`)
- [X] T138 [US9] Implement `app/lib/stale-banner.ts` and show the banner on every page in `app/(app)/layout.tsx`, with a "Reconnect" link to `/connections?reconnect=1`
- [X] T139 [US9] Make `app/(app)/connections/page.tsx` open the "Replace the key" confirmation when `reconnect=1` is in the URL, then show the new key and steps
- [X] T140 [US9] Build, run all tests, deploy, run the 01-S09 scenario of quickstart.md, and record the demo steps in `specs/001-accounts-and-transaction-ingestion/demo.md`

**Checkpoint**: All user stories work on the deployed app

---

## Phase 12: Polish & Cross-Cutting Concerns

**Purpose**: Checks that span every story

- [X] T141 [P] Write `api/test/unit/logging.test.ts`: run a manual entry, a statement import, and an email through mocked services and assert the logger never received an amount, merchant, account number, or email body (constitution VII)
- [X] T142 [P] Add `api/scripts/generate-statement.ts` that writes a 5,000-row BAC-format file, upload it on the deployed app, and record whether SC-004 (10 s, now 15 s) is met in `specs/001-accounts-and-transaction-ingestion/demo.md`
- [X] T143 Measure the lowest TLS version the deployed CloudFront and API Gateway endpoints accept (`openssl s_client -tls1`, `-tls1_1`, `-tls1_2`) and write it into the Transport row of `docs/requirements-changes.md` as a `revise(implement)` commit (research R14)
- [X] T144 Check every page at 360 px wide, its loading, empty, and error states, and class diagram 2b rule 8 (text contrast at least 4.5:1, nothing told by colour alone, visible labels and focus, every action reachable by keyboard); fix what fails in the page's own files
- [X] T145 Run every scenario of `specs/001-accounts-and-transaction-ingestion/quickstart.md` on the deployed app and record the results in `specs/001-accounts-and-transaction-ingestion/demo.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies. T001–T006 (diagrams) come before any code, so the code
  never goes beyond the design (`process.md` §7)
- **Foundational (Phase 2)**: Depends on Setup; blocks every story
- **User stories (Phases 3–11)**: In priority order; each depends on the phases noted below
- **Polish (Phase 12)**: Depends on every story

### User Story Dependencies

- **US1 (01-S02a)**: After Foundational. No story dependencies
- **US2 (01-S03)**: Needs US1 (a transaction belongs to an account)
- **US3 (01-S05)**: Needs US2 (same form and save path)
- **US4 (01-S02)**: Needs US1 (import into an account) and US2 (transactions table and save path)
- **US5 (01-S10)**: Needs US2; its re-import test needs US4
- **US6 (01-S08)**: Needs US1 (cards route alerts) and US2
- **US7 (01-S08c)**: Needs US6
- **US8 (01-S04)**: Needs US4 and US6 (two routes to match) and US7's review page
- **US9 (01-S09)**: Needs US6

### Within Each User Story

- Tests first, and they fail before implementation
- Shared types and schemas → repositories → services → routers → Server Actions → pages
- The phase ends with build, all tests, deploy, and the demo record

### Parallel Opportunities

- T001–T005 (one diagram each), T008–T009
- Foundational tests T012–T015; then T016–T018, T024–T025
- In each story, every test task marked [P]; shared types and schemas; UI kit additions
- After US2: US4 and US6 can proceed in parallel by the two team members (different files
  except `ingest-pipeline.ts`, where `processCsv` and `processEmail` are separate functions)

---

## Parallel Example: User Story 4

```bash
# All US4 tests together:
Task: "csv-reader.test.ts"         Task: "amount-parser.test.ts and date-parser.test.ts"
Task: "csv-template-parser.test.ts" Task: "kind-resolver.test.ts"
Task: "golden/statements.test.ts"   Task: "process-csv.test.ts"
Task: "import-service.test.ts"      Task: "imports-router.test.ts"   Task: "synth.test.ts additions"

# Then the independent building blocks:
Task: "csv-reader.ts, amount-parser.ts, date-parser.ts"
Task: "templates/bn-consulta-saldos.ts and bac-transacciones-mes.ts"
Task: "Stepper, StatTile, StatusBadge in app/ui/"
```

---

## Implementation Strategy

### MVP First

1. Phase 1 Setup (diagrams first) → Phase 2 Foundational → Phase 3 US1 → Phase 4 US2
2. **Stop and validate**: with accounts and manual entry, a user who configures one account
   can keep records (SC-009). Deploy and demo

### Incremental Delivery

1. US3 (money in) → US4 (statements; Patricia's route) → demo after each
2. US5 (delete) → US6 (Gmail alerts) → US7 (retry) → US8 (duplicates) → US9 (stale notice)
3. Each phase ends deployed and demonstrated, with every test passing

### Two-Person Strategy

1. Both finish Setup and Foundational, then US1 and US2 together
2. Then one person takes US4 → US5 while the other takes US6 → US7 → US9; US8 needs both
   routes and comes last

---

## Notes

- [P] tasks touch different files and depend on nothing incomplete
- Commit each completed phase as `speckit(implement): generated phase N (USn 01-Sxx) for
  001-accounts-and-transaction-ingestion` (`process.md` §3)
- If a task shows that spec.md, plan.md, or this file is wrong, fix the artifact in a
  `revise(implement)` commit before the code goes further (`process.md` §7)
- Run `/speckit-analyze` before implementing and `/speckit-converge` before calling the
  feature done

---

## Phase 13: Convergence

- [x] T146 Key `AccountDialog` by account id (or sync its bank and currency state from `account`) in `app/(app)/accounts/AccountsClient.tsx` and `AccountDialog.tsx`, so editing a BN or USD account no longer sends BAC/CRC and is not refused for having transactions, with a test per US1/AC3, US1/AC5 (contradicts)
- [x] T147 Keep the submitted account values in state in `app/(app)/accounts/AccountDialog.tsx` so a refused save keeps what was typed per US1/AC2 (partial)
- [x] T148 Derive the quick-add account picker in `app/(app)/QuickAddTransaction.tsx` from the `accounts` prop so a newly added account appears without a reload per US1/AC1, FR-006 (partial)
- [x] T149 Refuse an amount with a minus sign or other non-numeric characters in `toMinor` in `app/(app)/QuickAddTransaction.tsx`, with a test, per US2/AC4 (contradicts)
- [x] T150 Mark the import `PROCESSING` at the start, mark the job and `FILE#` claim `FAILED` when `processCsv` throws or the upload fails, and let a stuck claim be claimed again, per FR-017, Edge Cases (interrupted import), `data-model.md ImportJob.updatedAt`, `ImportJob.status`, `FileClaim.status` (partial)
- [X] T151 Bring a 5,000-row import under 10 s after upload (measured 10.6 s of worker time), or revise SC-004 in a `revise(...)` commit, per SC-004, plan: R10 (partial)
- [x] T152 Compare the BAC and BN detail header with the template in `api/src/ingest/csv-template-parser.ts` and fail with the columns message when it differs, with a test, per FR-013, US4/AC9 (partial)
- [x] T153 Make `deleteUnparsed` in `api/src/repositories/ingestion-repository.ts` delete the `UNPARSED#` item, not only its `reason`, and make `listUnparsed` and `reasonText` tolerate an entry with no reason, per US7/AC1, FR-025 (partial)
- [x] T154 Let `claimMessage` take back a `MSG#` claim still `processing` (or release it when `processEmail` throws) so a resent alert is not answered `duplicate` and lost, per FR-021, FR-026, US6/AC10, `data-model.md MessageClaim.claimedAt`, `MessageClaim.status` (partial)
- [x] T155 On delete, clear the flag of any transaction whose `possibleDuplicateOf` is the deleted id, and skip pairs with no partner in `ReviewService.listDuplicates`, per FR-035, US8/AC3-5, plan: R5 (partial)
- [x] T156 Treat a DKIM `temperror` or DNS failure in `api/src/ingest/dkim-verifier.ts` as a retryable 5xx and reject only on a definite failure, per FR-021, FR-022 (partial)
- [x] T157 Map condition failures in `TransactionService.merge` and `dismissDuplicate` to `409` instead of `500`, per contracts/api.md (contradicts)
- [x] T158 Return only `id, status, tokenPrefix, lastSeenAt, createdAt, revokedAt` from `ConnectionService.list`, keeping `tokenHash` and `userId` out of `GET /api/connections`, per contracts/api.md, `data-model.md Connection.id`, `Connection.status`, `Connection.tokenPrefix`, `Connection.lastSeenAt`, `Connection.createdAt`, `Connection.revokedAt`, Constitution VII (contradicts)
- [x] T159 Show each side's account in the "Possible duplicates" pair in `app/(app)/review/DuplicatePairs.tsx` per US8/AC2 (partial)
- [x] T160 Set `timeToLiveAttribute: 'ttl'` on the `Ingestion` table in `infra/lib/data-stack.ts` per plan: R7, FR-025a (partial)
- [x] T161 Stop the page loaders in `app/actions/transactions.ts`, `review.ts`, `connections.ts`, and `StaleBannerSlot.tsx` from turning an API failure into an empty result, so `error.tsx` renders, per Constitution III, FR-032 (partial)
- [x] T162 Check whether the Gmail script's thread-level `-label:financeapp-processed` search skips a later alert threaded with a labelled one, and track messages one by one if it does, per FR-021, SC-006 (partial)
- [x] T163 Render the transaction, connection, and review lists on the server, keeping only the dialog triggers and forms as client components, per Constitution III (contradicts)
- [x] T164 Include rows skipped as already imported in the statement totals comparison in `processCsv`, so a re-run or an overlapping statement does not report a false mismatch, per FR-018, US4/AC7, US4/AC11 (partial)
- [x] T165 Refuse impossible calendar dates in `DateParser.dmy` and `NewTransaction`, and give schema failures a plain row-error reason, per FR-014, US4/AC3 (partial)
- [x] T166 Repair the account's `transactionCount` when an interrupted import is re-run, or record the exception in spec.md, per FR-004, plan: R6 (partial)
- [x] T167 Compare the BAC `Total` line's debit and credit counts as well as its sums, per FR-012, `data-model.md ImportJob.checksum` (partial)
- [x] T168 Store the uploaded file's name instead of the fixed "statement.csv" in `api/src/services/import-service.ts`, per data-model.md ImportJob.fileName (partial)
- [x] T169 Open the account form from the import wizard when the user has no account and continue with the new account selected, per Edge Cases (no account) (partial)
- [x] T170 Show whether money came in or went out on transfer rows in `app/(app)/transactions/TransactionTable.tsx` per FR-040 (partial)
- [ ] T171 Measure the open-to-confirmation time (10 s) and save confirmation (1 s) on a phone on the deployed app and record them in demo.md, per SC-001, SC-002 (partial)
- [x] T172 Return the saved or merged transaction id from `saveParsed` and put it in the `POST /ingest/gmail` response and the `MSG#` claim, per contracts/gmail-ingest.md, `data-model.md MessageClaim.transactionId` (partial)
- [x] T173 Return `404` for an unknown connection on rotate and revoke and for an unknown transaction on dismiss, per contracts/api.md (partial)
- [x] T174 Revoke the old connections and create the new one in a single `TransactWriteItems` in `ConnectionService.createGmail`, per plan: R8, FR-019a (partial)
- [x] T175 Let the user choose which transaction to keep when merging a pair, or record the fixed choice in research R3, per FR-029, plan: R3 (partial)
- [x] T176 Take the alert's merchant when an alert merges into a statement row in `mergeIntoExisting`, per FR-027, plan: R3 merged fields (partial)
- [x] T177 Label `lastSeenAt` on Connections as the script's last contact, not "Last email received", per SC-006 (partial)
- [x] T178 Render the Accounts page on the server in `app/(app)/accounts/page.tsx` (header, empty state, and table of accounts), keeping only the "Add an account" and "Edit" triggers and `AccountDialog` as client components, with a test through a helper in `app/lib/`, per Constitution III, plan.md Constitution Check (III: pages are server components), analyze 2026-12-02 C2 (contradicts)
- [ ] T179 Keep a failed retry's email retryable in `ReviewService.retry` (`api/src/services/review-service.ts`): set the `MSG#` record to `processing` keeping its reason (with `claimedAt`), reprocess with the stored `receivedAt`, delete the `UNPARSED#` entry only once `reprocessFromStore` ends `imported` or `rejected` (a still-`unparsed` outcome rewrites the same entry), and when it throws put the record back to `unparsed` with its reason and rethrow; `processEmail` does not release a claim it did not take (`skipClaim`), and a retry left `processing` for over a minute can be retried again, with tests in `review-service.retry.test.ts` and `process-email.test.ts`, per US7/AC2, FR-024, FR-025, research R7, T154, `data-model.md MessageClaim.status`, `UnparsedEntry`, analyze 2026-12-02 I6 (contradicts)
