# Feature Specification: Budgets and Limits

**Feature Branch**: `feature/003-budgets-and-limits`

**Created**: 2026-12-01

**Status**: Draft

**Input**: User description: "SPECIFY_FEATURE_DIRECTORY=specs/003-budgets-and-limits Budgets and limits (1-pager 03) @docs/one-pagers/03-budgets-and-limits.md @docs/requirements-changes.md @docs/backlog.md @docs/diagrams/sequences/03-budgets-and-limits.md @docs/personas.md @specs/001-accounts-and-transaction-ingestion/spec.md @specs/002-categorization-and-rules/spec.md"

## Scope

This feature lets a user set a spending limit, a budget, for any area of their spending
(categories, tags, or both), over a week, a month, a quarter, a year, or a date range of
their choosing, and see on one page how much of each budget they have used, as a
percentage that keeps counting past 100%. It also adds the "Week starts on" setting that
weekly budgets follow, and lets a user delete a budget they no longer keep.

Where 1-pager 03 and `docs/requirements-changes.md` disagree, the latter wins:

- A budget targets **categories and/or tags**, not a "spending group". A transaction counts
  in a budget when its category is one of the budget's categories (or the budget names
  none) and it has any of the budget's tags (or the budget names none). A budget that names
  neither counts all spending.
- A budget's period is a **week, month, quarter, year, or custom date range** (the 1-pager
  has week, month, or year).
- Weeks start on the day the user chooses in **Settings** (Monday unless changed), not on
  each budget's own start date.
- **Totals and budgets are kept per currency**: each budget has one currency, colones or
  dollars, and counts only spending in that currency; nothing is converted to compare it
  with a limit.
- **Warnings are removed** (03-S01): delivering them needs push notifications, which are
  not part of the design.

Stories of 1-pager 03 not in this feature: 03-S01 (warnings), 03-S03 and 03-S04
(safe-to-spend and runway, which depend on account balances), 03-S06 (commitments), 03-S12
(year-end saving figure), and 03-S05 with its replacements 03-S07 to 03-S09 (shared
household budgets), all removed in `docs/requirements-changes.md`. 03-S15 (delete a budget)
is a backlog feature change on 03-S02 and is included. 03-S13 (in-app budget warning) is a
story removed from the design and stays in `docs/backlog.md` (rank 12, release 2).

This feature builds on features 001 and 002: the spending it counts is the transactions 001
records, filed under the categories and tags of 002, and the Settings page of 002 gains the
week-start setting.

## Clarifications

### Session 2026-12-01

- Q: Can a budget's currency be changed after it is created? → A: No. The currency is fixed once the budget is created; to switch, delete the budget and create a new one.
- Q: Where should a custom-range budget appear on the Budgets page once its range has ended? → A: It stays listed with its final figures, after every running budget, and the header's on-track and over counts leave it out.
- Q: How close to an even pace does spending have to be for a budget to read "On pace" instead of ahead or under? → A: Within 5% of the limit either side of the even-pace amount (for a $300 budget, within $15).
- Q: Should there be a maximum number of budgets one user can have? → A: Up to 20 budgets per user; creating a 21st is refused with a message saying the limit is 20.
- Q: Can two of a user's budgets have the same name? → A: No. A name that matches another of the user's budgets, ignoring case and surrounding spaces, is refused with a message naming the existing budget.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 03-S02 Set a separate limit for each spending area (Priority: P1)

As Ezequiel, I want to set a separate limit for each spending group so that I can keep my
university costs and my hobbies from being measured against one another. *(Per
`docs/requirements-changes.md`, a "spending group" is a set of categories and/or tags.)*

**Why this priority**: The smallest complete budget: one limit over one area of spending,
with its progress on one page. Every other story here changes how that budget is counted or
shown.

**Independent Test**: With transactions tagged University and Hobby this month, create a
monthly "University" budget of $300 on tag University and a monthly "Hobby" budget of $80
on tag Hobby, and see each on the Budgets page with only its own spending counted.

**Acceptance Scenarios**:

