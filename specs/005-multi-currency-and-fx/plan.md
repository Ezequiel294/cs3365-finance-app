# Implementation Plan: Multi-Currency and FX

**Branch**: `feature/005-multi-currency-and-fx` | **Date**: 2026-12-02 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/005-multi-currency-and-fx/spec.md`

## Summary

Feature 005 keeps every amount in the currency it happened in, which features 001 to 004
already do, and proves it with tests (05-S01, 05-S06). Its new behavior is one combined
estimate (05-S02): when a month's transaction list has figures in both colones and dollars,
a line under the per-currency summary adds them in the currency the user chose ("Combined
figures in", colones by default), at the latest BCCR buy rate, and states that rate, its
date, and its source.

The approach turns the design's per-transaction conversion into a rate that is used only
when a page is shown. `FxService.latest` keeps one shared item in `Aggregates`
(`FX#USD-CRC` / `LATEST`) and checks the BCCR at most once a day, the first time a page needs
the rate, with one request for the last eight days and a 1.5-second limit (research R2, R3).
The page combines its own per-currency summary with that rate in a pure function that
rounds once, half to even, with exact integer arithmetic (R4, R5). Nothing converted is
stored. `PROFILE` gains `combinedCurrency`, and a per-user `CURRENCY#<currency>` count, kept
by the rollup planner, tells the Settings page whether the user has both currencies (R6,
R7). The departures from the design: no converted amount or rate on any transaction, no
save refused for want of a rate, the latest rate instead of a per-date cache, the buy rate,
and the estimate's place on the Transactions page (`requirements-changes.md`, "Currency",
"Combined estimate", "Exchange rate freshness", "Mixed currencies in one account").

## Technical Context

**Language/Version**: TypeScript 5 on Node.js 24, as features 001 to 004.

**Primary Dependencies**: 001's to 004's (Next.js 16.4, React 19.3, Tailwind CSS 4, Zod,
Powertools event handler and logger, AWS SDK v3 `lib-dynamodb`, `aws-cdk-lib`, `cdk-nextjs`,
`tsx` for scripts), plus `@aws-sdk/client-ssm` for the BCCR parameters. The BCCR is called
with Node's `fetch`. No new UI library.

**Storage**: DynamoDB, existing tables only: `Aggregates` gains the global
`FX#USD-CRC` / `LATEST` item and per-user `CURRENCY#<currency>` counts; `Reference`'s
`PROFILE` gains `combinedCurrency`. No new table or index. Parameter Store is read, never
written. See [data-model.md](data-model.md).

**Testing**: Vitest with `aws-sdk-client-mock` (001-R16). Unit tests for `combine` and the
rate parser, `BccrRateProvider` with canned HTTP responses and fake timers, `FxService`, the
fx and settings routers, `SettingsService` (merge, currencies), the rollup planner's
`CURRENCY` delta and write size, `combined-estimate.ts`, and the backfill. Golden tests on
the four samples, plus the dollar alert fixture and the mixed-account import (research R8).
SC-005 and SC-006 are also checked on the deployed app ([quickstart.md](quickstart.md)).

**Target Platform**: AWS `us-east-2` (CloudFront global), phone and desktop browsers down to
360 px.

