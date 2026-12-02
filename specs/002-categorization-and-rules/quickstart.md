# Quickstart: Categorization and Rules

How to prove feature 002 works: automated tests locally, then the story scenarios on the
deployed app. Routes are in [contracts/api.md](contracts/api.md); records in
[data-model.md](data-model.md). Prerequisites, install, deploy, and local development are
those of [001's quickstart](../001-accounts-and-transaction-ingestion/quickstart.md)
(sections 1 to 3); `<aws-env>` means the AWS variables of `docs/aws-environment.md`.

Feature 002 is implemented after feature 001's tasks are done (constitution V, dependency
order).

## 1. Automated tests

```sh
npm test                    # all projects; includes the 002 unit and acceptance tests
npm run test -- golden      # sample re-imports with a fixed rule set (SC-004)
npm run test -- accuracy    # the scripted SC-003 check
npm run typecheck
```

Expected:

- `Normalizer` maps the examples of research R4 (`AUTOMERCADO ESCAZU 042` and
  `Automercado  Escazu 17` → `automercado escazu`; `TEF A : 987654321` →
  `tef a 987654321`).
- Re-importing both statement samples twice with the same rules gives identical
  categories, tags, and kinds (SC-004).
- The accuracy test reports at least 80% (SC-003).
- The `infra` synth test finds the `Aggregates` table, the **uncategorized** index on
  `Transactions`, the catalog seed with sixteen items, and still no `AWS::SSM::Parameter`.

## 2. After the first 002 deployment

```sh
<aws-env> npx tsx api/scripts/backfill-uncategorized.ts --table <Transactions table name>
```

Run it once: it puts the uncategorized transactions recorded by 001 into the "To
categorize" list (research R2). Running it again changes nothing.

## 3. Story scenarios on the deployed app

Sign in with a user that has the four sample accounts and the imported samples of 001's
quickstart. Then:

| Story | Steps | Expected |
|---|---|---|
| 02-S02a | More → Settings | Sixteen categories with a "Built-in" badge; no own categories; "No tags yet…" |
| 02-S02a | Add tag `University`; then add `university`; add category `Groceries` | First: listed, toast; second: "You already have a tag called University."; third: "You already have a category called Groceries." |
| 02-S06 | Look at the nav, open Review | Review badge counts the waiting transactions; "To categorize ({n})" opens first. The 58 transfers of the BAC sample are not listed |
| 02-S06 | Choose Groceries in one row | Row leaves, the tab count and badge drop by one, toast "Filed under Groceries." with "Always file {merchant} this way" |
| 02-S02 | Transactions → open a purchase → category Eating out, tags University and the new tag `Hobby` → Save → "Only this one"; then remove `Hobby` | Row shows Eating out and University badges; the dialog says "Filed by you" |
| 02-S02 | Read the totals: `<aws-env> aws dynamodb get-item` on `MONTH#<month>#CAT#eating-out#<currency>` and `MONTH#<month>#TAG#<University id>#<currency>` in the Aggregates table | Each `expenseMinor` equals the sum of that month's counted transactions filed there |
| 02-S05 | Open a second purchase from a merchant with other waiting transactions → set a category → "Always" | Toast "Rule saved. Filed {n} more from {merchant}."; those rows leave Review |
| 02-S03 | "Add transaction" with that merchant's text and category "Choose automatically" | Saved with the rule's category, not in Review; its dialog says "Filed by your rule for {merchant}" |
| 02-S03 | "Add transaction" with an unknown merchant | Saved as "Needs a category" and listed in Review |
| 02-S05 | Open the BAC row `DTR:inversiones_hapi_VT` → type "Between my own accounts" → "Always" | The row gets the "Not counted" badge and leaves the spent total; a later statement row from that merchant arrives as a transfer (unit test; or import a statement containing it) |
| 02-S03 | Change the category of a rule-filed transaction by hand, then import an overlapping statement that merges into it | The category stays as set by hand |

Check `/settings`, `/transactions`, and `/review` at 360 px wide: nothing scrolls sideways,
and loading, empty, and error states appear.