1. **Given** a user with the tags University and Hobby, **When** they create a budget
   "University" on tag University, monthly, $300, and a budget "Hobby" on tag Hobby,
   monthly, $80, **Then** each budget keeps its own limit and period, a purchase tagged
   University counts only in "University", and a purchase tagged Hobby counts only in
   "Hobby".
2. **Given** the tag Hobby, which no budget targets, **When** a ₡8,000 purchase tagged
   Hobby is recorded, **Then** the product's colones total for Hobby this month grows by
   ₡8,000, the same total feature 002 keeps (002 Story 2, scenario 5), and the Budgets page
   shows no card and no limit for Hobby. *(The total is shown on the dashboard, 04-S01 and
   04-S03.)*
3. **Given** a user with several budgets, **When** they open Budgets, **Then** every budget
   appears on that one page with its progress, budgets over their limit come first, and
   the page header counts how many are on track and how many are over.
4. **Given** this month already has ₡14,000 of purchases tagged University, **When** the
   user creates a monthly University budget in colones, **Then** the new budget already shows
   ₡14,000 spent, without waiting for a new transaction.
5. **Given** a budget on category Groceries and tag University, **When** a purchase filed
   as Groceries with tags University and Hobby is recorded, **Then** it counts in the budget
   once; **and when** a Groceries purchase without the tag University, or an Eating out
   purchase tagged University, is recorded, **Then** it does not count.
6. **Given** a budget that names no category and no tag, **When** any spending is recorded,
   **Then** it counts in that budget, including spending that is still uncategorized.
7. **Given** a budget, **When** a matching transaction is recorded, filed, refiled, has its
   type changed, is merged, or is deleted, **Then** the budget's spent amount changes at
   once to the sum of the matching spending in the period, without a page reload.
8. **Given** a budget, **When** income, a transfer between the user's own accounts, or a
   credit card payment is recorded with matching category or tags, **Then** it does not
   count; **and when** a matching refund is recorded, **Then** it reduces the spent amount.
9. **Given** the budget form, **When** the user submits a name that is empty after trimming
   or longer than 40 characters, a limit that is empty, zero, or negative, or a category or
   tag that does not exist or belongs to another user, **Then** the save is refused, the
   form stays open with what was typed, and the field in error is marked.
10. **Given** an existing budget, **When** the user edits its name, limit, categories, or
    tags, **Then** the change is saved and its progress is recounted from the transactions
    already recorded, while its currency stays as it was created; **and given** the budget
    was changed elsewhere since they opened it, **Then** the save is refused and they are
    told to reload and try again.
11. **Given** a user with no budgets, **When** they open Budgets, **Then** they see "No
    budgets yet", an example of what a budget is, and a "New budget" button.
12. **Given** any budget at any level of spending, **When** a transaction is recorded,
    **Then** the transaction is recorded exactly as it would be with no budget: no budget
    blocks, delays, or changes a transaction.
13. **Given** a budget in colones on tag University, **When** a $40 purchase tagged
    University is recorded, **Then** it does not count in that budget and is not converted;
    it counts only in a dollar budget that matches it. *(Per `docs/requirements-changes.md`,
    "Budget currency".)*
14. **Given** the budget form, **When** it opens for a user whose accounts are all in one
    currency, **Then** that currency is already chosen; otherwise the user chooses colones
    or dollars before saving.
15. **Given** a budget named "Groceries", **When** the user creates or renames another
    budget to "groceries" or " Groceries ", **Then** it is refused with the message "You
    already have a budget called Groceries." under the name, and what they typed stays in
    the field.
16. **Given** a user with 20 budgets, **When** they try to create another, **Then** it is
    refused with a message that the limit is 20 budgets and that deleting one makes room,
    and nothing is created.

---

### User Story 2 - 03-S11 See what proportion of each budget I have used (Priority: P2)

As Keisy, I want to see what proportion of each budget I have used, including when I have
gone past it, so that I can tell at a glance how far over or under I am rather than
comparing two figures myself.

**Why this priority**: Turns Story 1's two figures into the one number Keisy reads. It needs
budgets to exist first.

