# Implementation Plan: Budgets and Limits

**Branch**: `feature/003-budgets-and-limits` | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/003-budgets-and-limits/spec.md`

## Summary

Feature 003 lets a user set up to 20 budgets, each a limit in one currency over categories
and/or tags for a week, month, quarter, year, or custom range, and shows them on one Budgets
page with the percentage used (past 100% when over), the amount left or over, the days left,
an even-pace mark, and a day-by-day details chart. It adds the "Week starts on" setting and
deleting a budget (03-S15).

The approach follows the design and the plans of 001 and 002: budget totals are rollup items
written in the same `TransactWriteItems` as every transaction (`BudgetMatcher` →
`RollupPlanner`, research R3), and a budget is counted from the transactions already
recorded when it is created or its period or filters change (R4). Three departures from the
diagrams are structural: each budget has a currency and a per-currency limit (spec FR-010,
`requirements-changes.md` "Budget currency"); only the current period is counted, from a
`countedFrom` date, instead of 12 periods of history (R4); and the per-day budget items are
dropped, the details view summing the period's transactions when it opens (R7), which keeps
the largest write, a merge, at 85 of DynamoDB's 100 items (R3). One route is added, `DELETE
/api/budgets/{id}` (R8), and the time zone setting is left out (spec Assumptions).

## Technical Context

**Language/Version**: TypeScript 5 on Node.js 24, as features 001 and 002.

**Primary Dependencies**: 001's and 002's (Next.js 16.4, React 19.3, Tailwind CSS 4, Zod,
Powertools event handler and logger, AWS SDK v3 `lib-dynamodb`, `ulid`, `aws-cdk-lib`,
`cdk-nextjs`, `tsx` for scripts). No new library.

**Storage**: DynamoDB, existing tables only: `Reference` gains `BUDGET#<id>` and `PROFILE`
items; `Aggregates` gains `BUDGET#<id>#P#<periodStart>` items. No new table or index. See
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
5,000 transactions in the period (SC-001: one `BatchGet` of 20 period items per page, R6); a
new budget is counted within 2 s (SC-004: one period's query, R4).

**Constraints**: 001's and 002's (AWS services and naming of `docs/aws-environment.md`, no
Docker, no physical names, no `AWS::SSM::Parameter`, integer minor units, no logging of
amounts or merchants). At most 100 items per `TransactWriteItems`: 20 budgets and no per-day
items keep every write within it (R3).

**Scale/Scope**: The team and test accounts; up to 20 budgets per user, hundreds of
transactions a month. 4 user stories; 1 new page (`/budgets`), 1 changed page (`/settings`),
the shell's navigation; 7 routes (`POST`, `PATCH`, `DELETE /api/budgets…`, two
`GET /api/analytics/budgets…`, `GET` and `PUT /api/settings`); every transaction write path
changed to carry budget deltas.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Pre-research | Post-design |
|---|---|---|
| I. Every requirement traces to a 1-pager story | Pass. 4 stories with their IDs (03-S15 from the backlog); departures recorded in `requirements-changes.md` (Classifying spending, Budget periods, Budget currency, Weekly periods, Prompts and warnings) | Pass. Planning found no new spec gap; the departures it adds are structural (R3, R4, R7) and go to the diagrams |
| II. Behavior in the spec, structure in the plan | Pass. Tables, items, routes, and classes appear only in plan artifacts | Pass |
| III. The stack and the diagrams are fixed | Pass. No new AWS service, table, or index | Pass, provided the diagram updates below land in this pull request. Client components added: `BudgetDialog`, its `ChipSelect`s and date fields, the delete confirmation, `PreferencesForm`; the Budgets page, `BudgetCard`, `Meter`, and `LineChart` are server-rendered |
| IV. Test-first; each story phase leaves the app working | Pass by plan: each story phase starts with failing tests | Pass |
| V. Nothing built ahead of need | Pass. Current period only, no history (R4); no per-day items (R7); no dashboard strip, no spending analytics route (R11) | Pass. Budgets, the matcher, and monthly periods arrive with 03-S02; `percent`, pace, and the details chart with 03-S11; the other periods, `countedFrom` for custom ranges, and the settings routes with 03-S10; the delete with 03-S15 |
| VI. Money is described honestly | Pass. One currency per budget, nothing converted, minor units; `excluded` flows never count | Pass |
| VII. Secrets and user data stay protected | Pass. Every item under `USER#<sub>`; ids checked against the user's catalog; no amounts or merchants logged | Pass |

No violations, so Complexity Tracking is empty.

## Diagram updates required in this pull request

Constitution III: these structural decisions differ from, or add to, `docs/diagrams/`, and
every changed Mermaid block must render. They apply on top of features 001 and 002's pending
updates.

