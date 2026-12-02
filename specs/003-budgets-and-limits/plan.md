# Implementation Plan: Budgets and Limits

**Branch**: `feature/003-budgets-and-limits` | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/003-budgets-and-limits/spec.md`

## Summary

Feature 003 lets a user set up to 20 budgets, each a limit in one currency over categories
and/or tags for a week, month, quarter, year, or custom range, and shows them on one Budgets
page with the percentage used (past 100% when over), the amount left or over, the days left,
an even-pace mark, and a day-by-day details chart. It adds the "Week starts on" setting and
deleting a budget (03-S15).

The approach follows the design's rollup engine with one structural change (research R3):
instead of per-budget totals, every transaction write adds to one **spending slice**, a
total per day, currency, category, and tag set, in the same `TransactWriteItems` as the
transaction (`RollupPlanner`). The Budgets page reads the slices of the budgets' current
periods and sums those each budget matches (`BudgetMatcher`, R6). Because slices depend on no
budget, a new or edited budget, or a new week-start day, is right at once with nothing to
recount (R4, R9), no transaction write reads budgets, and the largest write, a merge across a
month boundary, stays at 68 of DynamoDB's 100 items. The design's per-budget period and day
items, its 12-period backfill, and `rebuildWeekly` are not built. The other departures: each
budget has a currency and a per-currency limit (spec FR-010, `requirements-changes.md`
"Budget currency"), one route is added, `DELETE /api/budgets/{id}` (R8), and the time zone
setting is left out (spec Assumptions). A one-time script writes the slices of transactions
recorded before this feature (R3).

## Technical Context

**Language/Version**: TypeScript 5 on Node.js 24, as features 001 and 002.

**Primary Dependencies**: 001's and 002's (Next.js 16.4, React 19.3, Tailwind CSS 4, Zod,
Powertools event handler and logger, AWS SDK v3 `lib-dynamodb`, `ulid`, `aws-cdk-lib`,
`cdk-nextjs`, `tsx` for scripts). No new library.

**Storage**: DynamoDB, existing tables only: `Reference` gains `BUDGET#<id>` and `PROFILE`
items; `Aggregates` gains `SLICE#<localDate>#<currency>#<categoryId>#<tagsetKey>` items. No
new table or index. See
[data-model.md](data-model.md).

**Testing**: Vitest with `aws-sdk-client-mock` (001-R16). Unit tests for the period
calculator, matcher, rollup planner, budget, analytics, and settings services, and routers;
the SC-002 invariant after every write; the worst-case write size. SC-001, SC-004, and
SC-005 are timed on the deployed app with a generated data set ([quickstart.md](quickstart.md)).

**Target Platform**: AWS `us-east-2` (CloudFront global), phone and desktop browsers down to
360 px.

**Project Type**: Web application: Next.js front end, serverless API, CDK infrastructure
(001's layout).

**Performance Goals**: Progress of 20 budgets reflects a transaction change within 1 s with
5,000 transactions in the period (SC-001: at most 5,000 slices, one query page, R6); a new
budget shows its period's spending within 2 s (SC-004: one conditional put, then the page's
read, R4).

**Constraints**: 001's and 002's (AWS services and naming of `docs/aws-environment.md`, no
Docker, no physical names, no `AWS::SSM::Parameter`, integer minor units, no logging of
amounts or merchants). At most 100 items per `TransactWriteItems`: one slice key per side
keeps every write within it, whatever the number of budgets (R3).