**Independent Test**: With a monthly "Eating out" budget of ₡45,000 and ₡68,000 of eating
out this month, open Budgets and read "₡68,000 of ₡45,000 · 151% · ₡23,000 over" on its card,
with the bar marked as over the limit.

**Acceptance Scenarios**:

1. **Given** any budget, **When** it is shown on the Budgets page or in its details,
   **Then** the proportion used is stated as a percentage rounded to the nearest whole
   number.
2. **Given** a budget of ₡45,000 with ₡68,000 spent, **When** it is shown, **Then** it reads
   151%, not 100% or a full bar, and the amount over (₡23,000) is shown next to it; the bar
   is marked as over the limit, but the percentage and the amount over are always stated
   in words and numbers, never by the bar or a colour alone.
3. **Given** any budget, **When** its percentage is shown, **Then** the amount spent and the
   limit are shown next to it, with the amount left while under the limit (for example
   "$286 of $300 · 95% · $14 left").
4. **Given** a budget, **When** it is shown, **Then** its card states the period and how many
   days are left in it, and marks where spending would be on an even pace through the
   period, saying whether spending is on pace, ahead of it, or under it; **and given** a $300
   monthly budget on day 15 of a 30-day month (even pace $150), **Then** $160 spent reads "On
   pace" and $170 spent reads "$20 ahead of an even pace".
5. **Given** a budget, **When** the user opens its details, **Then** they see its spending
   day by day through the current period, accumulated, against an even-pace line and the
   limit, so the percentage can be traced to the days the money went.
6. **Given** a budget with nothing spent, **When** it is shown, **Then** it reads 0% and the
   whole limit left; **and given** spending exactly equal to the limit, **Then** it reads
   100% and nothing left.

---

### User Story 3 - 03-S10 Set a budget over a week, a month, or a year (Priority: P2)

As Keisy, I want to set a budget over a week, a month, or a year so that I can watch the
things that vary weekly apart from the ones only a year makes sense of. *(Per
`docs/requirements-changes.md`, a quarter or a custom date range can also be chosen.)*

**Why this priority**: Gives Keisy her three rhythms at once. Story 1 is already useful with
monthly budgets alone.

**Independent Test**: Create a weekly "Groceries" budget, a monthly "Rent" budget, and a
yearly "Clothing" budget, record purchases matching each, and see each count against its
own period; then change "Groceries" to monthly and see it recounted.

**Acceptance Scenarios**:

1. **Given** the budget form, **When** the user creates a budget, **Then** they choose its
   period: week, month, quarter, year, or a custom range with a start and an end date.
2. **Given** a monthly "Groceries" budget, **When** the user changes it to weekly, **Then**
   the change is saved and its progress is recounted for the current week from the
   transactions already recorded.
3. **Given** a weekly "Groceries" budget, a monthly "Everything" budget with no category and
   no tag, and a yearly "Clothing" budget, **When** a Groceries purchase is recorded,
   **Then** it counts in both "Groceries" and "Everything" at the same time, and "Clothing"
   is unchanged.
4. **Given** weeks start on Monday, **When** purchases are recorded on Monday 30 November
   2026 and Wednesday 2 December 2026, **Then** both count in the same week of a weekly
   budget (30 November to 6 December), even though the week crosses the month boundary.
   *(Replaces "counts its periods from its own start date", per
   `docs/requirements-changes.md`.)*
5. **Given** the Settings page, **When** the user sets "Week starts on" to Sunday and saves,
   **Then** every weekly budget is recounted for weeks running Sunday to Saturday, and a
   confirmation says the settings were saved; monthly, quarterly, yearly, and custom
   budgets are unchanged.
6. **Given** a quarterly budget, **When** it is shown, **Then** its period is the calendar
   quarter containing today (January to March, April to June, July to September, or
   October to December); **and given** a monthly or yearly budget, **Then** its period is
   the calendar month or year containing today.
7. **Given** a custom range from 1 August to 15 December, **When** it is shown on 1 December,
   **Then** it counts the matching spending from 1 August to 15 December and states the
   range and the days left; **and when** the user enters an end date before the start date,
   **Then** the save is refused and the dates are marked.
