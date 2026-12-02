# Quickstart: Budgets and Limits

How to prove feature 003 works: automated tests locally, then the story scenarios on the
deployed app. Routes are in [contracts/api.md](contracts/api.md); records in
[data-model.md](data-model.md). Prerequisites, install, deploy, and local development are
those of [001's quickstart](../001-accounts-and-transaction-ingestion/quickstart.md)
(sections 1 to 3); `<aws-env>` means the AWS variables of `docs/aws-environment.md`.

Feature 003 is implemented after feature 002's tasks are done (constitution V, dependency
order).

## 1. Automated tests

```sh
npm test                    # all projects; includes the 003 unit tests
npm run typecheck
```

Expected:

- `PeriodCalculator` puts Monday 30 November and Wednesday 2 December 2026 in one week, and
  a Sunday week start moves it to Sunday 29 November to Saturday 5 December.
- `BudgetAnalyticsService` reads ₡68,000 of ₡45,000 as 151% and ₡23,000 over; a $300 budget
  on day 15 of a 30-day month reads "On pace" at $160 and "$20 ahead" at $170.
- The worst-case merge (20 tags on each side, the sides in different months) plans at most
  68 write items.
- After every write in the service tests, each budget's spending read from the slices
  equals the sum of its matching transactions (SC-002).
- The `infra` synth test still finds no `AWS::SSM::Parameter`.

## 2. After the first 003 deployment

```sh
<aws-env> npx tsx api/scripts/backfill-slices.ts --transactions-table <Transactions table name> --aggregates-table <Aggregates table name>
```

Run it once, before recording any transaction on the new deployment: it writes the spending
slices of the transactions recorded by 001 and 002 (research R3). Running it again gives the
same items. Add `--user <sub>` to backfill one user only (for example a test user on a
deployment where other people's data must not be read).

## 3. Load data for the timing checks

```sh
<aws-env> npx tsx api/scripts/generate-budget-load.ts --user <sub> --transactions 5000 --budgets 20
```

It records 5,000 purchases dated in the current period and 20 budgets across weekly,
monthly, quarterly, yearly, and custom periods for the test user, through the API's own
services, so every spending slice is written as in production. Use a test user only.

## 4. Story scenarios on the deployed app

Sign in with a user that has the four sample accounts, the imported samples, and the tags
University and Hobby of 002's quickstart. Then:

| Story | Steps | Expected |
|---|---|---|
| 03-S02 | Open Budgets with no budgets | "No budgets yet", the example, "New budget" |
| 03-S02 | New budget: "University", currency preselected if the accounts share one, limit, monthly, tag University; time from opening the form to seeing the card | The card already shows this month's University spending; under 1 minute (SC-005) and the card within 2 seconds of saving (SC-004); record both in `demo.md` |
| 03-S02 | New budget "Hobby", tag Hobby, monthly; add a purchase tagged Hobby | It counts in "Hobby" only; "University" is unchanged |
| 03-S02 | New budget "Everything", no category and no tag | Counts all spending in its currency, uncategorized included |
| 03-S02 | New budget named "university" | "You already have a budget called University." |
| 03-S02 | Edit "University": change the name to "Uni" and the limit | Saved; the spent amount is unchanged |
| 03-S11 | Make one budget go over its limit (lower the limit below its spending) | It moves to the top; its card reads "{spent} of {limit} · {n}% · {over} over" with n above 100, the bar marked over and the ▲ icon |
| 03-S11 | "Details" on that card | The chart shows accumulated spending to today, the even-pace line, and the limit line; the last spent value equals the card's |
| 03-S10 | Edit "Groceries" from monthly to weekly | Recounted for the current week |
| 03-S10 | New budget, custom range ending in the past | Listed after every running budget, "Ended {date} · final figures", not counted in the header |
| 03-S10 | More → Settings → "Week starts on" Sunday → Save | Toast "Settings saved"; weekly budgets now run Sunday to Saturday |
| 03-S15 | Edit a budget → Delete → confirm | The card disappears; transactions, categories, tags, and other budgets are unchanged |
| SC-001 | With the data of section 3: open Budgets, add a purchase matching several budgets, return to Budgets | Every affected card shows the new amount; the save and the page reload together take under 1 second; record the time in `demo.md` |

Check `/budgets` and `/settings` at 360 px wide: nothing scrolls sideways, and loading,
empty, and error states appear.
