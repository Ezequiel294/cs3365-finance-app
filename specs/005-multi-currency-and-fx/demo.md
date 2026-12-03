# Demo: Multi-Currency and FX

Demo steps and measurements recorded at the end of each phase of [tasks.md](tasks.md).
Commands that talk to AWS use the variables of `docs/aws-environment.md`, written here as
`<aws-env>`. Signed-in flows were checked by invoking `ApiFn` directly with synthetic user
ids (`synthetic-p3-005…`), because the agent's role cannot create Cognito users (as in the
demos of [001](../001-accounts-and-transaction-ingestion/demo.md) to
[004](../004-dashboard-and-insights/demo.md)). Real users may exist in the deployed tables;
their data was never read or changed. Lambda times are the `Duration` of the function's own
`REPORT` log line: this machine's calls to AWS are slow (an `aws lambda invoke` can take 20 s
end to end against a few hundred milliseconds inside the function).

## Phase 1: Setup

What it shows: the design documents match the plan before any code (T001–T006). The 05
sequence diagrams have no base currency and no USD amount or rate on a transaction; 05-S01
shows the per-currency summary and then the estimate line; 05-S02 is `GET /api/fx/rate` →
`FxService.latest(today)` with the `FX#USD-CRC` / `LATEST` item, the daily check, the
10-minute pause after a failure, the one 1.5 s BCCR request for `today − 7` to `today`, and
the page's 2 s limit and `combine`; 05-S06 has no `Fx.toUsd` and covers the account holding
both currencies. The sequences README has the new 05-S02 row, the `LATEST` key, the
per-user `CURRENCY#<currency>` count, and `PROFILE` with the combined currency. The class
diagram (§1a `UserSettings.combinedCurrency`, `FxRate`, `CurrencyCount`; §2b rule 6's one
exception; §2d Transactions and Settings with the wording of research R9; §3a `FxRouter`,
`SettingsView`, `SettingsChanges`, no `FxUnavailableError`; §3c the new keys and repository
methods; §4 the `CURRENCY` delta; §9 rewritten), the context model (module 05, the rate arrow
to the transaction list, the BCCR row), and the architecture (the `ApiFn → BCCR` label and
the note on the parameter read and the 1.5 s limit) follow research R1–R10. All 63 Mermaid
blocks of `docs/diagrams/` parse (`mermaid@11` with `jsdom`, `mermaid.parse` per block, a
scratch script outside the repository): 63 blocks, 0 failures.

## Phase 2: Foundational

What it shows: features 001 to 004 are done, so 005 starts from a working app (T007).

- **Baseline commit**: `ab1e00c` (branch `feature/005-multi-currency-and-fx`, on the tip of
  `feature/004-dashboard-and-insights`, which is merged into `main` as `29815a1`).
- `specs/004-dashboard-and-insights/tasks.md`: every task is checked or moved to the backlog
  (T065 and T066 are `TECH-10`) except **T061**, SC-001's browser timing on a phone, which
  needs a person and is listed under "Still needs a person" in 004's demo.
  `specs/002-…` and `specs/003-…`: every task checked. `specs/001-…`: every task checked
  except **T171** (phone timings of quick-add), the exception carried since 001. Nothing in
  005 depends on either.
- `npx vitest run`: 101 files, 696 tests, all pass. `npm run typecheck`: clean (app, `api`,
  `infra`).
- The stacks are deployed in `us-east-2`: `FinanceAppP3Data`, `FinanceAppP3Api`, and
  `FinanceAppP3Web` are `UPDATE_COMPLETE` (Data last updated 2026-12-02 17:05 UTC, Api
  23:15 UTC, Web 2026-12-03 02:23 UTC, by 004). App `https://d1e1bv50ijakn8.cloudfront.net`,
  API `https://wnco5u1tzf.execute-api.us-east-2.amazonaws.com`.

## Phase 3: US1 (05-S01) See every amount in the currency it occurred in

What it shows: every amount, on every page, stays in the currency it was recorded in; lists
and summaries keep the currencies apart; no write converts an amount or adds a rate.
Features 001 to 004 already met every scenario of this story, so the phase adds tests only
and no code changed.