8. **Given** a custom range that has ended or not yet started, **When** it is shown, **Then**
   it states that it ended (with its final figures) or when it starts (with nothing spent);
   an ended range is listed after every running budget, even when it went over its limit,
   and is left out of the header's on-track and over counts.

---

### User Story 4 - 03-S15 Delete a budget (Priority: P3)

*Backlog feature change on 03-S02.* As Keisy, I want to delete a budget I no longer keep so
that I can stop seeing progress against something I have stopped watching.

**Why this priority**: Without it, a budget created by mistake stays on the page forever. It
is small and needs only Story 1.

**Independent Test**: Delete a budget after confirming, and see it gone from the Budgets page
while every transaction, category, tag, and other budget stays as it was.

**Acceptance Scenarios**:

1. **Given** a budget, **When** the user chooses Delete, **Then** a confirmation names the
   budget before anything is deleted; **and when** they confirm, **Then** the budget and its
   progress no longer appear, without a page reload.
2. **Given** a deleted budget, **When** the user looks at their transactions, categories,
   tags, and other budgets, **Then** none of them changed.
3. **Given** the budget was changed elsewhere since the user opened it, **When** they confirm
   the deletion, **Then** the deletion is refused and they are told to reload and try again.

---

### Edge Cases

- A transaction matches several budgets: it counts in each of them in full.
- A transaction has two of a budget's tags: it counts in that budget once.
- Refunds in a period exceed its purchases (a refund for something bought in an earlier
  period): the spent amount and the percentage are shown below zero, and the amount left is
  more than the limit.
- A transaction's date decides its period, using the Costa Rica local date, so a purchase at
  23:30 on the last day of a month counts in that month.
- A transaction is deleted, refiled, or changed to a type that does not count: it leaves
  every budget it counted in at once.
- A week runs across the end of a year: it is one week, counted in full in every weekly
  budget.
- A budget's limit is changed partway through a period: the current period is compared with
  the new limit from then on.
- A transaction in a currency other than a budget's: it does not count in that budget and is
  never converted. Spending in both currencies on one area needs two budgets, one in each.
- A user with one account and one currency who configures nothing: they can create a budget
  with no category and no tag that counts all their spending.

## Requirements *(mandatory)*

### Functional Requirements

**Budgets (03-S02)**

- **FR-001**: Users MUST be able to create a budget with a name (1 to 40 characters after
  trimming), a currency (CRC or USD), a positive limit in whole minor units of that currency,
  a period, and zero or more categories and zero or more tags from their own catalog. A user
  MUST NOT give two budgets the same name, ignoring case and surrounding spaces; a matching
  name MUST be refused with a message naming the existing budget. A user MUST have at most
  20 budgets, ended custom ranges included; creating a 21st MUST be refused with a message
  that the limit is 20 and that deleting a budget makes room.
- **FR-002**: A transaction MUST count in a budget when it counts as spending, it is in the
  budget's currency, its date falls
  in the budget's current period, its category is one of the budget's categories (or the
  budget names none), and it has at least one of the budget's tags (or the budget names
  none). It MUST count at most once per budget.
- **FR-003**: Purchases, SINPE payments sent, and bank transfers sent MUST add to a budget's
  spent amount; refunds MUST subtract from it; income, transfers between the user's own
  accounts, credit card payments, and investment transactions MUST NOT count.
- **FR-004**: A budget's spent amount MUST always equal the sum of the matching spending in
  its period. Recording, filing, refiling, changing the type of, merging, or deleting a
  transaction MUST update every budget it matches, or matched, at once.
- **FR-005**: A new or edited budget MUST be counted at once from the transactions already
  recorded in its current period.
- **FR-006**: Users MUST be able to edit a budget's name, limit, period, categories, and tags.
  Its currency MUST NOT change once it is created; a budget in the other currency is a new
  budget. An edit of a budget changed since the user opened it MUST be refused.
- **FR-007**: The system MUST refuse a budget whose categories or tags do not exist or belong
  to another user.
