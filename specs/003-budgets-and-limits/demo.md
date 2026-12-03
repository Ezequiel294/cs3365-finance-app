# Demo: Budgets and Limits

Demo steps and measurements recorded at the end of each phase of [tasks.md](tasks.md).
Commands that talk to AWS use the variables of `docs/aws-environment.md`, written here as
`<aws-env>`. Signed-in flows were checked by invoking `ApiFn` directly with synthetic user
ids (`synthetic-p3-003…`), because the agent's role cannot create Cognito users (as in
[001's](../001-accounts-and-transaction-ingestion/demo.md) and
[002's](../002-categorization-and-rules/demo.md) demos). No real user existed in the
deployed user pool (0 users when 003 was deployed); no other data was read or changed.

## Phase 1: Setup

What it shows: the design documents match the plan before any code (T001–T006). The 03
sequence diagrams read spending from `SLICE#` items, the 01 and 02 diagrams add the slice to
every transaction write, the README, class diagram, and context model follow research
R1–R10, and a new 03-S15 diagram covers the delete. All 61 Mermaid blocks of
`docs/diagrams/` parse (`mermaid@11` with `jsdom`, `mermaid.parse` per block, a scratch
script outside the repository).

## Phase 2: Foundational

What it shows: feature 002 is done, so 003 starts from a working app (T007).

- **Baseline commit**: `6ddbfb9` (branch `feature/003-budgets-and-limits`, the merge of the
  finished `feature/002-categorization-and-rules`, which includes 001).
- `specs/002-categorization-and-rules/tasks.md`: every task is checked (its seven LOW
  convergence tasks moved to `docs/backlog.md` as TECH-09 in `842bc54`).
- `specs/001-accounts-and-transaction-ingestion/tasks.md`: every task is checked except
  **T171** (phone timings of 001's quick-add), which needs a person with a phone. It is the
  accepted exception already recorded in 001's and 002's demos; nothing in 003 depends on it.
- `npx vitest run`: 70 files, 439 tests, all pass. `npm run typecheck`: clean (app, `api`,
  `infra`).
- The stacks are deployed in `us-east-2`: `FinanceAppP3Data`, `FinanceAppP3Api`, and
  `FinanceAppP3Web` are `UPDATE_COMPLETE` (last updated 2026-12-02 by 002's polish phase).

## Phase 3: US1 (03-S02) Set a separate limit for each spending area

What it shows: monthly budgets in one currency over categories and/or tags, counted from the
spending slices that every transaction write now keeps, all on one Budgets page.

Tests (written first and confirmed failing: 16 files failed, every new module was missing and
5 extended transaction-service tests found no slice in the write): `budget.test.ts` (name,
limit, currency, `MONTHLY`, repeated ids, `BudgetChanges` refusing `currency` with its own
message), `periods.test.ts` (months of 28 to 31 days, leap February),
`rollup-planner.slices.test.ts`, the five `transaction-service.*` extensions (the slice in the
same write, no budget read, the worst-case merge within 68 items, `fileWaiting` chunks within
100 items), `budget-matcher.test.ts`, `budget-service.test.ts`,
`budget-analytics-service.test.ts` (with the SC-002 invariant after create, `saveParsed`,
category, tag and kind edits, merge, delete, `fileWaiting`, and a budget edit),
`budgets-router.test.ts`, `analytics-router.test.ts`, `backfill-slices.test.ts`,
`budget-labels.test.ts`, and `budget-form.test.ts`. Four 002 tests that counted the items of
one write now count the slice too (`RollupPlanner.plan` returns it, T021), and
`process-csv-rollups.test.ts`'s fake store keys slices by their own SK.
`npx vitest run`: 81 files, 516 tests, all pass. `npm run typecheck` clean (after
`npx next typegen` for the new route).

Deploy: `~/tmp/p003/deploy.sh us1` (`cdk synth --quiet`, a check that no template contains
`AWS::SSM::Parameter`, then `cdk deploy --all --require-approval never`). Data unchanged,
`FinanceAppP3Api` and `FinanceAppP3Web` `UPDATE_COMPLETE` (114 s).

Backfill (quickstart.md §2, revised): run with `--user` for the synthetic user only, because
real users' data must not be read here:
`<aws-env> npx tsx api/scripts/backfill-slices.ts --transactions-table FinanceAppP3Data-Transactions098C5767-6IMDLX8AVSI5 --aggregates-table FinanceAppP3Data-AggregatesDCEBC1D6-1CP28VEMO6UMP --user synthetic-p3-003a`
→ "read 6 items, 5 spending transactions, put 5 slices"; every budget's spent was the same
before and after (the slices were already written by the deployed code). The full backfill (without
`--user`) is not needed: the user pool had 0 users when 003 was deployed, so no real
transaction predates the slices. Run it only if real transactions are ever recorded by code
older than 003.

Verified on the deployed API (`~/tmp/p003/verify-us1.mjs`, `ApiFn` invoked with
`synthetic-p3-003a` and `synthetic-p3-003b`), 17 of 17 checks pass:

| Scenario | Request | Result |
|---|---|---|
| S1.11 | `GET /api/analytics/budgets`, new user | `200 {budgets: [], onTrack: 0, over: 0}` ✅ |
| S1.12 | `POST /api/transactions` ₡14,000 tagged University | `201`, the same fields as before 003, no budget field ✅ |
| S1.4, SC-004 | `POST /api/budgets` "University" ₡30,000 monthly on University, then `GET` | `201`; the card already shows ₡14,000 spent. `ApiFn` time 29 ms + 18 ms (2.0 s end to end through the AWS CLI's `lambda invoke`, which adds about 1 s per call) ✅ |
| S1.1 | Budget "Hobby" on Hobby, then a ₡8,000 purchase tagged Hobby | Hobby ₡8,000, University still ₡14,000 ✅ |
| S1.6 | Budget "Everything", no category and no tag, after a ₡5,000 uncategorized purchase | ₡27,000 (all CRC spending, uncategorized included) ✅ |
| S1.15 | `POST` name `" university "` | `409`, `fields.name` "You already have a budget called University." ✅ |
| S1.9 | Name `"  "`, limit 0 | `400`, `fields.name` and `fields.limitMinor` ✅ |
| S1.10 | `PATCH` name "Uni", limit ₡25,000, version 1 | `200`, version 2, spent unchanged ₡14,000 ✅ |
| FR-006 | `PATCH {currency: "USD"}` | `400`, `fields.currency` "A budget's currency can't be changed." ✅ |
| S1.10 | `PATCH` with version 1 again | `409` "This budget changed since you opened it. Reload and try again." ✅ |
| S1.13 | A $40 purchase and ₡9,000 income, both tagged University | Uni still ₡14,000 ✅ |
| S1.8 | ₡1,000 money in tagged University, type changed to refund | Uni ₡13,000 ✅ |
| S1.3 | Hobby's limit lowered to ₡5,000 | Hobby first with ₡3,000 over; header `onTrack` 2, `over` 1 ✅ |
| SC-006 | A second user with one USD account and nothing configured: one $25 purchase, then an all-spending budget | `201`; it shows $25 spent; that user sees only their own budget (FR-027) ✅ |

`https://d1e1bv50ijakn8.cloudfront.net/budgets` without a session answers `307` to
`/sign-in`, as every signed-in page.

Needs a person (Cognito sign-in): the Budgets page in a browser (cards, the "New budget"
dialog with the currency preselected, the empty state, the Budgets link after Review), and
SC-005, the time from opening the form to seeing the card (under 1 minute).

## Phase 4: US2 (03-S11) See what proportion of each budget I have used

What it shows: every budget states its percentage, past 100% when over, with the amount left
or over, the days left, an even-pace tick and sentence, and a day-by-day details chart.

Tests (written first and confirmed failing: 20 tests in 5 files, `daysLeft`, `elapsedDays`,
`burndown`, the burn-down route, and the new labels did not exist): `periods.test.ts`
(`daysLeft` and `elapsedDays` on the first, a middle, and the last day),
`budget-analytics-service.test.ts` (151% and ₡23,000 over; half away from zero both ways;
below zero; 0% and 100%; `expectedMinor`; US2 scenario 4's $300 budget on day 15 reading on
pace at $160 and $165 and $20 ahead at $170; order by percent; a new limit at the next read),
`budget-analytics-service.burndown.test.ts`, `analytics-router.test.ts` (burn-down 200, 404,
400 without `view=burndown`), and `budget-labels.test.ts` (figures with the percentage, pace
sentences, "Monthly · {n} days left", the chart title). `npx vitest run`: 82 files, 533 tests,
all pass. `npm run typecheck` clean.

Deploy: `~/tmp/p003/deploy.sh us2`; `FinanceAppP3Api` and `FinanceAppP3Web`
`UPDATE_COMPLETE`, Data unchanged.

Verified on the deployed API (`~/tmp/p003/verify-us2.mjs`, user `synthetic-p3-003c`), 7 of 7:

| Scenario | Request | Result |
|---|---|---|
| S2.2 | ₡68,000 of eating out, budget "Eating out" ₡45,000 monthly | `percent` 151, `overByMinor` ₡23,000, listed first ✅ |
| S2.6 | A budget with nothing spent | 0%, ₡45,000 left ✅ |
| S2.3 | Period of the card on 2 December | 1 to 31 December, 29 days left, `expectedMinor` ₡2,903 ✅ |
| S2.4 | Pace of "Eating out" | `ahead` by `spent − expected` ✅ |
| S2.5 | `GET /api/analytics/budgets/{id}?view=burndown` | 31 dates, 2 cumulative values (1 and 2 December), the last equal to the card's ₡68,000; pace ends at the limit; `ApiFn` 19 ms ✅ |
| — | Burn-down of a missing budget | `404` ✅ |
| Edge case | Limit raised to ₡100,000 | 68%, ₡32,000 left, not over ✅ |

Needs a person (Cognito sign-in): the card's `Meter` (fill, critical fill and ▲ over the
limit, the even-pace tick), the pace sentence, and "Details" opening the chart with its
three labelled lines and "Show as table".

## Phase 5: US3 (03-S10) Set a budget over a week, a month, or a year

What it shows: weekly, monthly, quarterly, yearly, and custom-range budgets running side by
side over the same slices; weeks that start on the user's "Week starts on" day; ended ranges
listed last with their final figures.

Tests (written first and confirmed failing: 16 tests in 6 files; the other periods, the custom
dates, `state`, and the settings service and router did not exist): `periods.test.ts`
(Monday 30 November and Wednesday 2 December 2026 in one Monday week; a Sunday start gives 29
November to 5 December; a week across the year end; quarters and years; a custom range
upcoming, running, and ended with its elapsed days), `budget.test.ts` (every period; dates
exactly for `CUSTOM`; end before start), `budget-analytics-service.test.ts` (five periods
together; monthly to weekly at the next read; a new week start moves only weekly budgets; an
ended range over its limit last and out of the header; an upcoming range on track),
`settings-service.test.ts`, `settings-router.test.ts`, and `budget-labels.test.ts` (every
period line). `npx vitest run`: 84 files, 556 tests, all pass. `npm run typecheck` clean.

Deploy: `~/tmp/p003/deploy.sh us3`; `FinanceAppP3Api` and `FinanceAppP3Web`
`UPDATE_COMPLETE`. (A lint-only rewrite of the `BudgetChanges` transform, with the same
behaviour, was made after this deploy and ships with Phase 6.)

Verified on the deployed API (`~/tmp/p003/verify-us3.mjs`, user `synthetic-p3-003e`; a first
run as `synthetic-p3-003d` had one wrong expectation in the script, a monthly budget counting
November's purchases, and the app's answer was right), 9 of 9:

| Scenario | Request | Result |
|---|---|---|
| S3.5 | `GET /api/settings`, never saved | `{weekStart: "MONDAY"}` ✅ |
| S3.7 | Custom range ending before it starts | `400`, `fields.endDate` "The end date must be on or after the start date." ✅ |
| S3.3 | Monthly "Groceries", monthly "Rent", yearly "Clothing", quarterly "Quarter" | ₡4,000 (December only), ₡0, ₡15,000, ₡22,000, each over its own period ✅ |
| S3.8 | Custom "Summer trip" 1–15 November, over its limit | `state` `ended`, listed last, in neither header count ✅ |
| S3.2 | "Groceries" monthly → weekly | Recounted for Monday 30 November to Sunday 6 December: ₡6,000 ✅ |
| S3.5 | `PUT /api/settings {weekStart: "SUNDAY"}`; a `timeZone` key | `200`; `400` ✅ |
| S3.5 | Budgets after the change | "Groceries" runs 29 November to 5 December, ₡7,000; "Clothing" unchanged ✅ |
| S3.8 | "Rent" changed to 1 January to 31 March 2027 | `upcoming`, expected ₡0, counted on track ✅ |
| — | "Rent" back to monthly | The dates are dropped ✅ |

Needs a person (Cognito sign-in): the period choices and the two date fields in the dialog,
the period lines on the cards, and Settings → Preferences → "Week starts on" → Save with the
toast "Settings saved".

## Phase 6: US4 (03-S15) Delete a budget

What it shows: a budget can be deleted after a confirmation, and nothing else changes.

Tests (written first and confirmed failing: 4 tests in 2 files, `BudgetService.delete` and the
route did not exist): `budget-service.test.ts` (only the `BUDGET#` item is deleted, with the
version condition; tags, categories, and the other budget unchanged; a stale version is
`ConflictError`; a missing or another user's budget is `NotFoundError`) and
`budgets-router.test.ts` (`DELETE /api/budgets/{id}?version=n`: 409, 400 without a version,
204, then 404). `npx vitest run`: 84 files, 560 tests, all pass. `npm run typecheck` clean.

Deploy: `~/tmp/p003/deploy.sh us4`; `FinanceAppP3Api` and `FinanceAppP3Web`
`UPDATE_COMPLETE`.

Verified on the deployed API (`~/tmp/p003/verify-us4.mjs`, user `synthetic-p3-003f`), 5 of 5:

| Scenario | Request | Result |
|---|---|---|
| S4.3 | "Hobby" edited (version 2), then `DELETE …?version=1` | `409` "This budget changed since you opened it. Reload and try again."; the budget stays ✅ |
| S4.1 | `DELETE …?version=2` | `204`; the next `GET /api/analytics/budgets` lists only "Everything" ✅ |
| S4.2, SC-007 | The month's transactions, `GET /api/catalog`, and "Everything"'s progress before and after | Identical ✅ |
| — | The same delete again | `404` ✅ |

Needs a person (Cognito sign-in): Edit → Delete → "Delete Hobby?" with "Delete budget" and
"Cancel", the card disappearing without a reload, and the toast "Budget deleted".

## Phase 7: Polish

### T067: logs

`logging.test.ts` gains a 003 case: a budget create, edit, and delete, a progress and a
burn-down read, a settings save, and a transaction write with its slice, each run once saved
and once failing with an error whose message holds the budget name, the limit, the amount,
and the merchant. No log line holds any of them (the central handler logs the error's name
and the route only). Passed at once: 003 adds no log call.

### T068: SC-001 with 5,000 transactions and 20 budgets

`api/scripts/generate-budget-load.ts` (tested by `generate-budget-load.test.ts`) recorded the
data set for the test user `synthetic-p3-003load` through `TransactionService` and
`BudgetService`, on 8 workers with their own accounts and categories:
"created 20 budgets and 5000 purchases in 561 s" (quickstart.md §3; every purchase dated in
December 2026, the budgets weekly, monthly, quarterly, yearly, and custom).

Measured on the deployed `ApiFn` (`~/tmp/p003/sc001.mjs`): a ₡1,234 Groceries purchase, then
`GET /api/analytics/budgets` for the 20 budgets.

| Run | Save (`POST /api/transactions`) | Progress read | Total |
|---|---|---|---|
| 1 (cold read) | 437 ms | 161 ms | 598 ms |
| 2 | 257 ms | 38 ms | 294 ms |
| 3 | 274 ms | 53 ms | 327 ms |

SC-001 holds: under 1 second in every run, and the purchase moved exactly the six budgets
that match Groceries (the five with no category and "Load 16"), no other. The times are the
Lambda durations from the invoke log; each call through `aws lambda invoke` took about 1 s
more end to end, which is the CLI, not the app. The Budgets page in a browser adds the
Next.js render, which needs a person to time.

### T069: 360 px, states, and accessibility (static check)

Checked in the code: `/budgets` lays the cards out in one column below 768 px and two above;
the dialog is full screen below 640 px with every field `w-full` and the two custom dates
stacked; the details chart is an SVG that scales to its width, and "Show as table" uses
`DataTable`, whose rows stack below 640 px; no fixed width wider than 360 px. `loading.tsx`,
`error.tsx`, and the empty state exist for `/budgets`; `/settings` keeps 002's. Class diagram
2b rule 8: every field has a visible label (the filters a `fieldset` with a `legend` and the
hint linked by `aria-describedby`), errors are linked with `aria-describedby` and
`role="alert"`, the `Meter` is `role="meter"` with `aria-valuetext` set to the printed
figures, over the limit is told by the ▲, the word "over", and the amount, never by colour
alone, and the chart's lines are labelled in text. Every action is a link or a button, so
the keyboard reaches it. Nothing needed fixing. **Still needs a person**: the two screens at
360 px in a signed-in browser.

### T070: quickstart scenarios

Every 03-S02, 03-S11, 03-S10, and 03-S15 row of quickstart.md §4 and SC-001 was run against
the deployed API in Phases 3 to 7 (verify scripts `verify-us1.mjs` to `verify-us4.mjs` and
`sc001.mjs`, 40 of 40 checks after the one script fix in Phase 5). Quickstart §1: 85 files,
563 tests, all pass, including the synth test (no `AWS::SSM::Parameter`). The steps that need
the browser are listed under each phase.

## Phase 8: Convergence

`speckit.converge` found no CRITICAL or HIGH gap, one MEDIUM, and one LOW, appended as T071 and
T072 (`26f0d27`).

- **T071 (MEDIUM, FR-015)**, done: a weekly card's period line now states its days left,
  "Weekly · ends Sunday · 4 days left" ("… · last day" on its last day). The wording was first
  fixed in class diagram 2d, research R10, and T051 (`revise(implement)`, `69db40a`); the
  `budget-labels.test.ts` expectation was changed first and failed, then `periodLine`.
  `npx vitest run`: 85 files, 563 tests, all pass; `npm run typecheck` clean. Deploy
  `~/tmp/p003/deploy.sh conv`: `FinanceAppP3Web` `UPDATE_COMPLETE`, Data and Api unchanged.
- **T072 (LOW)**, moved to the backlog (folded into `TECH-09`, commit `5485fa9`): the unused
  001 `TransactionService.save` writes no rollup or slice delta; nothing calls it (`saveParsed`
  and `saveBatch` are the live paths).

## Final state

- Stacks in `us-east-2`: `FinanceAppP3Data`, `FinanceAppP3Api`, `FinanceAppP3Web` all
  `UPDATE_COMPLETE`. App `https://d1e1bv50ijakn8.cloudfront.net`, API
  `https://wnco5u1tzf.execute-api.us-east-2.amazonaws.com`.
- **Synthetic data deleted** (`~/tmp/p003/cleanup.mjs`, a query on each exact partition
  `USER#synthetic-p3-003{a,b,c,d,e,f,load}`, no scan; nothing else touched): Reference 56
  items, Transactions 5,020, Aggregates 286, Ingestion 0. A second run found 0 items. This
  run uploaded no statement and sent no email, so the raw-ingest bucket holds no object of
  these users (0 deleted). No table, bucket, `GLOBAL` item, or other user's item was changed.

## Still needs a person

- Sign in to the deployed app and walk the Budgets page: the empty state, "New budget" with
  the currency preselected, the cards with their `Meter`, pace sentence, and period line,
  "Details" with the chart and "Show as table", Edit → Delete with its confirmation and
  toast, and Settings → Preferences → "Week starts on".
- SC-005: time from opening the form to seeing the card (under 1 minute).
- The Budgets page's load time in a browser with the SC-001 data set (the API part is 294 to
  598 ms, Phase 7).
- `/budgets` and `/settings` at 360 px wide, including loading, empty, and error states.
- 001's T171 (phone timings of quick-add), the exception carried from 001.

## Diagram check after the merge of 002

The final analyze noted that no Mermaid parse was recorded after the merge of 002
(`a98ceb5`). On 2026-12-02 every block in `docs/diagrams/` and `docs/diagrams/sequences/` was
parsed with the T006 validator (`mermaid@11` and `jsdom`): **63 blocks, 0 failures**.