| Diagram | Change | Source |
|---|---|---|
| `sequences/03-budgets-and-limits.md` | Intro: a budget has a currency and counts only spending in it; period items hold `spentMinor` and `count`; no `#D#` items. 03-S02: dialog with Currency and Limit in that currency; check name and the 20-budget cap; backfill of the **current period** only, setting `countedFrom`; progress with `state`, `pace`, `onTrack`/`over`, ended ranges last. 03-S10: recount of the current period only, `409` without retry; settings flow with `weekStart` only (no `timeZone`). 03-S11: percent rounding half away from zero with no bound either way; pace at 5% of the limit; burn-down **computed from the period's transactions**. New **03-S15** diagram: `DELETE /api/budgets/{id}?version=n`, then the period items | R1, R3–R10 |
| `sequences/01-accounts-and-ingestion.md` and `sequences/02-categorization-and-rules.md` | The budget deltas in every write that 002 gave rollup deltas (01-S02, 01-S03, 01-S05, 01-S08b, 01-S04 merge, 01-S10 delete, 02-S02 edit, 02-S05 filing): budgets and settings loaded, `BudgetMatcher`, `BUDGET#<id>#P#` `ADD` in the same write | R3 |
| `sequences/README.md` | Keys: `Aggregates` `BUDGET#<id>#P#<periodStart>` (`spentMinor`, `count`), drop `BUDGET#<id>#D#<date>`; `Reference` `PROFILE` (week start only), `BUDGET#` with `currency` and `countedFrom`. "Where the design differs": replace "Totals are kept in **USD**…" with totals and budgets kept per currency. Index: add 03-S15 | R1, R3, R7, R9 |
| `class-diagram.md` | §1a: `Budget` gains `currency`, `limitMinor` (replaces `limitCents`), `nameKey`, `countedFrom`; `BudgetPeriodTotal` holds `spentMinor`, `count` (no `limitCents`); remove `BudgetDayTotal`; `UserSettings` without `timeZone` and `baseCurrency`. §2a: `BudgetActions.deleteBudget(id, version)`; `SettingsActions` with `weekStart` only. §2b: Budgets in the primary navigation. §2c: `LineChart` and `Meter` amounts in the budget's currency. §2d Budgets: Currency field, "Limit" label, Delete in the edit dialog, the wording of research R10, ended ranges after running ones; Settings: Preferences with "Week starts on" only. §3a: routes table adds `DELETE /api/budgets/{id}`; `NewBudget` with `currency`, `BudgetChanges` without it, `SettingsChanges {weekStart}`. §3c: `AggregateRepository.getBudgetPeriods`, `replaceBudgetPeriods` (replaces `replaceBudgetItems`), `deleteBudgetPeriods`; remove `getBudgetDays`; `ReferenceRepository.getBudget`, `deleteBudget`. §4: `RollupPlanner.plan(old, new, oldMatches, newMatches)`, `RollupDelta` with `spentMinor` (no `limitCents`); `TransactionService` loads budgets and settings. §7: `BudgetService.delete`, `backfill` of the current period, `BudgetMatcher` with currency and `countedFrom`, `BudgetProgress` and `BurndownSeries` fields of data-model.md | R1–R10 |
| `architecture.md` | No change to the drawing: `Aggregates` holds the budget period totals and `Reference` the budgets and settings, as drawn | — |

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
│   ├── services/        # + BudgetService, BudgetAnalyticsService, SettingsService;
│   │                    #   TransactionService loads budgets and settings, passes matches to RollupPlanner
│   ├── budgets/         # BudgetMatcher                                            (new)
│   ├── rollups/         # RollupPlanner: budget deltas, netted with the category and tag deltas
│   ├── ingest/          # IngestPipeline/processCsv: budgets and settings loaded once per import
│   └── repositories/    # keys.ts + budget(), budgetPeriod(), profile(); AggregateRepository budget periods;
│                        #   ReferenceRepository budgets and settings
├── scripts/
│   └── generate-budget-load.ts   # SC-001 data set for a test user (research R12)
└── test/
    └── unit/            # periods, matcher, planner (write size), budget/analytics/settings services, routers
```

`infra/` does not change: `ApiFn` and `ImportWorkerFn` already read and write `Reference` and
`Aggregates` (002).

**Structure Decision**: 001's layout (`app/`, `shared/`, `api/src/`, `infra/`).
`PeriodCalculator` goes in `shared/` because the API counts by it and the dialog and cards
label periods with it; `BudgetMatcher` gets its own folder under `api/src/` because the
transaction save path and the budget services both call it.

## Phase 0 and Phase 1 outputs

- [research.md](research.md): R1–R12, every unknown resolved. Known limit: a transaction
  saved in the instant a budget is being recounted can be missed until the next recount (R4).
- [data-model.md](data-model.md): budget, settings, and budget period items; derived
  progress and burn-down records; states.
- [contracts/api.md](contracts/api.md): the new and changed routes.
- [quickstart.md](quickstart.md): tests, the SC-001 data set, and the story scenarios on the
  deployed app.

## Complexity Tracking

No constitution violations to justify.