- **FR-008**: The Budgets page MUST show every budget with its progress in one view, budgets
  over their limit first, with a header counting budgets on track and over, and MUST be
  reachable in one step from every page. Custom ranges that have ended MUST come after every
  running budget and MUST NOT be counted in the header.
- **FR-009**: Categories and tags that no budget targets MUST keep their monthly totals per
  currency, as feature 002 keeps them, with no limit compared against them.
- **FR-010**: A budget MUST have one currency. Only spending in that currency MUST count in
  it, and amounts MUST NOT be converted to compare them with the limit. The currency MUST be
  preselected when all the user's accounts are in one currency.
- **FR-011**: No budget MAY block, delay, or change any transaction.

**Proportion used (03-S11)**

- **FR-012**: Wherever a budget appears, it MUST show the percentage used, rounded to the
  nearest whole number, with no upper bound, next to the amount spent and the limit.
- **FR-013**: A budget over its limit MUST show the amount over, and its percentage above
  100%; being over MUST NOT be shown only by a filled bar or a colour.
- **FR-014**: A budget under its limit MUST show the amount left. When refunds make the
  spent amount negative, the spent amount and the percentage MUST be shown as they are,
  below zero.
- **FR-015**: Each budget MUST state its period and the days left in it, and where spending
  would be today on an even pace through the period (the limit times the days elapsed,
  today included, over the days in the period). It MUST read "On pace" when spending is
  within 5% of the limit either side of that amount, and otherwise say by how much it is
  ahead of or under it.
- **FR-016**: Users MUST be able to open a budget's details and see its accumulated spending
  for each day of the current period so far, against an even-pace line and its limit.

**Periods (03-S10)**

- **FR-017**: Users MUST be able to choose a budget's period when creating it and change it
  afterwards: week, calendar month, calendar quarter, calendar year, or a custom range with a
  start date and an end date on or after it.
- **FR-018**: Budgets of different periods MUST be counted at the same time over the same
  transactions, independently of one another; no budget draws from or rolls into another.
- **FR-019**: A weekly budget's weeks MUST start on the user's "Week starts on" day and MUST
  NOT be cut at month or year boundaries.
- **FR-020**: Users MUST be able to set "Week starts on" on the Settings page; it defaults to
  Monday, applies to every weekly budget, and changing it MUST recount every weekly budget.
- **FR-021**: Changing a budget's period MUST recount it for the new period from the
  transactions already recorded.
- **FR-022**: A custom range that has ended MUST stay on the Budgets page until deleted,
  showing its final figures and saying it ended; one not yet started MUST say when it
  starts.
- **FR-023**: A transaction's period MUST be decided by its Costa Rica local date.

**Deleting (03-S15)**

- **FR-024**: Users MUST be able to delete a budget after a confirmation that names it. Its
  progress MUST disappear with it, without a page reload.
- **FR-025**: Deleting a budget MUST NOT change any transaction, category, tag, or other
  budget.
- **FR-026**: A deletion of a budget changed since the user opened it MUST be refused.

**Across the feature**

- **FR-027**: Budgets and the week-start setting MUST be visible only to the user who owns
  them.
- **FR-028**: Every amount MUST be computed in whole minor units.

### Key Entities

- **Budget**: A spending limit the user keeps. Name, limit, period (week, month, quarter,
  year, or custom range with start and end dates), the categories and tags it targets
  (either may be empty), and its currency (CRC or USD). Always the user's own.
- **Budget progress**: For the current period of one budget: the period's start and end,
  days left, amount spent, limit, amount left or over, percentage used, and the even-pace
  amount for today. Derived from the transactions, never entered.
- **Daily spending of a budget**: The matching spending of each day of a period, from which
  the details view draws its accumulated line.
- **User settings (extended)**: Gains "Week starts on", Monday by default.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: With 20 budgets across weekly, monthly, quarterly, yearly, and custom periods,
  every budget's progress reflects a transaction change within 1 second, with up to 5,000
  transactions in the period.