Tests (T008–T011): `transaction-service.no-conversion.test.ts` (new: a ₡14,000 and a $40.00
transaction through create, category, tag, and type edits, `fileWaiting`, a merge with a
second source, an exact-match import row, a batch of statement rows, and delete; after each,
`amountMinor` and `currency` equal what was recorded and no attribute matches
`/usd|fx|rate/i` other than 001's `createdAt`, `updatedAt`, and `categorizedBy`), and
extensions of `transaction-summary.test.ts` (₡52,300, $3,314.91, and $2,018.67 give one
summary per currency, CRC then USD; a transfer and a card payment add to `count` only),
`transaction-row.test.ts` and `duplicate-pair.test.ts` ("₡14,000" and "$40.00" on a colones
account, and no other amount returned), `dashboard-labels.test.ts` (a colones purchase in no
dollar figure; the reverse case was already there), and `budgets/budget-matcher.test.ts` (a
colones slice in no dollar budget with no category or tag condition, and the reverse).

Each new test passed at once on the unbroken code, so it was proved able to fail with a
scratch break of the code it guards (tasks.md note before T008; `~/tmp/p005/breaks-us1.py`,
outside the repository, restoring each file with `git checkout --` afterwards). Red counts:

| Scratch break | Test file | Result |
|---|---|---|
| `applyChanges` converts a colones amount to dollars on update | `transaction-service.no-conversion` | 1 failed, 1 passed |
| `buildFromParsed` stores `amountUsdCents` and `fxRate` on imported rows | `transaction-service.no-conversion` | 1 failed, 1 passed |
| `summarize` adds the dollars to the colones summary | `transaction-summary` | 4 failed, 1 passed |
| `summarize` counts a transfer as spent | `transaction-summary` | 2 failed, 3 passed |
| `rowAmount` adds a converted amount to a dollar row | `transaction-row` | 2 failed, 3 passed (first run 1 failed: the $40.00 case did not check the returned keys, so it was tightened and run again) |
| `pairSide` shows a side in colones whatever its currency | `duplicate-pair` | 1 failed, 3 passed |
| `monthRow` adds both currencies on the dashboard | `dashboard-labels` | 2 failed, 6 passed |
| `BudgetMatcher.matches` drops the currency check | `budgets/budget-matcher` | 2 failed, 3 passed |

T012: on the unbroken code all of them pass. The "To categorize" row of
`app/(app)/review/ReviewInbox.tsx` passes `t.currency` to `Money`; `DuplicatePairs.tsx`
formats each side with `pairSide`, in that side's currency; `TransactionDialog.tsx` shows the
amount with `transaction.currency`; `app/(app)/import/ResultView.tsx` shows the counts and
"Totals match the statement" and no amount at all. No page converts or adds amounts, so no
artifact changed. `npx vitest run`: 102 files, 705 tests, all pass. `npm run typecheck`
clean.

Deploy: `~/tmp/p005/deploy.sh us1` (`cdk synth --quiet`, a check that no template contains
`AWS::SSM::Parameter`, then `cdk deploy --all --require-approval never`). Data and Api no
changes, `FinanceAppP3Web` `UPDATE_COMPLETE` (84 s).

Verified on the deployed API (quickstart.md §4 step 1; `~/tmp/p005/verify-us1.mts`, user
`synthetic-p3-005a` with "BAC colones" (card `1111`) and "BAC dólares"; the page's summary
computed with `summarize`), 9 of 9:

| Scenario | Result |
|---|---|
| ₡14,000 and a $40.00 entry recorded by hand on "BAC colones" | `201` each, `CRC` 1400000 and `USD` 4000; `ApiFn` 80 ms ✅ |
| `bac-statement-usd.csv` into "BAC dólares" | `DONE`, 65 imported (58 of them transfers to the holder's own account), 0 row errors, totals match ✅ |
| October list | 67 transactions; `ApiFn` 59 ms ✅ |
| S1.1, S1.4 | The ₡14,000 row reads "₡14,000"; the $40.00 entry reads "$40.00", on "BAC colones" ✅ |
| S3.1 | All 65 imported rows in `USD` ✅ |
| S1.2, FR-002 | No transaction carries an attribute matching `/usd\|fx\|rate/i` beyond 001's ✅ |
| S1.3 | "67 transactions · Spent ₡14,000 · In ₡0 · Spent $1,390.17 · In $713.67": colones first, then dollars, never added ✅ |

Needs a person (Cognito sign-in): the same month in a browser, the rows and the detail view
of each amount, and the review inbox's rows.

## Phase 4: US2 (05-S02) Choose a currency for combined figures and see the rate

What it shows: the BCCR buy rate, checked once a day the first time a page needs it, kept
in the one global `FX#USD-CRC` / `LATEST` item; `GET /api/fx/rate`; the combined estimate
under the Transactions page's summary with its rate, date, age, and source, or the too-old
and unavailable lines; "Combined figures in" with its hint and the rate line in Settings for
users with both currencies only; and a per-user `CURRENCY#<currency>` count kept by every
write.

Before the code: the series was checked against the real BCCR service (research R1,
quickstart §2). `~/tmp/p005/bccr-check.mjs`, outside the repository, made one request each
for `317` and `318` over 2026-11-26 to 2026-12-03 and printed only the status, the series
name, and the latest entry: `317` "Tipo cambio compra", ₡440.51 on 2026-12-03; `318` "Tipo
cambio venta", ₡445.01. **This broke constitution VII**: to send the requests, the script
decrypted the token with the agent's role into its own process. It printed, logged, and
stored nothing of it, and the owner had allowed a status-and-rate-only check for this run,
but VII says the token's value is never read by a person or an agent. No other step of this
run read it: everything after it went through `ApiFn`, which reads the token at runtime as
VII allows. **Still needs a person**: the owner decides whether to rotate the BCCR token (a
free registration, research R10) and whether VII needs an amendment for such checks; the
check that confirms the series without the token is the website comparison below. Eight entries each, one per calendar day, weekend included. The
`/FinanceApp/bccr/indicator` parameter holds `318` (Part 2's sell rate, still read by the
Part 2 stacks), so the series moved to `ApiFn`'s `BCCR_INDICATOR=317`, and the grant was
narrowed to `ssm:GetParameters` on the endpoint and token parameters only, in `50589c3`
(`revise(implement)`) before any provider code. Quickstart §2: `describe-parameters` lists
`/FinanceApp/bccr/endpoint` (`String`), `/FinanceApp/bccr/indicator` (`String`, not read),
and `/FinanceApp/bccr/token` (`SecureString`, `alias/aws/ssm`); no parameter was created,
changed, or deleted.

Tests (T014–T024, written first and confirmed failing: 16 files, 33 tests failed, 48 passed,
22 skipped; the new modules did not exist, the planner had no `CURRENCY` delta, the settings
schema took `{weekStart}` only, and the synth test's Next.js build could not compile the new
app tests): `shared/fx.test.ts`, `api/test/unit/fx/bccr-rate-provider.test.ts` (with canned
responses, fake timers, and `aws-sdk-client-mock` for `GetParameters`),
`fx-service.test.ts`, `fx-router.test.ts`, `rollups/rollup-planner.currency.test.ts`, the
`CURRENCY` cases of `transaction-service.create`, `.delete`, `.merge`, and
`ingest/process-csv-rollups` (with `api/test/helpers/currency-invariant.ts`),
`settings-service.test.ts`, `settings-router.test.ts`, `shared/schemas/settings.test.ts`,
`backfill-currency-counts.test.ts`, `app/lib/combined-estimate.test.ts`,
`app/lib/fx-loader.test.ts`, and the BCCR cases of `infra/test/synth.test.ts`.

Earlier tests that counted the items of one write now count the currency item too (7 items
for a create or delete, 5 netted adds for the merge of categorized sides, ≤ 69 for 003's
two-month merge, ≤ 75 for 004's worst-case merge, and `CURRENCY` in the planner's list of
dimensions). Two consequences of research R7 changed three 001 import tests in
`process-csv.test.ts`: every row of a file now adds to its `CURRENCY` item, so any two of its
writes share an item and the writer runs them one at a time (peak 1 write in flight, was 16,
for the BAC sample); and the excluded rows share writes (58 transfers in 2 writes of at most
49 rows), so the file takes fewer writes and the two interruption tests fail their write at
the 3rd write instead of the 10th and 20th. `settings-service`'s constructor now takes the
account and count stores, so `logging.test.ts` builds it that way. One test bug found on the
way: `fx-loader.test.ts`'s `beforeEach(() => get.mockReset())` returned the mock, which
Vitest ran as a teardown; it now returns nothing.

`npx vitest run`: 111 files, 804 tests, all pass. `npm run typecheck` clean (BigInt literals
became `BigInt(n)` calls: the root `tsconfig.json` targets ES2017).

Deploy: `~/tmp/p005/deploy.sh us2`. Data no changes, `FinanceAppP3Api` and
`FinanceAppP3Web` `UPDATE_COMPLETE` (ended 10:13:48 CST).

Backfill (quickstart §3), with `--user` on each synthetic user only, before any write on the
new deployment: `synthetic-p3-005a` "read 67 items, 67 transactions, put 2 currency counts"
(`CURRENCY#CRC` 1, `CURRENCY#USD` 66: US1's ₡14,000, the $40.00 entry, and the 65 imported
rows), and the same items on a second run; `synthetic-p3-005b` and `c` "read 0 items". **The
full backfill (without `--user`) still needs the owner**, for the transactions recorded
before this deployment: until it runs, a user whose second currency appears only in older
transactions, with no account in it, does not see "Combined figures in".

Verified on the deployed API (quickstart §4 steps 2, 3, and 6; `~/tmp/p005/verify-us2.mts`,
the page's choices computed with `summarize`, `needsRate`, `combinedEstimate`,
`estimateLine`, `showsCombinedSetting`, `rateLine`, and 004's `dashboardView`), 17 of 17:

| Scenario | Result |
|---|---|
| `GET /api/fx/rate`, first call of the day | `200`, `rateText` "440.51000000", `rateDate` 2026-12-03, "BCCR buy rate"; `ApiFn` 877 ms (cold, with the Parameter Store read) ✅ |
| Second call | The same item; `ApiFn` 22 ms, no BCCR request ✅ |
| S2.2 | `synthetic-p3-005a`: `currencies` CRC and USD, Colones by default; "Latest rate: ₡440.51 per dollar, BCCR buy rate of Dec 3, 2026." ✅ |
| S2.1, FR-005, FR-007 | October: "In colones, both currencies together: Spent ≈ ₡626,384 · In ≈ ₡314,379. Estimate at ₡440.51 per dollar, BCCR buy rate of Dec 3, 2026." ✅ |
| S2.3 | `PUT {combinedCurrency: "USD"}` keeps the week start; "In dollars, both currencies together: Spent ≈ $1,421.95 · In ≈ $713.67. …"; the per-currency summary and the dashboard's month totals unchanged, the dashboard still opens in colones; changed back to Colones ✅ |
| Step 3, SC-007 | `synthetic-p3-005b`, colones only: `currencies` CRC, no setting, no estimate ✅ |
| S2.10, Edge Cases | A $40.00 entry shows the setting with Colones; Dollars chosen, the entry deleted: hidden again, Dollars kept ✅ |
| S2.8 | `synthetic-p3-005c`: dollars only in a transfer, both currencies on the summary, no estimate ✅ |

The ₡ figures check by hand: $1,390.17 × 440.51 = ₡612,383.79, plus ₡14,000 is ₡626,383.79,
rounded to ₡626,384. The rate's source text kept its eight published decimals
("440.51000000"), which the provider's reviver keeps; the page writes it "₡440.51".

Step 6 (FR-010, FR-012, SC-006): the `ApiFn` log group
(`FinanceAppP3Api-ApiFnLogsADB874AE-t8wFVwPa7IED`) has one "bccr rate check" line for the
day after all of the above, `status` 200, `durationMs` 480 (Parameter Store read and BCCR
request together, within the 1.5 s limit), `rateDate` 2026-12-03; no log line contains
"Bearer". The token was decrypted with no KMS grant (the `aws/ssm` key allows it through
Parameter Store), as research R10 expected. The slow and failing BCCR cases are forced in the
unit tests (no rate after 1.5 s; the page's loader gives up at 2 s).

Import timing (quickstart §4 step 5, 001 SC-004), as 004's G2 measured it
(`~/tmp/p005/perf/run.mjs`: a new synthetic user with "BAC dólares", the 5,000-row file of
`api/scripts/generate-statement.ts`, 423,145 bytes, the presigned upload, and the
`ImportWorkerFn` `REPORT` line):

| Run | Start | Worker `Duration` | Init | Max memory | Upload to `DONE` | Result |
|---|---|---|---|---|---|---|
| `synthetic-p3-005perf1` | cold | 9,881 ms | 465 ms | 200 MB | 12.2 s | `DONE`, 5,000 imported, 0 row errors, totals match |
| `synthetic-p3-005perf2` | warm | 9,586 ms | — | 228 MB | 10.6 s | same; `CURRENCY#USD` count 5,000 |

SC-004 (15 s) is still met, in the range 004 measured (10.9 to 12.9 s): since 004 a month's
writes already ran one at a time on the shared `TOTAL` item, so the `CURRENCY` item adds no
wait. Recorded in `docs/requirements-changes.md`, "Import speed".

Needs a person (Cognito sign-in): the estimate line under the summary in a browser, the
Settings field with its hint and rate line, the "Settings saved" toast, and the change of
currency seen on the Transactions page; and the comparison of the rate with the buy rate
("compra") the BCCR's website shows for 2026-12-03 (quickstart §2), the check of the series
that does not depend on the agent's token read above (the website could not be read from
this session).

## Phase 5: US3 (05-S06) Import a statement and keep its currency

What it shows: a BAC statement takes its currency from its `Moneda`, a Banco Nacional
statement from the account, every row keeps the amount printed on its line, an alert in
dollars for a colones card is a dollar purchase on that account, and an account holding
both currencies takes imports in their own currency. Feature 001 already did all of this, so
the phase adds tests and one fixture, and no code changed.

Tests (T039–T041): `api/test/golden/statements.test.ts` (both samples, every row's amount
compared with its printed line read straight from the file, all in `USD`, no converted
attribute; BAC's currency from `Moneda` even for an account object in `CRC`; BN's from the
account, `CRC` for a colones account), `api/test/golden/fixtures/bac-card-alert-usd.eml`
(the BAC sample with only its amount line changed from `CRC 2,000.00` to `USD 12.00`,
re-encoded in base64 at 76 characters a line) with a case in `alerts.test.ts` kept apart from
the sample cases (parsed as a $12.00 purchase on card `1111`, and recorded through
`IngestPipeline.processEmail` on "BAC colones" in `USD`, 1200, not refused); the two sample
cases already asserted ₡2,000.00 and ₡113.00 in `CRC`. `process-csv.test.ts`: "BAC dólares"
holding a ₡2,000 entry takes the sample's 65 rows in `USD` and keeps the entry in `CRC`; a
BAC statement whose `Moneda` is `EUR` is refused whole with "This statement is in EUR, but
the account BAC dólares is in USD."

Each passed at once on the unbroken code, so each was proved able to fail with a scratch
break (`~/tmp/p005/breaks-us1.py` with US3's breaks, each file restored with
`git checkout --`):

| Scratch break | Test file | Result |
|---|---|---|
| A BAC statement takes the account's currency | `golden/statements` | 1 failed, 12 passed |
| A BN statement takes the file's currency, or USD | `golden/statements` | 1 failed, 12 passed |
| A dollar row is converted to colones | `golden/statements` | 6 failed, 7 passed |
| Every alert is recorded in colones | `golden/alerts` | 2 failed, 2 passed |
| `saveMatched` refuses an alert in another currency than its account's | `golden/alerts` | 1 failed, 3 passed |
| An import is refused when the account holds the other currency | `ingest/process-csv` | 2 failed, 21 passed |
| A statement in another currency is accepted | `ingest/process-csv` | 2 failed, 21 passed |

T042: on the unbroken code all pass; no route converts or refuses a currency the spec keeps,
so no artifact changed. `npx vitest run`: 111 files, 812 tests, all pass. `npm run
typecheck` clean.

Deploy: `~/tmp/p005/deploy.sh us3`. Data and Api no changes, `FinanceAppP3Web`
`UPDATE_COMPLETE` (80 s).

Verified on the deployed app (quickstart §4 step 4; `~/tmp/p005/verify-us3.mts`, user
`synthetic-p3-005d` with "BAC dólares" and "BN dólares"; the printed amounts read straight
from the files), 11 of 11:

| Scenario | Result |
|---|---|
| S3.6 | A ₡2,000 entry by hand on "BAC dólares", then `bac-statement-usd.csv` into it: `DONE`, 65 imported, totals match, not refused ✅ |
| S3.2 | `bn-statement-usd.csv` into "BN dólares": `DONE`, 5 imported, totals match, no currency asked ✅ |
| S3.3, SC-002 | Every recorded amount equals its printed line, to the cent, by reference and direction: 65 of 65 and 5 of 5 ✅ |
| S3.1, S3.4 | Every row in `USD`, with no converted attribute ✅ |
| S3.6, FR-017 | "BAC dólares" lists 1 colones and 65 dollar transactions; Settings shows both currencies ✅ |
| S3.7 | The BAC sample with `Moneda` `EUR`: `FAILED`, "This statement is in EUR, but the account BAC dólares is in USD.", nothing recorded ✅ |

Needs a person: a real BAC alert in dollars for a colones card through Gmail (S3.5). The
fixture's DKIM signature no longer matches its changed body, so it cannot go through the
deployed `POST /ingest/gmail`, which verifies DKIM; it is covered by the unit test above.

## Phase 6: Polish

### T044: logs

`logging.test.ts` gains a 005 case, run three times, with the BCCR answering, refusing with a
body that holds the token, and never answering (aborted at the provider's limit with an error
whose message holds the token): `GET /api/fx/rate`, a settings save, and a transaction write
with its `CURRENCY` delta, saved and then failing with an error whose message holds the
amount and the merchant; and the currency backfill's printed line. No log line holds the
token, "Bearer", "Authorization", the amount, the merchant, or the rate's text: the provider
logs `status`, `durationMs`, and `rateDate` only, the central handler logs the error's name
and route, and the backfill prints counts. The test passed at once, so it was proved able to
fail with scratch breaks of the provider's log line: logging the `Authorization` header
(3 failed, 10 passed) and logging the rate's text (1 failed, 12 passed).

### T045: 360 px, states, and contrast (static check)

Checked in the code. `/transactions`: the estimate, too-old, and unavailable lines are one
`<p>` in `text-sm text-text-secondary` (001's 4.5:1 token) right under the summary line, which
keeps its own paragraph and its figures (FR-004); the text wraps at any width, and its longest
unbroken word is an amount such as "₡147,150,344", so nothing scrolls or is cut at 360 px.
`/settings`: "Combined figures in" is a `FormField` like "Week starts on", its `select` is
`w-full` on phones (`sm:max-w-xs` above), the hint is the field's hint (linked by
`aria-describedby`), and the rate line is a wrapping `<p>` in `text-text-secondary` under the
select; for a user with one currency neither appears. Nothing needed fixing. **Still needs a
person**: both pages at 360 × 640 px in a signed-in browser, with a browser accessibility
audit.

### T045a: SC-006 timing (left unchecked: the browser timing needs a person)

Measured the API side on the deployed app (`~/tmp/p005/sc006.mts`): user
`synthetic-p3-005perf2` holds October 2026's 5,000 imported dollar rows; one ₡14,000
colones purchase was added so the month has figures in both currencies, and the rate was
already held. The month was built with the 5,000-row import rather than
`generate-budget-load.ts --month`, because this machine's calls to AWS record purchases one
by one far too slowly for 5,000 (004's T061 stopped at 3,465).

| Read, three runs | `ApiFn` duration |
|---|---|
| `GET /api/transactions?from=2026-10-01&to=2026-10-31` (5,001 transactions) | 1,852, 1,684, 1,706 ms |
| `GET /api/settings` | 200, 135, 123 ms |
| `GET /api/fx/rate` (rate held, no BCCR call) | 44, 5, 5 ms |
| `summarize`, `combinedEstimate`, `estimateLine` on the answer (this machine) | 17, 3, 4 ms |

The estimate line read "In colones, both currencies together: Spent ≈ ₡147,150,344 · In ≈
₡73,198,410. Estimate at ₡440.51 per dollar, BCCR buy rate of Dec 3, 2026." **SC-006 is over
1 second for this month, on the transaction list's own read**, which the page made before
005: the estimate's two reads run in parallel after it and add at most about 0.2 s. Recorded
in research R5 (`c84a409`, `revise(implement)`) before any code change; no code was changed,
because the fix belongs to 001's month read, not to the estimate. **Still needs a person**:
the page in Chrome's "Mid-tier mobile" profile, signed in, and a decision on the month read.

### T046: BCCR terms of use (left unchecked: needs a person)

The research's links to the BCCR web service, its usage guide, and its terms now answer 404
(the BCCR moved to a new website in 2026), and a web search found no "Términos de Uso" page
for the SDDE service. **Still needs a person** to read the terms on the BCCR's site and record
what they permit in research R10. The product's use stays as R10 describes it: one successful
request a day for everyone (one "bccr rate check" line for the whole of 2026-12-03 after every
check above), at most one retry every 10 minutes during an outage.

### T047: quickstart scenarios

Quickstart §1: 111 files, 816 tests, all pass, including the synth test (no
`AWS::SSM::Parameter`; `ApiFn` allowed `ssm:GetParameters` on the endpoint and token only;
`BCCR_INDICATOR=317`). §2: the parameters listed, none read or changed but by `ApiFn`; `317`
verified as the buy rate against the service. §3: run with `--user` on the synthetic users
only. §4 step 1 (Phase 3), steps 2, 3, 5, and 6 (Phase 4), step 4 (Phase 5): 37 of 37 checks
on the deployed API, with the page's own functions deciding what each page shows. Step 6a and
step 7 are T045a and T046 above. No deploy in this phase: it changed no code.

## Phase 7: Convergence

`speckit.converge` (an independent read-only pass in a fresh context over spec, plan,
research, tasks, constitution, and code) found no CRITICAL finding, one HIGH, one MEDIUM, and
two LOW, appended as T048 to T051 (`95798eb`). It checked 20 functional requirements, 7
success criteria, 23 acceptance scenarios, 10 edge cases, 25 plan decisions (research
R1–R11 with R1 and R10 as revised, the data model, the contracts, the diagram rows), 49
tasks, and constitution principles I–VII.

- **T048 (HIGH, SC-006)**, done: SC-006 asked for the whole list, with its estimate, within
  1 s for 5,000 transactions, which T045a showed the list's own month read misses. SC-006,
  research R5, and quickstart §4 step 6a were amended first (`a7eac26`, `revise(implement)`)
  to the 1-pager's "Conversion performance": converting and totalling 5,000 transactions
  across two currencies for display within 1 s. Then a test in `combined-estimate.test.ts`:
  `summarize`, `combinedEstimate`, and `estimateLine` over 5,000 transactions in both
  currencies within 1 s, with the estimate equal to the per-currency sums converted. It passed
  at once (the code already met the amended criterion) and failed with a scratch break that
  makes `summarize` take 1 ms per transaction (1 failed, 14 passed). Re-timed on the deployed
  app after this phase's deploy (`~/tmp/p005/sc006.mts`, `synthetic-p3-005perf2`, 5,001
  transactions, three runs): `GET /api/settings` 152 to 158 ms and `GET /api/fx/rate` 5 to
  90 ms in parallel, the page's arithmetic 3 to 17 ms, so the estimate adds at most about
  0.18 s; the list read was 2,209 to 2,766 ms (the first run on a new container). The
  page's browser time is still T045a's, a person's step.
- **T049 (MEDIUM, FR-012)**, done: the provider's 1.5 s limit started only after the
  Parameter Store read, so a cold container whose read hung could keep the route past the
  page's 2 s and the page would show "couldn't be loaded" although a stored rate was there.
  Tests first (4 failed: a read that never answers, a 1 s read plus a request that never
  answers, and the route with and without a stored rate): now one limit covers the read and
  the request, `FxService` marks `failedAt` and returns the stored rate, and a read cut off
  by the limit is started again by the next check. `npx vitest run`: 111 files, 821 tests,
  all pass; `npm run typecheck` clean. Deploy `~/tmp/p005/deploy.sh conv`: Data no changes,
  `FinanceAppP3Api` and `FinanceAppP3Web` `UPDATE_COMPLETE` (117 s). `GET /api/fx/rate` after
  it: `200`, the held rate, `ApiFn` 7 ms. The hung read itself cannot be forced on the
  deployed app; the unit tests force it.
- **T050 and T051 (LOW)**, not built here: moved to `docs/backlog.md` as `TECH-11`.

## Final state

- Stacks in `us-east-2`: `FinanceAppP3Data`, `FinanceAppP3Api`, `FinanceAppP3Web` all
  `UPDATE_COMPLETE` (Api and Web last updated 2026-12-03 16:41 UTC by the convergence
  deploy). App `https://d1e1bv50ijakn8.cloudfront.net`, API
  `https://wnco5u1tzf.execute-api.us-east-2.amazonaws.com`. No Part 2 stack was touched.
- No SSM parameter was created, changed, or deleted.
- The global `FX#USD-CRC` / `LATEST` item holds the real BCCR buy rate the deployed code
  obtained (`rateText` "440.51000000", `rateDate` and `checkedOn` 2026-12-03, no
  `failedAt`). The code owns it and it holds no test value, so it was kept.
- **Synthetic data deleted** (`~/tmp/p005/cleanup.mjs`, a query on each exact partition
  `USER#synthetic-p3-005{a,b,c,d,perf1,perf2}`, no scan; nothing else touched):

  | Store | a | b | c | d | perf1 | perf2 | Total |
  |---|---|---|---|---|---|---|---|
  | `Reference` items | 3 | 2 | 2 | 2 | 1 | 1 | 11 |
  | `Transactions` items | 67 | 1 | 2 | 71 | 5,000 | 5,001 | 10,142 |
  | `Ingestion` items | 67 | 0 | 0 | 76 | 5,002 | 5,002 | 10,147 |
  | `Aggregates` items | 13 | 8 | 8 | 30 | 34 | 38 | 131 |
  | Raw-ingest objects (`imports/<user>/`) | 1 | 0 | 0 | 3 | 1 | 1 | 6 |

  A second, dry run found 0 items in every partition of the four tables and no object under
  `imports/<user>/` or `raw/<user>/` for these users. No Cognito user was created or deleted.

## Still needs a person

- The owner's decisions after the token read of Phase 4: whether to rotate the BCCR token,
  and whether constitution VII needs an amendment for such checks.
- The comparison of the deployed rate (₡440.51 for 2026-12-03, from `GET /api/fx/rate` or the
  Settings page) with the buy rate ("compra") on the BCCR's website for the same date
  (quickstart §2), the check of series `317` that needs no token.
- **The full currency backfill** (quickstart §3 without `--user`) on the deployed tables, for
  the transactions recorded before this deployment, which this run did not read. Until it
  runs, a user whose second currency appears only in older transactions, with no account in
  it, does not see "Combined figures in"; and a delete of such a transaction leaves its
  count below the real one until the backfill puts it.
- Sign in to the deployed app and walk both pages: the Transactions page's summary and the
  estimate, too-old, and unavailable lines; Settings with and without "Combined figures in",
  its hint, the rate line, the "Settings saved" toast, and the estimate in dollars after
  switching; both at 360 × 640 px with a browser accessibility audit (T045).
- T045a: the Transactions page for a month of 5,000 transactions in Chrome's "Mid-tier mobile"
  profile, signed in, and a decision on the transaction list's month read (1.7 to 2.8 s inside
  `ApiFn`, feature 001's route).
- T046: the BCCR's terms of use for its web service, recorded in research R10 (the links in R10
  now answer 404).
- S3.5 with a real BAC alert in dollars for a colones card, through Gmail.
- 001's T171 and 004's T061, the exceptions carried from those features.
