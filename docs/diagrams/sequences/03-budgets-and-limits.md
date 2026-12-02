# 03 Budgets and Limits — Sequence Diagrams

Module 03 of the [context model](../context.md). A budget targets categories and/or tags,
using the same `CAT#` and `TAG#` items as transactions, and has one currency (`CRC` or
`USD`) set when it is created. A transaction matches a budget when it is in the budget's
currency, its category is in the budget's categories (or the budget has none), and it has
any of the budget's tags (or the budget has none). The period is weekly, monthly,
quarterly, yearly, or a custom range.

Spending is read from **spending slices** in `Aggregates`, not from per-budget totals.
Every transaction write adds to one slice,
`SLICE#<localDate>#<currency>#<categoryId or ->#<tagsetKey>` (`spentMinor`, `count`), in the
same `TransactWriteItems` as the transaction (01 and 02 diagrams): an expense adds its
amount, a refund subtracts it. A slice depends on no budget, so no transaction write reads
budgets, and a new or edited budget, or a new week-start day, is right at once with nothing
to recount. The design's `BUDGET#id#P#<periodStart>` and `BUDGET#id#D#<date>` items are not
stored.

Income, investment transactions, transfers, and card payments write no slice, so they never
count toward a budget. Amounts are integer minor units of the budget's currency and are never
converted.

---

### 03-S02 — Create a budget and see all progress

**Story:** As Ezequiel, I want to set a separate limit for each spending area so that I can
keep my university costs and my hobbies from being measured against one another.

A new budget is one `BUDGET#` item and nothing else. It already shows the spending recorded
in its current period, because the Budgets page sums the matching slices at every read.

```mermaid
sequenceDiagram
    autonumber
    actor U as Ezequiel
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant BS as BudgetService
    participant Ref as Reference
    participant BA as BudgetAnalyticsService
    participant PC as PeriodCalculator
    participant BM as BudgetMatcher
    participant Agg as Aggregates

    U->>UI: Budgets, "New budget" (BudgetDialog): "University", currency USD<br/>(preselected when every account shares one), limit $300, monthly, tag University
    UI->>Web: createBudget(input)
    Web->>API: POST /api/budgets {name, currency, limitMinor, period, categoryIds, tagIds}
    API->>API: Validate NewBudget (Zod)
    API->>BS: create(userId, input)
    BS->>Ref: Query BUDGET# (at most 20 items)
    alt Name taken (same nameKey) or 20 budgets already
        BS-->>UI: 409 "You already have a budget called University." or the 20-budget message
    else Free
        BS->>Ref: Check categoryIds (GLOBAL or user) and tagIds (user) exist
        BS->>Ref: Put BUDGET#id (currency, limitMinor, period, filters, nameKey, createdAt, version 1)<br/>condition attribute_not_exists
        BS-->>UI: 201 budget
    end
    UI-->>U: Dialog closes, toast "Budget created"
    UI->>Web: getProgress()
    Web->>API: GET /api/analytics/budgets
    API->>BA: progress(userId, today)
    BA->>Ref: Query BUDGET#, Get PROFILE (weekStart)
    BA->>PC: Current period of each budget
    BA->>Agg: Query SLICE#from to SLICE#to#~ for the merged ranges (paginated)
    loop Each budget
        BA->>BM: matches(slice, budget): currency, category, any shared tag
        BA->>BA: spent = sum of matching slices, remaining, overBy, state
    end
    BA-->>UI: {budgets (over their limit first, ended ranges last), onTrack, over}
    UI-->>U: One BudgetCard per budget on a two-column grid, "3 on track, 1 over"
    Note over UI,Agg: A tag with no budget still has its MONTH# totals,<br/>it just has no limit and no card
```

---

### 03-S10 — Change a budget's period

**Story:** As Keisy, I want to set a budget over a week, a month, or a year so that I can
watch the things that vary weekly apart from the ones only a year makes sense of.

A weekly budget starts each week on the user's chosen week-start day. Changing the period or
the filters only updates the `BUDGET#` item: the next read sums the slices of the new period.

```mermaid
sequenceDiagram
    autonumber
    actor U as Keisy
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant BS as BudgetService
    participant Ref as Reference
    participant BA as BudgetAnalyticsService

    U->>UI: BudgetCard "Groceries", Edit (BudgetDialog): monthly to weekly
    UI->>Web: updateBudget(id, {period WEEKLY, version})
    Web->>API: PATCH /api/budgets/id {period WEEKLY, version}
    API->>API: Validate BudgetChanges (Zod), a currency key is refused
    API->>BS: update(userId, id, changes)
    BS->>Ref: Get BUDGET#id, Query BUDGET# for the name check
    BS->>Ref: Update BUDGET#id (version condition)
    alt Version changed meanwhile
        Ref-->>BS: ConditionalCheckFailed
        BS-->>UI: 409 "This budget changed since you opened it. Reload and try again."
    else Updated
        BS-->>UI: 200 budget, nothing recounted
    end
    UI->>Web: getProgress()
    Web->>API: GET /api/analytics/budgets
    API->>BA: progress(userId, today)
    BA-->>UI: "Groceries" counted over the current week's slices
    Note over BS,BA: A monthly "Rent" and yearly "Clothing" budget<br/>keep running over the same slices
```