**Scale/Scope**: The team and test accounts; up to 20 budgets per user, hundreds of
transactions a month. 4 user stories; 1 new page (`/budgets`), 1 changed page (`/settings`),
the shell's navigation; 7 routes (`POST`, `PATCH`, `DELETE /api/budgets…`, two
`GET /api/analytics/budgets…`, `GET` and `PUT /api/settings`); every transaction write path
changed to carry the slice delta.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Pre-research | Post-design |
|---|---|---|
| I. Every requirement traces to a 1-pager story | Pass. 4 stories with their IDs (03-S15 from the backlog); departures recorded in `requirements-changes.md` (Classifying spending, Budget periods, Budget currency, Weekly periods, Prompts and warnings) | Pass. Planning found no new spec gap; the departures it adds are structural (R3, R4, R7, R9) and go to the diagrams. FR-004 (a budget always equals its transactions) holds by construction: the slices are written with every transaction |
| II. Behavior in the spec, structure in the plan | Pass. Tables, items, routes, and classes appear only in plan artifacts | Pass |
| III. The stack and the diagrams are fixed | Pass. No new AWS service, table, or index | Pass, provided the diagram updates below land in this pull request. Client components added: `BudgetDialog`, its `ChipSelect`s and date fields, the delete confirmation, `PreferencesForm`; the Budgets page, `BudgetCard`, `Meter`, and `LineChart` are server-rendered |
| IV. Test-first; each story phase leaves the app working | Pass by plan: each story phase starts with failing tests | Pass |
| V. Nothing built ahead of need | Pass. Current period only, no history (R4); no per-budget items, backfill, or rebuild (R3); no dashboard strip, no spending analytics route (R11) | Pass. Slices, budgets, the matcher, and monthly periods arrive with 03-S02; `percent`, pace, and the details chart with 03-S11; the other periods and the settings routes with 03-S10; the delete with 03-S15 |
| VI. Money is described honestly | Pass. One currency per budget, nothing converted, minor units; `excluded` flows never count | Pass |
| VII. Secrets and user data stay protected | Pass. Every item under `USER#<sub>`; ids checked against the user's catalog; no amounts or merchants logged | Pass |

No violations, so Complexity Tracking is empty.

## Diagram updates required in this pull request

Constitution III: these structural decisions differ from, or add to, `docs/diagrams/`, and
every changed Mermaid block must render. They apply on top of features 001 and 002's pending
updates.

| Diagram | Change | Source |
|---|---|---|
| `sequences/03-budgets-and-limits.md` | Intro: a budget has a currency and counts only spending in it; spending is read from `SLICE#` items (per day, currency, category, tag set), written with every transaction; no `BUDGET#…#P#` or `#D#` items. 03-S02: dialog with Currency and Limit in that currency; check name and the 20-budget cap; put `BUDGET#` only, no backfill; progress queries the slices of the current periods and sums the matching ones, with `state`, `pace`, `onTrack`/`over`, ended ranges last. 03-S10: update `BUDGET#` with the version condition, `409` without retry, no rebuild; settings flow with `weekStart` only (no `timeZone`, no `rebuildWeekly`). 03-S11: percent rounding half away from zero with no bound either way; pace at 5% of the limit; burn-down summed per day from the slices. New **03-S15** diagram: `DELETE /api/budgets/{id}?version=n` deletes the `BUDGET#` item only | R1–R10 |
| `sequences/01-accounts-and-ingestion.md` and `sequences/02-categorization-and-rules.md` | The slice delta in every write that 002 gave rollup deltas (01-S02, 01-S03, 01-S05, 01-S08b, 01-S04 merge, 01-S10 delete, 02-S02 edit, 02-S05 filing): `SLICE#` `ADD` in the same write; no budgets loaded | R3 |
| `sequences/README.md` | Keys: `Aggregates` `SLICE#<localDate>#<currency>#<categoryId or ->#<tagsetKey>` (`spentMinor`, `count`, `categoryId`, `tagIds`); drop `BUDGET#<id>#P#<periodStart>` and `BUDGET#<id>#D#<date>`; `Reference` `PROFILE` (week start only), `BUDGET#` with `currency`. "Where the design differs": replace "Totals are kept in **USD**…" with totals and budgets kept per currency. Index: add 03-S15 | R1, R3, R7, R9 |
| `class-diagram.md` | §1a: `Budget` gains `currency`, `limitMinor` (replaces `limitCents`), `nameKey`, `createdAt`; replace `BudgetPeriodTotal` and `BudgetDayTotal` with `SpendingSlice`; `UserSettings` without `timeZone` and `baseCurrency`, and the paragraph under the diagram says each transaction's `localDate` is its Costa Rica date from the clock, not a setting; the kind table's "matching budgets" becomes "the transaction's spending slice". §2a: `BudgetActions.deleteBudget(id, version)`; `SettingsActions` with `weekStart` only. §2b: Budgets in the primary navigation. §2c: `LineChart` and `Meter` amounts in the budget's currency. §2d Budgets: Currency field, "Limit" label, Delete in the edit dialog, the wording of research R10, ended ranges after running ones; Settings: Preferences with "Week starts on" only. §3a: routes table adds `DELETE /api/budgets/{id}`; `NewBudget` with `currency`, `BudgetChanges` without it, `SettingsChanges {weekStart}`. §3c: `Keys.slice(...)` replaces `budgetPeriod` and `budgetDay`; `AggregateRepository.querySlices(userId, from, to)` replaces `getBudgetPeriods`, `getBudgetDays`, `replaceBudgetItems`; `ReferenceRepository.getBudget`, `deleteBudget`. §4: `RollupPlanner.plan(old, new)` without budget arguments, adding the slice delta; `RollupDelta` with `spentMinor` (no `limitCents`); `TransactionService` no longer uses `BudgetMatcher` or reads budgets. §6: `SettingsService.get` defaults to `weekStart` `MONDAY` only (no `timeZone`), and `update` writes `PROFILE` without calling `rebuildWeekly`; drop the `SettingsService --> BudgetService` edge. §7: `BudgetService` with `create`, `update`, `delete` (no `backfill`, no `rebuildWeekly`); `PeriodCalculator` moves to `shared/` (the API and the budget dialog and cards both use it); `BudgetMatcher.matches(slice, budget)`; `BudgetAnalyticsService` reads slices; `BudgetMatch` removed; `BudgetProgress` and `BurndownSeries` fields of data-model.md | R1–R10 |
| `context.md` | "Rollup engine": totals per period, category, tag, and account, plus the spending slices (per day, currency, category, and tag set) that budgets sum, instead of totals per budget; budgets still read stored numbers | R3 |
| `architecture.md` | No change to the drawing: `Aggregates` holds the spending slices and `Reference` the budgets and settings, as drawn | — |

