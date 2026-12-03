# Quickstart: Multi-Currency and FX

How to prove feature 005 works: automated tests locally, then the story scenarios on the
deployed app. Routes are in [contracts/api.md](contracts/api.md); records in
[data-model.md](data-model.md). Prerequisites, install, deploy, and local development are
those of [001's quickstart](../001-accounts-and-transaction-ingestion/quickstart.md)
(sections 1 to 3); `<aws-env>` means the AWS variables of `docs/aws-environment.md`.

Feature 005 is implemented after feature 004's tasks are done (constitution V, dependency
order).

## 1. Automated tests

```sh
npm test                    # all projects; includes the 005 unit and golden tests
npm run typecheck
```

Expected:

- `combine` gives ₡1,746,053 for ₡52,300 and $3,314.91 at `"510.95"` in colones, and
  $3,417.27 in dollars; values exactly halfway round to even (SC-004).
- `BccrRateProvider` reads the latest positive entry of the series on or before today,
  sends the bearer header, never logs it, and gives up after 1.5 s; every failure case of
  research R11 returns no rate.
- `FxService.latest` calls the provider at most once per day, not within 10 minutes of a
  failure, and returns the stored rate when the provider fails.
- `combined-estimate.ts` returns nothing for one currency, an estimate with "(4 days old)"
  for a rate four days old, "too old" past 7 days, and "unavailable" with no rate.
- The four samples' amounts and currencies equal their files; the dollar alert fixture gives
  a $12.00 purchase on "BAC colones"; the mixed-account import records 65 dollar rows
  (SC-002).
- After every write in the service tests, no transaction has a converted amount or a rate,
  and each `CURRENCY#` count equals the user's transactions in that currency (SC-001).
- The `infra` synth test still finds no `AWS::SSM::Parameter`, `ApiFn`'s policy allows
  `ssm:GetParameters` on `/FinanceApp/bccr/endpoint` and `/FinanceApp/bccr/token` only, and
  its environment sets `BCCR_INDICATOR=317`.

## 2. Before the first 005 deployment

The series is `ApiFn`'s `BCCR_INDICATOR`, set to `317` by the stack (research R1); the
`/FinanceApp/bccr/indicator` parameter is not read, because it holds Part 2's `318`. The
deploy does not create or change parameters. Check that the two parameters `ApiFn` reads
exist (never read the `token` parameter's value):

```sh
<aws-env> aws ssm describe-parameters --parameter-filters Key=Name,Option=BeginsWith,Values=/FinanceApp/bccr --query 'Parameters[].[Name,Type]' --output text
```

Expected: `/FinanceApp/bccr/endpoint` (`String`) and `/FinanceApp/bccr/token`
(`SecureString`). Only `ApiFn` reads the token's value, at runtime: no person, agent, or
script outside it decrypts `/FinanceApp/bccr/token`, not even to test it (constitution VII;
the check of research R1 broke this rule once, `demo.md` Phase 4). To confirm the series,
once deployed, compare the "Latest rate" on the Settings page (or `GET /api/fx/rate`) with
the buy rate ("compra") the BCCR's website shows for the same date; if they differ, record it
in research R1 and change `BCCR_INDICATOR` in the stack.

## 3. After the first 005 deployment

```sh
<aws-env> npx tsx api/scripts/backfill-currency-counts.ts --transactions-table <Transactions table name> --aggregates-table <Aggregates table name>
```

Run it once, before recording any transaction on the new deployment: it puts every user's
`CURRENCY#` counts from their existing transactions. A second run gives the same items.

## 4. Story scenarios on the deployed app

With the four sample accounts of `docs/samples/README.md`:

1. **05-S01**: Add ₡14,000 on "BAC colones" and $40.00 by hand on "BAC colones"; import
   `bac-statement-usd.csv` into "BAC dólares". Open the month's transactions: each row is in
   its own currency, the summary gives spent and in once per currency, and no row shows a
   converted amount.
2. **05-S02**: On the same month, read the estimate line under the summary, in colones, with
   the rate, its date, and "BCCR buy rate" on the same line; compare the rate with the BCCR's
   published buy rate for that date. In Settings, see "Combined figures in" (Colones) and the
   rate line; switch to Dollars, save, and see the estimate in dollars on the Transactions
   page, with the dashboard still opening in colones.
3. **05-S02, one currency**: Sign in as a user whose accounts and transactions are all in
   colones: no estimate on the Transactions page, and no "Combined figures in" in Settings.
4. **05-S06**: Check the imported rows against the file (amounts and currency); the import
   into "BAC dólares", which holds a colones entry, is neither refused nor converted.
5. **Import timing (001 SC-004)**: Import the 5,000-row file that
   `api/scripts/generate-statement.ts` produces, as 001's quickstart does, and record the
   time from upload to result in `requirements-changes.md` ("Import speed") next to the
   earlier measurements; it must stay within 15 seconds.
6. **Rate wait (FR-012, SC-006)**: Open a month with both currencies twice; the second view
   does not call the BCCR (no new BCCR log line for the day). With the day's rate not yet
   held, neither the Transactions page nor the Settings page waits more than 2 seconds for
   it (the unit tests force the slow case; on the deployed app, check the BCCR log line's
   duration).
6a. **Estimate timing (SC-006)**: For a test user, record 5,000 purchases in one month across
   both currencies with
   `<aws-env> npx tsx api/scripts/generate-budget-load.ts --user <sub> --transactions 5000 --budgets 0 --month <yyyy-mm>`
   (004 research R10), or import the 5,000-row file of step 5 and add one colones purchase.
   With the day's rate already held, time what the estimate adds: the `ApiFn` durations of
   `GET /api/settings` and `GET /api/fx/rate`, which the page makes in parallel after the
   month's list, and `summarize`, `combinedEstimate`, and `estimateLine` over the month's
   transactions; together within 1 second (SC-006). Then open that month's Transactions
   page and time it as 004's quickstart §3 does (Chrome DevTools, "Mid-tier mobile" profile)
   and record the time in `demo.md` next to the list read's own `ApiFn` duration (research
   R5).
7. **Terms (research R10)**: Read the BCCR's "Términos de Uso" page and record what it
   permits in research R10.
