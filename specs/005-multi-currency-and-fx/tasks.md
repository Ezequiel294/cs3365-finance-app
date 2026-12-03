---

description: "Task list for feature 005: Multi-Currency and FX"
---

# Tasks: Multi-Currency and FX

**Input**: Design documents from `/specs/005-multi-currency-and-fx/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Required. Constitution IV makes tests first non-negotiable: in every story phase the
test tasks come first and MUST fail before that story's implementation tasks run. The BCCR is
tested only with canned HTTP responses (research R11).

**Organization**: Tasks are grouped by user story so each story can be built, tested, and
demonstrated on its own. Story labels map to spec.md: US1 = 05-S01, US2 = 05-S02, US3 =
05-S06. Test tasks name the spec scenarios they cover as "S<story>.<scenario>" (for example
S2.5 = Story 2, scenario 5).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story the task belongs to
- Field rules are cited as `data-model.md <heading> Entity.field` (this feature's data model,
  or 001's to 004's where the entity is theirs and unchanged); wording comes from research R9
  unless the task says otherwise

## Path Conventions

001's layout (001 plan.md): Next.js app at the root (`app/`), shared Zod schemas, types, and
money arithmetic in `shared/`, API in `api/src/` with tests in `api/test/`, CDK in `infra/`.
App tests run in 001's `app/lib` Vitest project (plan.md Structure Decision).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Bring the design documents in line with the plan before any code.

- [X] T001 Align `specs/005-multi-currency-and-fx/data-model.md` ("Combined estimate", variant `none`) and `research.md` R5 with spec FR-005 as clarified on 2026-12-02 (second session): no estimate unless each currency has a spent or money in figure other than zero; and add to the "Combined estimate" row of `docs/requirements-changes.md` that "Combined figures in" is shown only to users with accounts or transactions in both currencies (spec Clarifications). Done before implementation, in the `revise(clarify)` commit that applied the clarify answers, so `/speckit-analyze` reads consistent artifacts
- [X] T002 [P] Rewrite `docs/diagrams/sequences/05-multi-currency-and-roles.md` per plan.md "Diagram updates required" (intro, 05-S01, 05-S02, 05-S06): no USD amount or rate on a transaction, the summary and the estimate line, `GET /api/fx/rate` → `FxService.latest(today)` with the `LATEST` item, the daily check, the 10-minute pause, the 1.5 s BCCR request and the page's 2 s limit, `combine` on the page; no `toUsd`, no refused save; 05-S06 without `Fx.toUsd` and with the mixed-currency account
- [X] T003 [P] Update `docs/diagrams/sequences/README.md`: the 05-S02 row title, the global `FX#USD-CRC` / `LATEST` key (replacing `FX#USD-CRC#<date>`), the per-user `CURRENCY#<currency>` count, and `PROFILE` holding the week start and the combined currency (research R2, R6, R7)
- [X] T004 [P] Update `docs/diagrams/class-diagram.md` with every class-diagram item of plan.md "Diagram updates required" (§1a, §2b rule 6, §2d Transactions and Settings, §3a, §3c, §4, §9, the error hierarchy), including the wording table of research R9
- [X] T005 [P] Update `docs/diagrams/context.md` (module 05 box, the rate arrow to the transaction list, the BCCR row) and `docs/diagrams/architecture.md` (the `ApiFn → BCCR` label and the note on the parameter read and the 1.5 s limit) per plan.md
- [X] T006 Parse every Mermaid block changed by T002–T005 in `docs/diagrams/` with a scratch validator outside the repository (`mermaid@11` and `jsdom` from `https://registry.npmjs.org/`, running `mermaid.parse` on each block) and fix any syntax error (constitution, Definition of Done)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Features 001 to 004 already hold every route that records a transaction in its
own currency, the per-currency summary of the Transactions page, the rollup planner, the
`PROFILE` item, and the Settings page. US1 needs nothing else, so this phase only confirms
that baseline (constitution V).

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T007 Confirm feature 004 is done: every task in `specs/004-dashboard-and-insights/tasks.md` is checked or moved to the backlog, `npm test` and `npm run typecheck` pass on this branch, and the 004 stacks are deployed; record the baseline commit in `specs/005-multi-currency-and-fx/demo.md`