## Project Structure

### Documentation (this feature)

```text
specs/003-budgets-and-limits/
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   └── api.md           # /api/* changes
├── checklists/
│   └── requirements.md  # from /speckit-specify
├── demo.md              # demo steps recorded at the end of each phase
└── tasks.md             # /speckit-tasks (not created here)
```

### Source Code (repository root)

Paths are 001's layout ([001 plan](../001-accounts-and-transaction-ingestion/plan.md#source-code-repository-root));
only new and changed files are listed.

```text
shared/
├── schemas/             # + NewBudget, BudgetChanges, SettingsChanges
├── types.ts             # + Budget, BudgetPeriod, BudgetProgress, BurndownSeries, UserSettings, WeekStart
└── periods.ts           # PeriodCalculator: pure date arithmetic, used by the API and the dialog's labels
app/
├── (app)/layout.tsx     # primary nav + Budgets
├── (app)/budgets/       # page, loading, error, BudgetCard, BudgetDialog, BurndownSection, DeleteBudgetDialog  (new)
├── (app)/settings/      # + PreferencesForm (Week starts on)
├── ui/                  # + Meter; charts/ChartFrame, charts/LineChart, charts/scale.ts
├── lib/                 # + budget-labels.ts (period line, figures, pace sentence)
└── actions/             # + budgets.ts (create, update, delete, progress, burndown), settings.ts
api/
├── src/
│   ├── routers/         # + budgets, analytics (budgets only), settings
│   ├── services/        # + BudgetService, BudgetAnalyticsService, SettingsService
│   ├── budgets/         # BudgetMatcher                                            (new)
│   ├── rollups/         # RollupPlanner: slice delta, netted with the category and tag deltas; SliceKey
│   └── repositories/    # keys.ts + budget(), slice(), profile(); AggregateRepository.querySlices;
│                        #   ReferenceRepository budgets and settings
├── scripts/
│   ├── backfill-slices.ts        # one-time, after the first 003 deploy (research R3)
│   └── generate-budget-load.ts   # SC-001 data set for a test user (research R12)
└── test/
    └── unit/            # periods, matcher, planner (write size), budget/analytics/settings services, routers
```

`infra/` does not change: `ApiFn` and `ImportWorkerFn` already read and write `Reference` and
`Aggregates` (002).

**Structure Decision**: 001's layout (`app/`, `shared/`, `api/src/`, `infra/`).
`PeriodCalculator` goes in `shared/` because the API counts by it and the dialog and cards
label periods with it. `BudgetMatcher` gets its own folder under `api/src/` next to the
budget services that use it; the save path only needs `RollupPlanner`.

## Phase 0 and Phase 1 outputs

- [research.md](research.md): R1–R12, every unknown resolved.
- [data-model.md](data-model.md): budget, settings, and spending slice items; derived
  progress and burn-down records; states.
- [contracts/api.md](contracts/api.md): the new and changed routes.
- [quickstart.md](quickstart.md): tests, the one-time slice backfill, the SC-001 data set,
  and the story scenarios on the deployed app.

## Complexity Tracking

No constitution violations to justify.
