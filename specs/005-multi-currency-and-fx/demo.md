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
