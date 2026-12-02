# Data Model: Budgets and Limits

**Feature**: `specs/003-budgets-and-limits/spec.md` | **Date**: 2026-12-01

This feature adds budget and settings items to `Reference` and spending slices to `Aggregates`,
on top of the records of features 001 and 002
([001 data model](../001-accounts-and-transaction-ingestion/data-model.md),
[002 data model](../002-categorization-and-rules/data-model.md)). Keys are built only by
`api/src/repositories/keys.ts`; every item a user owns has `PK = USER#<userId>`. Money is
integer minor units in the transaction's or budget's own currency (constitution VI).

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
| `createdAt` **Δ** | ISO string | |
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
Budgets page and the name and cap checks; `getBudget`; `putBudget`
(create, condition `attribute_not_exists`); `updateBudget` and `deleteBudget` (condition
`version = :expected`).

### User settings [`UserSettings`] — `SK = PROFILE`

| Field | Type | Rule |
|---|---|---|
| `weekStart` | `WeekStart` | Default `MONDAY` when the item is missing |

The design's `timeZone` is not stored **Δ** (spec Assumptions; dates are Costa Rica dates as
in 001). `baseCurrency` is not stored until feature 05.

## Table `Aggregates` (changed)

### Spending slice [`SpendingSlice`] **Δ** — `SK = SLICE#<localDate>#<currency>#<categoryId or ->#<tagsetKey>`

| Field | Type | Rule |
|---|---|---|
| `localDate` | `yyyy-mm-dd` | The transaction's Costa Rica date |
| `currency` | `Currency` | The transaction's currency; never converted |
| `categoryId` | string? | Absent for uncategorized spending (key part `-`) |
| `tagIds` | string[] | Sorted; the transaction's tags |
| `tagsetKey` | string | First 16 characters of the base64url SHA-256 of the sorted tag ids joined by `,`; `-` when there are none |
| `spentMinor` | integer | Sum of `expense` amounts minus `refund` amounts of the transactions in the slice; may be below zero |
| `count` | integer | Number of those transactions |

Written with `ADD` in the same `TransactWriteItems` as each transaction (research R3); only
`expense` and `refund` flows write a slice. Items that fall to zero are left in place.
Budgets read them by date range (research R6, R7); they depend on no budget, so creating,
editing, or deleting a budget, or changing the week-start day, writes none.

### Budget period and day totals — not stored **Δ**

The design's `BudgetPeriodTotal` (`BUDGET#<id>#P#<periodStart>`) and `BudgetDayTotal`
(`BUDGET#<id>#D#<date>`) items are replaced by spending slices (research R3).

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
Budget: created ──(edited)──▶ edited ──(deleted)──▶ gone; its spending is read from slices at each read

Budget (custom range), state derived from today:
  upcoming ──(startDate reached)──▶ running ──(endDate passed)──▶ ended (final figures, listed last)
```

## Relationships

```text
Budget *──* Category (targets; empty = any category, including none)
Budget *──* Tag (targets any of; empty = no tag condition)
SpendingSlice ── sums the spending Transactions of one day × currency × category × tag set
Budget spending ── sum of the matching SpendingSlices in its current period (read, not stored)
UserSettings.weekStart ── decides every weekly budget's periods
```