**Checkpoint**: Foundation ready; user story work can begin

---

## Phase 3: User Story 1 - 05-S01 See every amount in the currency it occurred in (Priority: P1) 🎯 MVP

**Goal**: Prove that every amount, on every page, stays in the currency it was recorded in,
that lists keep currencies apart, and that no write ever converts or adds a rate.

**Independent Test**: With a ₡14,000 purchase on "BAC colones", a $12.00 purchase on "BAC
dólares", and a $40.00 manual entry on "BAC colones", open October's transactions and see
"₡14,000", "$12.00", and "$40.00" on their rows, the summary line giving spent per currency,
and no row with a converted amount.

### Tests for User Story 1 ⚠️

> Write these first, and see each one fail before the phase's implementation task runs
> (constitution IV). Where 001 to 004 already meet a scenario, a new test would pass at once,
> so prove it can fail instead: in a scratch change, break the code path it guards (for
> example, convert the amount, drop the currency, or add the two currencies), run the test and
> see it fail, revert the scratch change, and record in the task's commit which break made it
> fail. A test that cannot be made to fail this way does not check the scenario and is
> rewritten.

- [X] T008 [P] [US1] Write `api/test/unit/transaction-service.no-conversion.test.ts`: for a CRC and a USD transaction, after create, update (category, tags, type), merge, `fileWaiting`, and delete in `api/src/services/transaction-service.ts`, the stored item's `amountMinor` and `currency` equal what was recorded, and no stored transaction has an attribute holding a converted amount or a rate (any key matching `/usd|fx|rate/i` other than those 001 defines) (S1.2, FR-002, SC-001; 001 `data-model.md` Transaction `Transaction.amountMinor`, `Transaction.currency`)
- [X] T009 [P] [US1] Extend `app/lib/transaction-summary.test.ts`: a month with ₡52,300 and $3,314.91 of spending and $2,018.67 in gives one `CurrencySummary` per currency, never one added to the other, in CRC then USD order; a transfer or card payment adds to `count` but to no figure (S1.3, FR-003)
- [X] T010 [P] [US1] Extend `app/lib/transaction-row.test.ts` and `app/lib/duplicate-pair.test.ts`: a ₡14,000 purchase reads "₡14,000" and a $40.00 entry on a colones account reads "$40.00" in the row and the detail values, and each side of a duplicate pair shows its own currency; neither returns any other amount (S1.1, S1.4, FR-001)
- [X] T011 [P] [US1] Extend `app/lib/dashboard-labels.test.ts` and `api/test/unit/budgets/budget-matcher.test.ts` (003's budget matcher tests): a dollar purchase is in no colones figure of the dashboard and counts in no colones budget, and the reverse (S1.5; 004 FR-028, 003 FR-010); add only the cases not already present

### Implementation for User Story 1

- [X] T012 [US1] Confirm every test of T008–T011 was seen to fail first, by a real gap or by the scratch break the note above describes; make any test that fails on the unbroken code pass by changing only the file at fault, and confirm the "To categorize" row in `app/(app)/review/ReviewInbox.tsx` and the duplicate pairs in `app/(app)/review/DuplicatePairs.tsx` pass each transaction's own `currency` to `app/ui/Money.tsx`, and that `app/(app)/import/ResultView.tsx` shows counts and the totals check, with no amount in another currency (S1.1, FR-001). If a page converts or adds amounts, record it and revise spec or plan in a `revise(implement)` commit before changing the code
- [X] T013 [US1] Build, run all tests, deploy, run quickstart.md §4 step 1, and record the demo steps in `specs/005-multi-currency-and-fx/demo.md`

**Checkpoint**: Every amount on every page is in the currency it happened in, and the tests prove no write converts it

---

## Phase 4: User Story 2 - 05-S02 Choose a currency for combined figures and see the rate (Priority: P2)

**Goal**: The BCCR rate, checked once a day when a page needs it; the combined estimate under
the Transactions page's summary, with its rate, date, age, and source; the too-old and
unavailable lines; and "Combined figures in" with the rate line in Settings for users with
both currencies.

**Independent Test**: With October's colones spending of ₡52,300, dollar spending of
$3,314.91, and a latest BCCR buy rate of ₡510.95 per dollar dated today, open October's
transactions and read "In colones, both currencies together: Spent ≈ ₡1,746,053" with
"Estimate at ₡510.95 per dollar, BCCR buy rate of Dec 2, 2026."; switch "Combined figures in"
to Dollars in Settings and read "Spent ≈ $3,417.27".

### Tests for User Story 2 ⚠️

> Write these first and make sure they fail.

- [X] T014 [P] [US2] Write `shared/fx.test.ts`: `parseRate("510.95")` gives the exact fraction 51095/100, a rate with 8 decimals is kept whole, and a non-positive or non-numeric text is refused; `combine(5230000, 331491, "510.95", "CRC")` is 174605300 (₡1,746,053) and `combine(331491, 5230000, "510.95", "USD")` is 341727 ($3,417.27); values exactly halfway round to even in both directions, a negative part is added as it is, and the result is always an integer, a multiple of 100 for CRC (S2.3, S2.4, FR-009, SC-004; research R4; `data-model.md` Latest exchange rate `FxRate.rateText`)
- [X] T015 [P] [US2] Write `api/test/unit/fx/bccr-rate-provider.test.ts` with an injected `fetch` and parameter reader and fake timers: the URL is `{endpoint}/{indicator}/series?fechaInicio=<today−7>&fechaFin=<today>&idioma=ES` with `yyyy/mm/dd` dates built by `URLSearchParams`; the indicator is the one the provider is given (the stack's `BCCR_INDICATOR`), one `GetParameters` reads only `endpoint` and `token`; the `Authorization: Bearer <token>` header is sent and appears in no log line; the latest entry on or before today with a positive value is returned with its own date (a Friday rate read on Sunday); the rate text comes from the response's source text and the test fails if `context.source` is unavailable; a JSON string value is used as it is; an empty series, a non-`200` status, a malformed body, a non-positive value, and a request that has not answered after 1.5 s each return no rate; parameters are read once per instance (research R1, R3, R4, R10, R11; `data-model.md` Latest exchange rate `FxRate.rateText`, `FxRate.rateDate`)
- [X] T016 [P] [US2] Write `api/test/unit/fx-service.test.ts` with a fake provider, the fake aggregates store of `api/test/helpers/fake-aggregates.ts`, and a `FixedClock`: `latest(today)` returns the stored item without calling the provider when `checkedOn` is today; within 10 minutes of `failedAt` it returns the stored item (or none) without calling; otherwise it calls once, puts `LATEST` with `checkedOn = today` and `source` "BCCR buy rate", and does not overwrite a newer stored `rateDate`; a provider failure sets `failedAt` and returns the stored item; a rate more than 7 days old is still returned (the page decides) (S2.5–S2.7, S2.9, FR-008, FR-010, FR-012; research R2; `data-model.md` Latest exchange rate `FxRate.rateDate`, `FxRate.source`, `FxRate.checkedOn`, `FxRate.obtainedAt`, `FxRate.failedAt`)
- [X] T017 [P] [US2] Write `api/test/unit/fx-router.test.ts` against contracts/api.md "Exchange rate": `GET /api/fx/rate` answers `200 {rate}` with the stored rate, `200 {rate: null}` with none, and still `200` when the provider times out or fails; it needs the user's token like every route
- [X] T018 [P] [US2] Write `api/test/unit/rollups/rollup-planner.currency.test.ts`: `plan(undefined, t)` adds `+1` to `CURRENCY#<t.currency>` for every kind, `excluded` included; `plan(t, undefined)` adds `−1`; an edit of category, tags, or type nets to no `CURRENCY` delta; a merge of two transactions into one nets `−1`; an import row merged into an existing transaction nets `0` (research R7; `data-model.md` Currency count `CurrencyCount.currency`, `CurrencyCount.count`)
- [X] T019 [P] [US2] Extend `api/test/unit/transaction-service.create.test.ts`, `transaction-service.delete.test.ts`, `transaction-service.merge.test.ts`, and `api/test/unit/ingest/process-csv-rollups.test.ts`: each write carries its `CURRENCY` delta in the same `transactWrite`; the worst-case merge plans at most 75 items (research R7); in an import, excluded rows are grouped by the shared `CURRENCY` key, at most 49 rows per write, and exact matches are still written alone; after every write of the fixtures, each `CURRENCY` count equals the user's transactions in that currency
- [X] T020 [P] [US2] Extend `api/test/unit/settings-service.test.ts` and `api/test/unit/settings-router.test.ts`, and write `shared/schemas/settings.test.ts`: `combinedCurrency` is `CRC` when never saved; `PUT` with only `weekStart` keeps `combinedCurrency` and the reverse; an empty body, an unknown currency, or an unknown field is `400`; `currencies` is the union of the account currencies and the currencies whose count is above zero, so a colones-only user with one dollar entry gets both and drops back to one when it is deleted; another user's counts are never read (S2.2, S2.3, S2.10, spec Edge Cases, FR-006, FR-018; contracts/api.md "Settings"; `data-model.md` User settings `UserSettings.combinedCurrency`, "Derived records" `SettingsView.currencies`)
- [X] T021 [P] [US2] Write `api/test/unit/backfill-currency-counts.test.ts`: the script counts every transaction by currency, of every kind, puts each `CURRENCY#` item (not `ADD`), limits itself to one partition with `--user`, and a second run gives the same items (research R7)
- [X] T022 [P] [US2] Write `app/lib/combined-estimate.test.ts` for `combinedEstimate(summary, rate, combinedCurrency, today)` and `estimateLine(...)`: one currency, or a second currency whose spent and money in are both zero, gives none (S2.8, FR-005 as clarified); the October example gives "In colones, both currencies together: Spent ≈ ₡1,746,053 · In ≈ ₡1,031,439. Estimate at ₡510.95 per dollar, BCCR buy rate of Dec 2, 2026." and its dollar version, placed after the per-currency figures it combines (S1.6, S2.1, S2.3, FR-004, FR-007); a rate dated four days before today ends "(4 days old)" and one day "(1 day old)" (S2.5, FR-011); more than 7 days gives "No combined estimate: the latest BCCR rate is from {date}, more than 7 days old." (S2.6); no rate gives "No combined estimate: the BCCR rate couldn't be loaded." (S2.7, FR-012); a newer rate recomputes without changing the summary (S2.9); `showsCombinedSetting(view)` is true only when `currencies` holds both (S2.2, S2.10); `rateLine(rate, today)` gives "Latest rate: ₡510.95 per dollar, BCCR buy rate of Dec 2, 2026.", the same with "(4 days old)" for an aged rate, and "The BCCR rate couldn't be loaded." with none (S2.2, FR-013); Costa Rica's date decides today at 00:30 UTC (research R5, R9; `data-model.md` "Derived records" `CombinedEstimate`)
- [X] T023 [P] [US2] Write `app/lib/fx-loader.test.ts`: `latestRate()` returns the route's rate, and returns `null` when the call fails or has not answered after 2 s (fake timers) (S2.7, FR-012, SC-006; research R3)
- [X] T024 [P] [US2] Extend `infra/test/synth.test.ts`: `ApiFn`'s policy allows only `ssm:GetParameters` on `/FinanceApp/bccr/endpoint` and `/FinanceApp/bccr/token` (research R10), its environment has `BCCR_PARAMETER_PATH` and `BCCR_INDICATOR=317` (research R1) and no parameter value, and no template contains `AWS::SSM::Parameter` (constitution VII; research R10)

### Implementation for User Story 2

- [X] T025 [P] [US2] Add `FxRate` and `SettingsView` to `shared/types.ts`, `combinedCurrency` to `UserSettings` (`data-model.md` Latest exchange rate `FxRate.rateText`, `FxRate.rateDate`, `FxRate.source`, `FxRate.obtainedAt`; User settings `UserSettings.combinedCurrency`; "Derived records" `SettingsView.currencies`), and the `{weekStart?, combinedCurrency?}` shape, at least one field, to `shared/schemas/settings.ts`
- [X] T026 [P] [US2] Implement `shared/fx.ts` (`parseRate`, `combine` with `BigInt`, one half-even rounding; research R4)
- [X] T027 [US2] Add `Keys.fxLatest()` (`PK = FX#USD-CRC`, `SK = LATEST`) and `Keys.currencyCount(currency)` to `api/src/repositories/keys.ts`; add `getFxLatest`, `putFxLatest` (conditional on no newer `rateDate`), `markFxFailure`, and `getCurrencyCounts(userId)` (one `BatchGetItem`) to `api/src/repositories/aggregate-repository.ts` (`data-model.md` Latest exchange rate `FxRate.checkedOn`, `FxRate.failedAt`; Currency count `CurrencyCount.count`)
- [X] T028 [US2] Add the `CURRENCY` delta to `RollupPlanner.plan(old, next)` in `api/src/rollups/rollup-planner.ts` as a separate term for every kind, netted with the others (research R7); confirm `TransactionService` in `api/src/services/transaction-service.ts` and `planWrites` in `api/src/ingest/ingest-pipeline.ts` pass and count the new key
- [X] T029 [US2] Add `@aws-sdk/client-ssm` to `api/package.json` (installed from `https://registry.npmjs.org/`), `bccrParameterPath` and `bccrIndicator` to `api/src/config.ts`, and implement `api/src/fx/bccr-rate-provider.ts` (`FxRateProvider.latest(today)`: `GetParameters` with decryption once per instance, one request with `AbortSignal.timeout(1500)`, the source-text parse, logging only status, duration, and `rateDate`; research R1, R3, R4, R10)
- [X] T030 [US2] Implement `api/src/services/fx-service.ts` (`latest(today)` per research R2) and register it with the provider in `api/src/factory.ts`
- [X] T031 [US2] Add `api/src/routers/fx.ts` (`GET /api/fx/rate`, contracts/api.md "Exchange rate") and register it in `api/src/handlers/api.ts`
- [X] T032 [US2] Extend `api/src/services/settings-service.ts` (`get` returns `SettingsView` with `currencies` from `ReferenceRepository.listAccounts` and `getCurrencyCounts`; `update` merges the fields sent) and make `api/src/routers/settings.ts` take the new `SettingsChanges` (research R6)
- [X] T033 [US2] Grant `ApiFn` `ssm:GetParameters` on `arn:aws:ssm:<region>:<account>:parameter/FinanceApp/bccr/endpoint` and `…/token` only, and set `BCCR_PARAMETER_PATH=/FinanceApp/bccr` and `BCCR_INDICATOR=317` in `infra/lib/api-stack.ts` (research R1, R10); create no parameter and no KMS key (research R10)
- [X] T034 [US2] Implement `api/scripts/backfill-currency-counts.ts` (`--transactions-table`, `--aggregates-table`, `--user <sub>`; put each count) per research R7
- [X] T035 [P] [US2] Implement `app/lib/combined-estimate.ts` (`combinedEstimate`, `estimateLine`, `showsCombinedSetting`, `rateLine`; research R5, R9) and `app/lib/fx-loader.ts` (server-only `latestRate()` through `app/lib/server-api.ts` with `AbortSignal.timeout(2000)`, `null` on any failure; research R3)
- [X] T036 [US2] In `app/(app)/transactions/page.tsx`, when `combinedEstimate` can apply (FR-005), read `getSettings()` from `app/actions/settings.ts` and `latestRate()` in parallel and render the estimate, too-old, or unavailable line in secondary text under the summary line, never in place of it (S1.6, S2.1, S2.4–S2.9, FR-004, FR-005, FR-007, FR-011, FR-012)
- [X] T037 [US2] In `app/(app)/settings/page.tsx` and `app/(app)/settings/PreferencesForm.tsx`, show "Combined figures in" (Colones, Dollars), its hint, and the rate line from `rateLine` only when `showsCombinedSetting`, read the rate through `latestRate()` only then, and send `combinedCurrency` with the week start through `app/actions/settings.ts`; the toast "Settings saved" (S2.2, S2.3, S2.10, FR-006, FR-013)
- [X] T038 [US2] Build and run all tests; check the BCCR parameters as quickstart.md §2 says (never the `token` parameter's value); deploy; run `api/scripts/backfill-currency-counts.ts` as quickstart.md §3 says before any scenario that records a transaction (an agent runs it with `--user` on its synthetic users only; the full run is the owner's); record the deploy and the backfill in `specs/005-multi-currency-and-fx/demo.md`
- [X] T038a [US2] On the deployed app, run quickstart.md §4 steps 2, 3, 5, and 6 and the post-deploy rate comparison of §2; record the demo steps in `specs/005-multi-currency-and-fx/demo.md`, and the 5,000-row import time there and in the "Import speed" row of `docs/requirements-changes.md`

**Checkpoint**: A month in both currencies shows one labeled estimate with its rate, and Settings lets a two-currency user choose its currency

---

## Phase 5: User Story 3 - 05-S06 Import a statement and keep its currency (Priority: P3)

**Goal**: Prove that statements take their currency from the statement or the account, that
nothing is converted on import, and that an account holding both currencies takes imports,
alerts, and entries in their own currency.

**Independent Test**: Import `docs/samples/bac-statement-usd.csv` into "BAC dólares" and
`docs/samples/bn-statement-usd.csv` into "BN dólares", and see every recorded amount in
dollars equal, to the cent, to the amount printed in the file; deliver a BAC alert for card
`1111` reading "Monto: USD 12.00" and see a $12.00 purchase on "BAC colones".

### Tests for User Story 3 ⚠️

> Write these first, and see each one fail before the phase's implementation task runs
> (constitution IV). Where 001 already meets a scenario, a new test would pass at once,
> so prove it can fail instead: in a scratch change, break the code path it guards (for
> example, convert the amount, take the currency from the wrong place, or refuse the file), run the test and
> see it fail, revert the scratch change, and record in the task's commit which break made it
> fail. A test that cannot be made to fail this way does not check the scenario and is
> rewritten.

- [X] T039 [P] [US3] Extend `api/test/golden/statements.test.ts`: every recorded row of both samples has the amount printed on its line, to the minor unit, and `currency` `USD`, taken from `Moneda` for BAC and from the account for BN, with no currency asked (S3.1–S3.4, FR-014, FR-015, SC-002)
- [X] T040 [P] [US3] Add `api/test/golden/fixtures/bac-card-alert-usd.eml` (a copy of `docs/samples/bac-card-alert.eml` with only its amount line changed to `Monto: USD 12.00`, research R8) and a case in `api/test/golden/alerts.test.ts`, kept apart from the sample cases: a $12.00 purchase in `USD` on "BAC colones", not converted and not refused (S3.5, FR-016); and assert that the two real sample alerts' cases (001) still record ₡2,000.00 and ₡113.00 in `CRC`, adding the assertion where a case checks only other fields (SC-002)
- [X] T041 [P] [US3] Extend `api/test/unit/ingest/process-csv.test.ts`: with "BAC dólares" holding a ₡2,000 manual entry, importing `bac-statement-usd.csv` records 65 rows in `USD` and is neither refused nor converted, and the account's transactions keep both currencies (S3.6, FR-017); a BAC statement whose `Moneda` is `EUR` is refused whole with "This statement is in EUR, but the account BAC dólares is in USD." (S3.7)

### Implementation for User Story 3

- [X] T042 [US3] Confirm every test of T039–T041 was seen to fail first, by a real gap or by the scratch break the note above describes; make any test that fails on the unbroken code pass by changing only the file at fault in `api/src/ingest/`; if a route converts or refuses a currency the spec keeps, record it and revise spec or plan in a `revise(implement)` commit before changing the code
- [X] T043 [US3] Build, run all tests, deploy, run quickstart.md §4 step 4, and record the demo steps in `specs/005-multi-currency-and-fx/demo.md`

**Checkpoint**: All user stories work on the deployed app

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Checks that span every story

- [X] T044 [P] Extend `api/test/unit/logging.test.ts`: a BCCR call (success, failure, timeout), `GET /api/fx/rate`, a settings save, the currency backfill, and a transaction write with its `CURRENCY` delta never log the token, the `Authorization` header, an amount, or merchant text (constitution VII; research R10)
- [X] T045 Check `/transactions` (`app/(app)/transactions/page.tsx`) with the estimate, too-old, and unavailable lines, and `/settings` (`app/(app)/settings/PreferencesForm.tsx`) with and without "Combined figures in", at 360 × 640 px: no horizontal scrolling, nothing cut off, the estimate in secondary text under the summary, contrast 4.5:1 (class diagram 2b rules 7 and 8); fix what fails in the page's own files
- [ ] T045a Time SC-006 as quickstart.md §4 step 6a says (5,000 purchases in one month across both currencies with `api/scripts/generate-budget-load.ts --month`, the rate already held, the Transactions page in Chrome's "Mid-tier mobile" profile) and record the time in `specs/005-multi-currency-and-fx/demo.md`; if it is over 1 second, record it and revise research R5 in a `revise(implement)` commit before changing the code
- [ ] T046 Read the BCCR's "Términos de Uso" page and record what it permits in `specs/005-multi-currency-and-fx/research.md` R10 (quickstart.md §4 step 7; a person does it if the agent cannot read the page)
- [X] T047 Run every scenario of `specs/005-multi-currency-and-fx/quickstart.md` on the deployed app and record the results in `specs/005-multi-currency-and-fx/demo.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: Depends on features 001 to 004's diagram updates. T001–T006 come
  before any code, so the code never goes beyond the design (`process.md` §7)
- **Foundational (Phase 2)**: Depends on Setup and on feature 004 being done; blocks every
  story
- **User stories (Phases 3–5)**: In priority order; each depends on the phases noted below
- **Polish (Phase 6)**: Depends on every story

### User Story Dependencies

- **US1 (05-S01)**: After Foundational. No story dependencies; mostly tests
- **US2 (05-S02)**: After Foundational. Uses US1's summary tests as its starting point but
  none of its code; can run beside US1
- **US3 (05-S06)**: After Foundational. Independent of US1 and US2; mostly tests

### Within Each User Story

- Tests first, each seen to fail (in US1 and US3, against a scratch break of the code it guards where the behavior already exists)
- Shared types and arithmetic, then repositories and the planner, then the provider,
  services, and routes, then infrastructure, then the app's pure functions and pages
- The phase's last task deploys and records the demo

### Parallel Opportunities

- T002–T005 touch different diagrams
- Within US1, T008–T011; within US3, T039–T041
- Within US2, every test task (T014–T024), then T025, T026, and T035 together

---

## Parallel Example: User Story 2

```bash
# All US2 tests together:
Task: "shared/fx.test.ts"                         Task: "fx/bccr-rate-provider.test.ts"
Task: "fx-service.test.ts"                        Task: "fx-router.test.ts"
Task: "rollups/rollup-planner.currency.test.ts"   Task: "transaction-service and process-csv-rollups extensions"
Task: "settings-service, settings-router, settings schema"   Task: "backfill-currency-counts.test.ts"
Task: "app/lib/combined-estimate.test.ts"         Task: "app/lib/fx-loader.test.ts"
Task: "infra/test/synth.test.ts extension"

# Then the independent building blocks:
Task: "shared/types.ts and schemas/settings.ts"   Task: "shared/fx.ts"
Task: "app/lib/combined-estimate.ts and fx-loader.ts"
```

---

## Implementation Strategy

### MVP First

1. Setup (diagrams first) and the Foundational check
2. US1: the tests that prove every amount keeps its currency. **Stop and validate**: no page
   and no write converts anything
3. US2: the rate and the combined estimate, which is this feature's new behavior

### Incremental Delivery

1. US1 → deploy and demo (the invariant, proven)
2. US2 → deploy, backfill, and demo (the estimate and the setting)
3. US3 → deploy and demo (imports keep their currency)
4. Polish

### Two-Person Strategy

- Person A: US2's back end (fx arithmetic, provider, service, route, planner, settings,
  infrastructure, backfill) and US3
- Person B: Setup's diagram updates, US1, and US2's front end (estimate, loader, pages)
- Both meet at each phase's demo task

---

## Notes

- [P] tasks touch different files and do not depend on incomplete tasks
- Every story phase leaves the app building, every test passing, and the demo recorded
- If a task shows that spec.md, plan.md, or this file is wrong, fix the artifact in a
  `revise(implement)` commit before the code goes beyond it (`process.md` §7)
- Commit after each task or logical group; the raw output of `/speckit-implement` is
  committed per phase as `speckit(implement): …` (`process.md` §3)
- The BCCR token is never read, printed, or logged by a person or an agent (constitution VII)

## Phase 7: Convergence

- [X] T048 HIGH: Resolve SC-006 for the 5,000-transaction month. Either cut the month read behind `GET /api/transactions` (`api/src/services/transaction-query-service.ts`, `api/src/repositories/transaction-repository.ts:35`, for example by projecting only the attributes the list shows) until the page, with the estimate's two reads, is under 1 s. Or amend `spec.md` SC-006 and `research.md` R5 in a `revise(implement)` commit to the measured bound (the list read was 1.7 to 1.9 s in `demo.md` T045a). Add a unit test on the changed query shape or the amended criterion, then re-time per quickstart.md §4 step 6a and record it in `demo.md`. per SC-006 (partial)
- [X] T049 MEDIUM: Bound the whole rate check, not only the BCCR request. In `api/src/fx/bccr-rate-provider.ts`, make one deadline of about 1.5 s cover the Parameter Store read and the fetch. In `api/src/services/fx-service.ts`, on expiry return the stored rate and set `failedAt`. Add tests in `api/test/unit/fx/bccr-rate-provider.test.ts` and `api/test/unit/fx-service.test.ts` with fake timers. A Parameter Store read that never resolves must give `200 {rate: <stored>}` from `fx-router` within 1.6 s, and the rate must be `null` when nothing is stored. per FR-012 (partial)
- [ ] T050 LOW: Remove the unused `TransactionService.save` in `api/src/services/transaction-service.ts:501-526`, which writes a transaction without the `CURRENCY` delta or any rollup. Alternatively route it through `write`. Add a case to `api/test/unit/transaction-service.no-conversion.test.ts` using `currencyInvariant` that every remaining write path keeps the `CURRENCY#` counts equal to the transaction counts. per R7 (unrequested)
- [ ] T051 LOW: Make US3/AC3's "the import result's totals are given in that currency" true or amend it. Either show `ChecksumResult` totals with the statement's currency in `app/(app)/import/ResultView.tsx` and `ImportWizard.tsx` through a pure formatter in `app/lib/` with a test (a colones and a dollar total). Or record in a `revise(implement)` commit that the result shows no amounts and amend S3.3 and `research.md` R8 to say so, with a render test that no converted amount appears. per US3/AC3 (partial)
