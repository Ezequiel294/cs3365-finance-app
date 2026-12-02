# Quickstart: Dashboard and Insights

How to prove feature 004 works: automated tests locally, then the story scenarios on the
deployed app. Routes are in [contracts/api.md](contracts/api.md); records in
[data-model.md](data-model.md). Prerequisites, install, deploy, and local development are
those of [001's quickstart](../001-accounts-and-transaction-ingestion/quickstart.md)
(sections 1 to 3); `<aws-env>` means the AWS variables of `docs/aws-environment.md`.

Feature 004 is implemented after feature 003's tasks are done (constitution V, dependency
order).

## 1. Automated tests

```sh
npm test                    # all projects; includes the 004 unit tests
npm run typecheck
```

Expected:

- `RollupPlanner` writes a `TOTAL` delta for every counted flow and an `UNTAGGED` delta only
  for spending without tags; the worst-case merge plans at most 74 write items.
- After every write in the service tests, each month's `TOTAL` and `UNTAGGED` items equal
  the sums of their transactions, and the category rows, uncategorized included, add up to
  Spent (SC-003).
- `breakdown.ts` turns October's sample (Eating out ₡61,200, Groceries ₡40,000, Transport
  ₡18,000, Other ₡10,800, uncategorized ₡50,000) into "Eating out took 34% of Oct 2026",
  with Other and Uncategorized last.
- `dashboard-view.ts` opens a user with CRC and USD accounts in colones with the switch, a
  user with only USD accounts in dollars without it, and clamps a month before the first
  transaction.
- The `infra` synth test still finds no `AWS::SSM::Parameter`.

## 2. After the first 004 deployment

```sh
<aws-env> npx tsx api/scripts/backfill-month-totals.ts --transactions-table <Transactions table name> --aggregates-table <Aggregates table name>
```

Run it once, before recording any transaction on the new deployment: it writes the month
totals and untagged items of the transactions recorded by 001 to 003 (research R3).
Running it again gives the same items. With `--user <sub>` it queries that user's partition
only instead of scanning the table; an agent, which must not read real users' data, runs it
that way on its synthetic users, and the full run is left to the owner.

## 3. Load data for the timing check

```sh
<aws-env> npx tsx api/scripts/generate-budget-load.ts --user <sub> --transactions 5000 --budgets 20 --month <current yyyy-mm>
```

On a test user only. With `--month`, the 5,000 purchases are dated across the current
month, in both currencies and across categories and tags, so the dashboard's month and its
breakdowns hold all of them (research R10). It runs one worker per currency, since all of a
month's purchases in one currency add to the same month total, so it takes longer than 003's
8 workers.

## 4. Story scenarios on the deployed app

Sign in with a user that has the four sample accounts, the imported samples, 002's tags
University and Hobby, and 003's budgets. Use a phone, or a browser at 360 × 640 px, for
every row.

| Story | Steps | Expected |
|---|---|---|
| 04-S01a | Open the app from `/` at 360 × 640 px, once with a connection that has stopped (so the stale banner shows) and with both currencies (so the switch and the notice show) | The dashboard on the current month (or the latest month with data); Spent, Money in, Left over, To review and the headline sentence readable without scrolling (SC-002) |
| 04-S01a | Step back with the month picker until it stops | It stops at the month of the first transaction; the address carries `month` |
| 04-S01a | Sign in as a new user with no transactions | "Nothing to show yet" with "Import a statement" and "Connect Gmail" |
| 04-S01a | With colones and dollar accounts: switch to Dollars | Every figure changes to dollars; the address carries `currency`; the footnote reads "All amounts in dollars…"; a month with colones transactions says "You also have colones transactions in {month}." |
| 04-S01 | Read "Where the money went" for a month with uncategorized spending | Categories ranked by share, the headline names the largest, Other and Uncategorized last and muted, the "not filed yet" line links to Review; "Show as table" lists the same figures |
| 04-S03 | Switch to Tag | One row per tag, the overlap note, the untagged line; University with its monthly budget shows "Limit {amount}" and the marker; a tag with a weekly budget shows no limit |
| 04-S03 | Read the Budgets section | The four budgets in this currency with the highest percentage, "Each budget shows its current period.", "All budgets" |
| 04-S06 | Tab "Money in and out" | Columns per month for both series with a legend, a month without income printing zero on the baseline, the totals with the range, the table newest first; with under three months, the "Trends appear…" message and no chart |
| SC-001 | With the data of section 3, on a mid-range Android phone or in Chrome with the DevTools "Mid-tier mobile" profile (4× CPU slowdown, Fast 4G): open the dashboard, then "Money in and out" | Each shows its figures within 1.5 seconds; record the times and the device or profile in `demo.md` |
| SC-004, SC-005 | On both pages, at 360 px, in every state | Nothing scrolls sideways, no figure is cut off, every series has a label, text contrast 4.5:1 or more (browser accessibility audit) |

Also check `loading` and `error` states: throttle the network for the skeleton, and, in local
development, stop the API for "Your figures couldn't be loaded." and "Try again".