- **SC-002**: A budget's spent amount equals the sum of its matching spending in the period
  after every recording, filing, refiling, type change, merge, deletion, period change, and
  week-start change in the tests (0 differences).
- **SC-003**: Every budget over its limit is shown with a percentage above 100% and the
  amount over (100% of over-limit cases in the tests); none is shown as over by bar or
  colour alone.
- **SC-004**: A new budget shows the spending already recorded in its current period within
  2 seconds of saving.
- **SC-005**: A user can create a budget, from opening the form to seeing its card, in under
  1 minute, entering only a name, a limit, and a period.
- **SC-006**: A user with one account who configures nothing can create a budget for all
  their spending and see its progress, with no category, tag, or setting created first.
- **SC-007**: Deleting a budget changes no transaction, category, tag, or other budget (0
  changes in the tests).

## Assumptions

- Feature 002 is done: the built-in categories, the user's own categories and tags, the
  Settings page, and per-month, per-currency totals for each category and tag exist.
- Weeks start on the user's chosen day rather than on each budget's own start date, as the
  design places "Week starts on" in Settings. This departs from 03-S10's third criterion
  ("counts its periods from its own start date") and is recorded in
  `docs/requirements-changes.md` ("Weekly periods"); what that criterion protects, weeks not
  cut at month boundaries, is kept (FR-019).
- The design shows a budget's limit in USD ("Limit (USD)" in the class diagram, and a
  budget dialog of "$300"), which contradicts the per-currency rule in
  `docs/requirements-changes.md` and the constitution. FR-010 follows the per-currency rule
  with one currency per budget, recorded in `docs/requirements-changes.md` ("Budget
  currency"); the plan corrects the class diagram, the 03 sequences, and the sequences
  README's "Totals are kept in USD" line.
- "Week starts on" is the only setting this feature adds. The design's Settings page also has
  a time zone, but no story asks for one, and feature 001 dates every transaction in Costa
  Rica time; periods use the same dates (FR-023). The plan removes the time zone from the
  Settings page and the 03-S10 settings sequence.
- Only the current period of each budget is shown. The design keeps earlier periods too
  (up to 11), but no story in this feature shows them; comparing periods is 04-S02, removed
  from scope.
- Days left and the even-pace mark (FR-015) and the details view (FR-016) come from the
  design's Budgets page (`docs/requirements-changes.md`, "Presentation") and the 1-pager's
  "Transparency of derivation" requirement for progress.
- FR-016 is the part of "Transparency of derivation" this feature meets: the details view
  traces a budget's percentage to the days its money went. Opening the transactions behind a
  budget is 04-S04 ("See the transactions behind any figure"), which stays in
  `docs/backlog.md` (rank 5).
- A custom range that has ended or not yet started (US3 scenario 8, FR-022) follows from the
  custom date range of `docs/requirements-changes.md` ("Budget periods"): unlike the other
  periods, it has no current period once today is outside it, so it states which side of
  the range today is on.
- Refusing the deletion of a budget changed since it was opened (US4 scenario 3, FR-026) is
  not in the backlog item for 03-S15. It follows the same rule as editing a budget (03-S10
  sequence: "409, reload the budget") and as deleting a transaction (01-S10).
- The budgets strip on the dashboard is part of 04-S01; it uses the same figures (FR-012 to
  FR-014).
- The 1-pager's non-functional requirements on warning timeliness and restraint, safe-to-spend
  recalculation, sharing isolation, and sharing revocability are removed with their stories.
  "Advisory only" survives as FR-011, "Proportion presentation" as FR-012 and FR-013,
  "Multi-period performance" and the progress part of "Recalculation performance" as SC-001,
  and the progress part of "Transparency of derivation" as FR-016.
- Three items come from neither the 1-pager nor the design and each makes a criterion
  testable: the 40-character name limit (matching feature 002's catalog names), SC-004
  (2 seconds), and SC-005 (under 1 minute).
- No budget warning of any kind is built here: 03-S01's push-delivered warning is removed in
  `docs/requirements-changes.md` ("Prompts and warnings"), and its in-app replacement,
  03-S13, stays in the backlog, as 02-S04 did for feature 002.