**Project Type**: Web application: Next.js front end, serverless API, CDK infrastructure
(001's layout).

**Performance Goals**: The estimate adds no read to a month in one currency. With both
currencies it adds two reads in parallel (settings, and the rate: one `GetItem`, plus at
most one BCCR call a day); the summary it combines is the pass the page already makes over
the month (SC-006). The page never waits more than 2 seconds for the rate (FR-012, R3).

**Constraints**: 001's to 004's (AWS services and naming of `docs/aws-environment.md`, no
Docker, no physical names, no `AWS::SSM::Parameter`, integer minor units, no logging of
amounts or merchants), plus: no scheduler (EventBridge is not allowed), so the rate is
obtained on demand (R2); the BCCR token is read at runtime and never logged (R10); the worst
write grows by one item, to 75 of DynamoDB's 100 (R7).

**Scale/Scope**: The team and test accounts. 3 user stories; 1 new route
(`GET /api/fx/rate`), 1 changed route pair (`/api/settings`); 2 pages changed
(`/transactions`, `/settings`); every transaction write path gains the `CURRENCY` delta.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Pre-research | Post-design |
|---|---|---|
| I. Every requirement traces to a 1-pager story | Pass. 05-S01, 05-S02, 05-S06 keep their IDs; 05-S03 to 05-S05 removed by `requirements-changes.md`; departures recorded there (Currency, Combined estimate, Exchange rate freshness, Mixed currencies in one account) | Pass. Clarification 1's visibility rule needed a count of transactions per currency (R7); it traces to FR-006 |
| II. Behavior in the spec, structure in the plan | Pass. Items, routes, and the BCCR series appear only in plan artifacts | Pass |
| III. The stack and the diagrams are fixed | Pass. No new AWS service: `ApiFn` reads Parameter Store and calls the BCCR over the internet, both already in `architecture.md` | Pass, provided the diagram updates below land in this pull request. No client component added: the existing `PreferencesForm` gains one field, saved through its Server Action |
| IV. Test-first; each story phase leaves the app working | Pass by plan: each story phase starts with failing tests; the BCCR is tested with canned HTTP responses only (R11) | Pass |
| V. Nothing built ahead of need | Pass. No per-date rate cache, no net worth, no conversion of any stored amount, no transfer pairing or roles | Pass. The rate item, provider, fx route, setting, counts, and estimate all arrive with 05-S02; 05-S01 and 05-S06 add tests and one fixture |
| VI. Money is described honestly | Pass with a justification: a combined figure appears only where it is needed, and the spec argues it is needed on the Transactions page (spec Assumptions; `requirements-changes.md`, "Combined estimate"). It is converted at the latest reference rate, labeled "≈" with the rate and its date, and never stored | Pass. One rounding, exact arithmetic, integer minor units (R4) |
| VII. Secrets and user data stay protected | Pass. The token lives in Parameter Store, read at runtime; only its path is an environment variable | Pass. The `FX#USD-CRC` item is global but holds no user data (a public rate), so the rule that user data is scoped to its user, and its one exception for the catalog, do not apply to it; the design already keeps a global FX item (`sequences/README.md`, `Aggregates`: "Global: `PK = FX#USD-CRC#<date>`"), which this feature reshapes rather than adds; every user item is under `USER#<sub>`; no amounts, merchants, or the token are logged (R10) |

No violations, so Complexity Tracking is empty.

## Diagram updates required in this pull request

Constitution III: these structural decisions differ from, or add to, `docs/diagrams/`, and
every changed Mermaid block must render. They apply on top of features 001 to 004's pending
updates.

| Diagram | Change | Source |
|---|---|---|
| `sequences/05-multi-currency-and-roles.md` | Intro: no base currency; a transaction keeps `amountMinor` and `currency` and stores no USD amount or rate; the rate is used only for the combined estimate, at the latest BCCR buy rate, never stored; `FX#USD-CRC` / `LATEST` replaces `FX#USD-CRC#<date>`. 05-S01: the list shows each row in its own currency with no converted amount under it (drop "$27.40 at 510.95"); the summary per currency, then the estimate line. 05-S02: `GET /api/fx/rate` → `FxService.latest(today)` → `Get LATEST`; `checkedOn = today` returns; `failedAt` within 10 min returns; else Parameter Store once per container, one BCCR request `today−7 … today` with a 1.5 s limit, `Put LATEST` or `Update failedAt`; the page calls it with a 2 s limit and runs `combine`; remove `toUsd`, `round_half_even(amount / rate)` on save, and `FxUnavailableError` refusing a save. 05-S06: remove `Fx.toUsd` from the pipeline; currency from `Moneda` or the account; each alert and entry in its own currency; the mixed-currency account | R1–R5, R8 |
| `sequences/README.md` | 05 rows: "05-S02 The rate behind a combined estimate". Keys: `Aggregates` global `PK = FX#USD-CRC`, `SK = LATEST` (replaces `PK = FX#USD-CRC#<date>`); per-user `CURRENCY#<currency>` (`count`); `Reference` `PROFILE` (week start, combined currency) | R2, R6, R7 |
| `class-diagram.md` | §1a: `UserSettings` gains `combinedCurrency` (the paragraph's "`baseCurrency` is not stored until feature 05" becomes this field); `FxRate {rateText, rateDate, source, checkedOn, obtainedAt, failedAt?}`; `CurrencyCount`. §2b rule 6: an amount still never has an amount in another currency beside it, with one exception, the Transactions page's combined estimate, which is labeled "≈", follows the per-currency figures, and states its rate (FR-004, FR-005). §2d Transactions: the Summary row adds the estimate line under the per-currency figures (replace "currencies are never added together" with "per currency, then one combined estimate when both appear"); wording of research R9. §2d Settings: Preferences gains "Combined figures in" and the rate line for users with both currencies; wording of R9. §3a: routes `GET /api/fx/rate`, and `GET`/`PUT /api/settings` with `SettingsView` and `SettingsChanges {weekStart?, combinedCurrency?}`. §3c: `Keys.fxLatest()`, `Keys.currencyCount(currency)`; `AggregateRepository.getFxLatest`, `putFxLatest`, `markFxFailure`, `getCurrencyCounts(userId)`. §4: `RollupPlanner.plan` adds the `CURRENCY` delta. §9: `FxService.latest(today) FxRate?` replaces `toUsd`; `FxRateProvider.latest(today)` replaces `rateFor(date)`; `combine(ownMinor, otherMinor, rateText, target)` in `shared/fx.ts`; drop `UsdConversion`, `convert`, and the per-date cache; bullets per R2–R4 and R10. Error hierarchy: drop `FxUnavailableError` | R2–R7, R9, R10 |
| `context.md` | Module 05 box: "BCCR buy rate · estimates for combined figures" (transfers, roles, and exchanges are not built); the arrow "rate and rate date for converted figures" goes to the transaction list (module 01), not the dashboard (module 04); BCCR row: "the official CRC/USD buy rate, checked once a day when first needed; the latest is kept" | R2, R5 |
| `architecture.md` | `ApiFn → BCCR` label: "latest CRC/USD buy rate (FxService, checked once a day, feature 05)"; a note that `ApiFn` reads `/FinanceApp/bccr/*` once per container and calls the BCCR with a 1.5 s limit | R2, R3, R10 |

`bank-formats.md` does not change: its "unknown currency" row error stays as a guard, though
neither layout reaches it (spec Assumptions).

## Project Structure

### Documentation (this feature)

```text
specs/005-multi-currency-and-fx/
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   └── api.md           # /api/* changes and the two pages
├── checklists/
│   └── requirements.md  # from /speckit-specify
└── tasks.md             # /speckit-tasks (not created here)
```

### Source Code (repository root)

Paths are 001's layout ([001 plan](../001-accounts-and-transaction-ingestion/plan.md#source-code-repository-root));
only new and changed files are listed.

```text
shared/
├── fx.ts                # + parseRate (decimal text → exact fraction), combine (one half-even rounding)
├── schemas/settings.ts  # SettingsChanges {weekStart?, combinedCurrency?}, at least one
└── types.ts             # + FxRate, SettingsView; UserSettings gains combinedCurrency
app/
├── (app)/transactions/page.tsx   # the estimate line under the summary
├── (app)/settings/               # page.tsx reads SettingsView (and the rate when shown);
│                                 #   PreferencesForm gains "Combined figures in" and the rate line
├── actions/settings.ts           # sends combinedCurrency
└── lib/                 # + combined-estimate.ts (variants and wording), fx-loader.ts (server-only,
                         #   GET /api/fx/rate with a 2 s limit)
api/
├── src/
│   ├── fx/              # + bccr-rate-provider.ts (Parameter Store once, one request, 1.5 s, source-text parse)
│   ├── services/        # + fx-service.ts (latest: daily check, 10-minute pause); settings-service.ts
│   │                    #   merges changes and returns currencies
│   ├── routers/         # + fx.ts (GET /api/fx/rate); settings.ts takes SettingsChanges
│   ├── rollups/         # RollupPlanner: + CURRENCY delta, netted with the others
│   ├── repositories/    # keys.ts: + fxLatest, currencyCount; aggregate-repository.ts: FX item and counts
│   ├── factory.ts, config.ts, handlers/api.ts   # wire the provider, BCCR_PARAMETER_PATH, BCCR_INDICATOR, the fx router
├── scripts/
│   └── backfill-currency-counts.ts   # one-time, after the first 005 deploy (research R7)
└── test/
    ├── golden/          # + fixtures/bac-card-alert-usd.eml; amounts and currencies equal the files;
    │                    #   the mixed-account import
    └── unit/            # provider, fx service and router, settings, planner, backfill, no-conversion invariant
infra/
└── lib/api-stack.ts     # ApiFn: ssm:GetParameters on /FinanceApp/bccr/endpoint and /token; env BCCR_PARAMETER_PATH, BCCR_INDICATOR=317
```

**Structure Decision**: 001's layout (`app/`, `shared/`, `api/src/`, `infra/`). `combine` is
in `shared/` because it is pure arithmetic on money, next to `money.ts`; the choice of what
the line says is in `app/lib/`, like 004's presentation functions. The BCCR client is a new
`api/src/fx/` folder, as `ingest/` and `categorize/` hold their own collaborators, and
`FxService` sits with the other services.

## Phase 0 and Phase 1 outputs

- [research.md](research.md): R1–R11, every unknown resolved; R10 ends with a person
  recording the BCCR's terms of use.
- [data-model.md](data-model.md): the rate item, the currency counts, the new setting, and
  the derived estimate.
- [contracts/api.md](contracts/api.md): the rate route, the settings change, and the two
  pages.
- [quickstart.md](quickstart.md): tests, the indicator check, the one-time backfill, and the
  story scenarios on the deployed app.

## Complexity Tracking

No constitution violations to justify.