**The day the week starts.** It is a setting, not part of a budget, so it is changed on the
Settings page and applies to every weekly budget at once.

```mermaid
sequenceDiagram
    autonumber
    actor U as Keisy
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant StS as SettingsService
    participant Ref as Reference

    U->>UI: More, Settings, "Week starts on": Sunday, Save
    UI->>Web: updateSettings({weekStart SUNDAY})
    Web->>API: PUT /api/settings {weekStart}
    API->>API: Validate SettingsChanges (Zod): weekStart is a day name, no other key
    API->>StS: update(userId, changes)
    StS->>Ref: Put PROFILE (weekStart SUNDAY)
    StS-->>UI: 200 settings
    UI-->>U: Toast "Settings saved"
    Note over StS,Ref: Nothing is rebuilt. The next Budgets read computes<br/>every weekly period from the new day
```

---

### 03-S11 — Proportion used

**Story:** As Keisy, I want to see what proportion of each budget I have used, including
when I have gone past it, so that I can tell at a glance how far over or under I am.

```mermaid
sequenceDiagram
    autonumber
    actor U as Keisy
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant BA as BudgetAnalyticsService
    participant Agg as Aggregates

    U->>UI: Open Budgets
    UI->>Web: getProgress()
    Web->>API: GET /api/analytics/budgets
    API->>BA: progress(userId, today)
    BA->>Agg: Query the SLICE# ranges of the current periods
    loop Each budget
        BA->>BA: spent = sum of matching slices
        BA->>BA: percent = round(spent x 100 / limit), half away from zero, no bound either way
        BA->>BA: remaining = limit - spent, overBy = max(0, spent - limit)
        BA->>BA: expected = round(limit x elapsed days / days in period), days left
        BA->>BA: pace on when within 5% of the limit of expected, else ahead or under
    end
    BA-->>UI: spentMinor, limitMinor, remainingMinor, overByMinor, percent,<br/>expectedMinor, pace, paceByMinor, daysLeft, ordered by percent
    UI-->>U: BudgetCard "Eating out": Meter filled and marked over (▲), pace tick at the expected<br/>amount, and the figures "₡68,000 of ₡45,000 · 151% · ₡23,000 over"
    U->>UI: "Details" on the card (/budgets?open=id)
    UI->>Web: getBurndown(id)
    Web->>API: GET /api/analytics/budgets/id?view=burndown
    API->>BA: burndown(userId, id, today)
    BA->>Agg: Query SLICE# of the budget's current period
    BA->>BA: Keep the matching slices, sum spentMinor per day,<br/>cumulative spent up to today, even pace = limit x day / days in period
    BA-->>UI: BurndownSeries: dates, cumulativeSpentMinor, paceMinor, limitMinor
    UI-->>U: BurndownSection: LineChart with the spent line ending today,<br/>the even-pace line, and the limit line, each labelled
    Note over UI: Over 100% is shown as a number and the amount over,<br/>never only as a full bar or a colour
```

---

### 03-S15 — Delete a budget

**Story:** As Keisy, I want to delete a budget I no longer keep so that I can stop seeing
progress against something I have stopped watching.

A budget owns no other item, so deleting it removes the `BUDGET#` item and nothing else: no
transaction, category, tag, slice, or other budget changes.

```mermaid
sequenceDiagram
    autonumber
    actor U as Keisy
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant BS as BudgetService
    participant Ref as Reference

    U->>UI: BudgetCard "Hobby", Edit, Delete
    UI-->>U: Confirmation "Delete Hobby?" with "Delete budget" and "Cancel"
    U->>UI: Delete budget
    UI->>Web: deleteBudget(id, version)
    Web->>API: DELETE /api/budgets/id?version=n
    API->>BS: delete(userId, id, version)
    BS->>Ref: Delete BUDGET#id (condition version = n)
    alt Budget gone
        BS-->>UI: 404
    else Version changed meanwhile
        BS-->>UI: 409 "This budget changed since you opened it. Reload and try again."
    else Deleted
        BS-->>UI: 204
        UI-->>U: The card disappears without a reload, toast "Budget deleted"
    end
```
