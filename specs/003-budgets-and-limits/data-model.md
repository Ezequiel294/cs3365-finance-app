# Data Model: Budgets and Limits

**Feature**: `specs/003-budgets-and-limits/spec.md` | **Date**: 2026-12-01

This feature adds budget items to `Reference` and `Aggregates` and the user's settings item,
on top of the records of features 001 and 002
([001 data model](../001-accounts-and-transaction-ingestion/data-model.md),
[002 data model](../002-categorization-and-rules/data-model.md)). Keys are built only by
`api/src/repositories/keys.ts`; every item a user owns has `PK = USER#<userId>`. Money is
integer minor units in the budget's own currency (constitution VI).

Differences from `docs/diagrams/class-diagram.md` are marked **Δ** and are applied to the
diagrams in this pull request. Each entity heading gives, in brackets, the class name that
`tasks.md` cites as `Entity.field` where it differs from the heading.

## Enumerations

| Name | Values |
|---|---|
| `BudgetPeriod` | `WEEKLY`, `MONTHLY`, `QUARTERLY`, `YEARLY`, `CUSTOM` |
| `WeekStart` | `MONDAY` … `SUNDAY` |
| `BudgetState` **Δ** | `running`, `upcoming` (a custom range before its start), `ended` (a custom range after its end); derived, never stored |
| `Pace` **Δ** | `on`, `ahead`, `under`; derived, never stored |

001's `Currency` (`CRC`, `USD`) and `Flow` are reused. Only `expense` and `refund` flows count
toward a budget.

## Table `Reference` (changed)

### Budget — `SK = BUDGET#<id>`

| Field | Type | Rule |
|---|---|---|
| `id` | string | ULID |
| `name` | string | 1–40 characters, trimmed |
| `nameKey` **Δ** | string | `name` trimmed and lower-cased (`es` locale); unique among the user's budgets (FR-001, Clarification 5) |
| `currency` **Δ** | `Currency` | Set at creation, never changed (FR-010, Clarification 1) |
| `limitMinor` **Δ** | integer ≥ 1 | In `currency`'s minor units (the design's `limitCents` was USD) |
| `period` | `BudgetPeriod` | Can change (FR-017) |
| `startDate`, `endDate` | `yyyy-mm-dd`? | Present only for `CUSTOM`; `endDate ≥ startDate` |
| `categoryIds` | string[] | Built-in or the user's categories, no repeats; may be empty |
| `tagIds` | string[] | The user's tags, no repeats, at most 20; may be empty |
| `countedFrom` **Δ** | `yyyy-mm-dd` | Start of the period last counted by `backfill`; the save path counts only transactions in that period or later (research R4) |
| `createdAt` | ISO string | |
| `version` | integer | Starts at 1; every update and the delete are conditional on it |

**Validation (shared Zod)**:

- `NewBudget {name, currency, limitMinor, period, startDate?, endDate?, categoryIds,
  tagIds}`: name trimmed 1–40; `limitMinor` int ≥ 1; `startDate` and `endDate` required
  exactly when `period = CUSTOM`, and `endDate ≥ startDate`; `tagIds` ≤ 20.
- `BudgetChanges {name?, limitMinor?, period?, startDate?, endDate?, categoryIds?, tagIds?,
  version}`: at least one change; **no `currency`** (an unknown key is refused); the same
  rules applied to the budget as it would be after the change.
- In `BudgetService`: ids exist (built-in or the user's categories; the user's tags), no
  other budget has the same `nameKey`, and on create the user has fewer than 20 budgets
  (Clarification 4).

**Access patterns**: `listBudgets` = query `begins_with BUDGET#` (≤ 20 items), used by the
save path, the Budgets page, and the name and cap checks; `getBudget`; `putBudget`
(create, condition `attribute_not_exists`); `updateBudget` and `deleteBudget` (condition
`version = :expected`).

### User settings [`UserSettings`] — `SK = PROFILE`

| Field | Type | Rule |
|---|---|---|
| `weekStart` | `WeekStart` | Default `MONDAY` when the item is missing |

The design's `timeZone` is not stored **Δ** (spec Assumptions; dates are Costa Rica dates as
in 001). `baseCurrency` is not stored until feature 05.

## Table `Aggregates` (changed)

### Budget period total [`BudgetPeriodTotal`] — `SK = BUDGET#<budgetId>#P#<periodStart>`

| Field | Type | Rule |
|---|---|---|
| `budgetId` | string | |
| `periodStart` | `yyyy-mm-dd` | From `PeriodCalculator.periodStart` (research R5) |
| `spentMinor` **Δ** | integer | Sum of matching `expense` amounts minus matching `refund` amounts; may be below zero |
| `count` | integer | Number of matching transactions |

Written with `ADD` in the same `TransactWriteItems` as each transaction (research R3), and
replaced by `backfill` (research R4). The design's `limitCents` copy is not stored **Δ**:
only the current period is shown, against the budget's `limitMinor`.

### Budget day total — not stored **Δ**

The design's `BUDGET#<id>#D#<date>` items are removed. The details view sums the period's
matching transactions per day when it is opened (research R7).

## Derived records (API responses, not stored)

### Budget progress [`BudgetProgress`]

`{budget, state, periodStart, periodEnd, daysLeft, spentMinor, limitMinor, remainingMinor,
overByMinor, percent, expectedMinor, pace, paceByMinor}` (research R6). `percent` has no
bound either way.

### Burn-down series [`BurndownSeries`]

`{dates, cumulativeSpentMinor, paceMinor, limitMinor}` (research R7); `cumulativeSpentMinor`
has one value per date up to today and is shorter than `dates` until the period ends.

## States

```text
Budget (weekly, monthly, quarterly, yearly):
  created ──(backfill current period)──▶ counting
  counting ──(new period begins)──▶ counting (new period item starts at zero on first match)
  counting ──(period, filters, or week start changed)──▶ recounted (old period items deleted, countedFrom moved)
  counting ──(deleted)──▶ gone (period items deleted after the budget)

Budget (custom range), state derived from today:
  upcoming ──(startDate reached)──▶ running ──(endDate passed)──▶ ended (final figures, listed last)
```

## Relationships

```text
Budget *──* Category (targets; empty = any category, including none)
Budget *──* Tag (targets any of; empty = no tag condition)
Budget 1──* BudgetPeriodTotal (one per period since countedFrom)
BudgetPeriodTotal ── sums the matching Transactions of one period, in the budget's currency
UserSettings.weekStart ── decides every weekly budget's periods
```
