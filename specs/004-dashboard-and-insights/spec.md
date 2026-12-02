# Feature Specification: Dashboard and Insights

**Feature Branch**: `feature/004-dashboard-and-insights`

**Created**: 2026-12-02

**Status**: Draft

**Input**: User description: "SPECIFY_FEATURE_DIRECTORY=specs/004-dashboard-and-insights Dashboard and insights (1-pager 04) @docs/one-pagers/04-dashboard-and-insights.md @docs/requirements-changes.md @docs/backlog.md @docs/diagrams/sequences/04-dashboard-and-insights.md @docs/personas.md @specs/001-accounts-and-transaction-ingestion/spec.md @specs/002-categorization-and-rules/spec.md @specs/003-budgets-and-limits/spec.md"

## Scope

This feature gives the user one page, the dashboard, that answers on opening it where a
month's money went and how their budgets stand, and a second page, "Money in and out", that
shows income alongside spending month by month. The dashboard's breakdown can be switched
from categories to tags, with each tag's budget limit shown next to its total. Every view
answers one stated question, reads at phone width without any control being operated, and
says what is missing when there is not enough data to answer.

Where 1-pager 04 and `docs/requirements-changes.md` disagree, the latter wins:

- The dashboard opens on the **current month**, or on the latest month with data when the
  current one is empty; last month is one step back (04-S01's "last month").
- A **"spending group" is a tag** (04-S03): the second breakdown is by tag, and a
  transaction with two tags counts in both.
- **Totals are kept per currency.** The pages show one currency at a time, colones or
  dollars, and never add one to the other or convert either. A user with transactions in
  both switches between them; a user with one currency never sees the switch.
- **Every page is specified**: the order of its sections, its headline figures, which chart
  answers which question, its empty and error states, and its wording.

Stories of 1-pager 04 not in this feature: 04-S02 (period comparison), 04-S04 (see the
transactions behind a figure), and 04-S05 (household split by person), all removed in
`docs/requirements-changes.md`. 04-S04 is a story removed from the design and stays in
`docs/backlog.md` (rank 5), as 01-S06, 02-S04, and 03-S13 did for their features.

This feature builds on features 001 to 003: the figures it shows are the transactions 001
records, the per-month, per-currency totals by category and tag that 002 keeps, the review
count of 002, and the budget progress of 003. It adds no new way to change any of them.

## Clarifications

### Session 2026-12-02

- Q: When a user has accounts in both colones and dollars, which currency should the dashboard and "Money in and out" open on? → A: Always colones; a user whose accounts are all in one currency opens on that currency. The choice is not remembered between visits.
- Q: How far back should the dashboard's month picker let the user step? → A: Back to the user's first month with any transaction, and no further.
- Q: In the dashboard's tag view, should spending that has no tag be shown as its own row? → A: No row; a line under the overlap note reads "{amount} of {month}'s spending has no tag."
- Q: In the tag view, should every tag with spending in the month be listed, or only the largest few? → A: The six largest tags, then one line "{n} more tags" with no amount; opening it shows the rest.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 04-S01a Open the dashboard (Priority: P1)

*Supports 04-S01, 04-S03, 04-S06, and 03-S11.* As Daniela, I want to open one page and see
what I spent, where it went, and how my budgets stand so that I can come away with the
answer without operating anything.

**Why this priority**: Every other story here is a section of this page or a page reached
from it. It fixes which month the page opens on, its headline figures, and what it says when
there is nothing to show.

**Independent Test**: With transactions recorded this month, open the dashboard and read
this month's Spent, Money in, Left over, and To review figures without scrolling or
operating any control; step back one month with the month picker and see last month's
figures; sign in as a user with no transactions and see "Nothing to show yet" with its two
actions.

**Acceptance Scenarios**:

1. **Given** the current month has spending or income in the currency shown, **When** the
   user opens the dashboard without choosing a month, **Then** it opens on the current month.
2. **Given** the current month has no spending and no income in the currency shown but an
   earlier month of the last twelve has, **When** the user opens the dashboard without choosing a month, **Then**
   it opens on the latest month that has. *(Replaces "last month" as the opening view, per
   `docs/requirements-changes.md`, "Dashboard month".)*
3. **Given** the dashboard shows a month, **When** the user steps back or forward with the
   month picker, **Then** every figure on the page changes to that month, the month appears
   in the page address so the view can be reopened or bookmarked as it is; no month after
   the current one, and no month before the user's first month with any transaction, can
   be chosen.
4. **Given** a month with data, **When** the dashboard shows it, **Then** it shows, in this
   order: four headline figures (Spent, Money in, Left over, To review), "Where the money
   went" beside "Budgets", then "Last 6 months". *(The page's sections and wording follow
   `docs/requirements-changes.md`, "Presentation".)*
5. **Given** a month in which ₡250,000 came in and ₡180,000 was spent, **When** the dashboard
   shows it, **Then** Spent reads ₡180,000, Money in ₡250,000, and Left over +₡70,000; **and
   given** more was spent than came in, **Then** Left over is shown with a minus sign, not
   only in a colour.
6. **Given** transactions wait in the review inbox, **When** the dashboard is shown, **Then**
   To review shows the same count as the navigation and opens Review in one step; **and
   given** none wait, **Then** it reads "0" with the caption "All caught up".
7. **Given** a phone screen 360 px wide and 640 px tall, **When** the dashboard opens,
   **Then** the four headline figures and the headline sentence of "Where the money went"
   are on the first screen, readable without scrolling in either direction and without
   operating any control, and no figure is cut off.
8. **Given** a user with no spending and no income in any month, **When** they open the
   dashboard, **Then** the whole page shows "Nothing to show yet" · "Import a statement,
   connect Gmail, or add a transaction to see where your money goes." with the buttons
   "Import a statement" and "Connect Gmail", instead of empty sections or charts drawn at
   zero.
9. **Given** the user chose a month with no spending and no income while other months have
   data, **When** it is shown, **Then** the headline figures read zero and "Where the money
   went" reads "Nothing spent in {month}.", rather than drawing an empty chart.
10. **Given** the page cannot load its figures, **When** the user opens it, **Then** it reads
    "Your figures couldn't be loaded." with a button "Try again", without showing a partial
    or zeroed figure as if it were true; **and while** the figures load, **Then** the page
    shows placeholders in the shape of its sections, with no figure in them.
11. **Given** any dashboard, **When** it is shown, **Then** a footnote names the currency
    shown and says that transfers between the user's own accounts and card payments are not
    counted: "All amounts in colones. Transfers between your own accounts and card payments
    are not counted."
12. **Given** every transaction of the user is in one currency, **When** the dashboard opens,
    **Then** every figure is in that currency and no currency switch is shown.
13. **Given** the user has spending or income in both colones and dollars in the last twelve
    months, **When** the dashboard opens without a chosen currency, **Then** it shows the
    currency all the user's accounts share, or colones when their accounts are in both, with
    a switch "Colones | Dollars"; **and when** the user switches, **Then** every figure on
    the page (headline figures, breakdown, Budgets section, Last 6 months) changes to the
    other currency, and the currency appears in the page address with the month.
14. **Given** the month shown has spending or income in the currency not shown, **When** the page is
    shown, **Then** it says so next to the switch, for example "You also have dollar
    transactions in Oct 2026.", so no figure leaves them out silently.
15. **Given** a $40 purchase and ₡180,000 of colones purchases in a month, **When** the
    colones view is shown, **Then** Spent reads ₡180,000: the $40 is in no colones figure
    and is not converted; it counts in the dollar view only. *(Per
    `docs/requirements-changes.md`, "Dashboard currency".)*

---

### User Story 2 - 04-S01 See where the month's money went (Priority: P1)

As Daniela, I want to see where last month's money went so that I can learn something about
my spending without having recorded any of it. *(Per `docs/requirements-changes.md`, the
dashboard opens on the current month and last month is one step back.)*

**Why this priority**: The question the dashboard exists to answer: *which categories took
the largest share of what I spent?* With Story 1 and this, Daniela gets her one fact.

**Independent Test**: With October's spending filed as Eating out ₡61,200, Groceries
₡40,000, Transport ₡18,000, Other ₡10,800, and ₡50,000 uncategorized, open the dashboard on
October 2026 and read "Eating out took 34% of Oct 2026", the categories ranked by share, and
"Other" and "Uncategorized" as the last two rows.

**Acceptance Scenarios**:

1. **Given** a month's spending across several categories, **When** "Where the money went"
   shows it, **Then** each category is one row with its amount and its share of the month's
   spending as a whole percentage, ranked from the largest share down.
2. **Given** the month has uncategorized spending, **When** the breakdown is shown, **Then**
   "Uncategorized" is its own row with its amount and share, never left out and never added
   into another category, and a line under the headline reads "{share}% of {month} is not
   filed yet. Review {n} transactions", linking to Review.
3. **Given** the month's spending, **When** the breakdown is shown, **Then** a headline
   sentence names the category with the largest share, for example "Eating out took 34% of
   Oct 2026", so the answer is read without operating any control or reading the bars.
4. **Given** "Other" or "Uncategorized" has the largest share, **When** the breakdown is
   shown, **Then** neither is ever the headline; the headline names the largest other
   category, and both are shown last, muted, after the ranked categories.
5. **Given** more than six categories have spending in the month, **When** the breakdown is
   shown, **Then** the six largest are shown as rows and the rest are summed in one line
   "{n} smaller categories · {amount}".
6. **Given** a month's spending, **When** the breakdown is shown, **Then** the rows' amounts
   add up to the month's Spent figure, and each row's figures can also be read as text, not
   only from the length of its bar.
7. **Given** a refund recorded in a category, **When** the breakdown is shown, **Then** it
   reduces that category's amount, as it reduces Spent; income, transfers between the
   user's own accounts, and card payments never appear in the breakdown.

---

### User Story 3 - 04-S03 See spending by tag as well as by category (Priority: P2)

As Ezequiel, I want to see spending broken down by group as well as by category so that I
can find out what my university living actually costs me. *(Per
`docs/requirements-changes.md`, a group is a tag.)*

**Why this priority**: Answers *how much did each of my budgets consume this period?* It
reuses Story 2's section with a second dimension and Story 1's budgets section, so it is
cheap once those exist, and it is only useful to someone who tags.

**Independent Test**: With $286 tagged University this month and a monthly $300 budget on
tag University, switch the dashboard's breakdown from Category to Tag and read "University
$286" with its $300 limit stated and marked on its bar, and the note that tags can add up to
more than the total; see the University budget in the Budgets section at 95%.

**Acceptance Scenarios**:

1. **Given** the dashboard, **When** the user switches "Where the money went" from Category
   to Tag, **Then** the same section, on the same page and for the same month, shows one row
   per tag with spending in that month, ranked by amount, and the choice appears in the page
   address.
2. **Given** a purchase with the tags University and Hobby, **When** the tag view is shown,
   **Then** it counts in both rows, no row shows a share of a whole, and the note "A
   purchase with two tags counts in both, so tags can add up to more than the total." is
   shown; **and given** ₡30,000 of the month's spending has no tag, **Then** a line under
   the note reads "₡30,000 of Oct 2026's spending has no tag." and no "No tag" row is
   shown.
3. **Given** nine tags have spending in the month, **When** the tag view is shown, **Then**
   the six largest are rows and one line reads "3 more tags", with no amount, because
   their amounts can overlap; **and when** the user opens that line, **Then** the other
   three tags are shown as rows in the same ranking, on the same page.
4. **Given** a monthly budget in the currency shown that targets only the tag University,
   with a limit of $300, **When** the tag view is shown, **Then** the University row states
   its amount and the $300 limit in text and marks the limit on its bar; **and given** a tag
   no such budget targets, **Then** its row shows no limit. *(Narrows "where one is set",
   per `docs/requirements-changes.md`, "Tag limits on the dashboard".)*
5. **Given** the user has budgets in the currency shown, **When** the dashboard is shown,
   **Then** the Budgets section shows the four of them with the highest percentage used, each with its name, the
   amount spent, the limit, and the percentage as 003 shows them (151% and the amount over
   when over), and a link "All budgets" to the Budgets page.
6. **Given** the user has no budgets, **When** the dashboard is shown, **Then** the Budgets
   section reads "No budgets yet" · "Set a limit for a category or a tag to see it here."
   with a button "Create a budget"; **and given** budgets exist only in the other currency,
   **Then** it reads "No budgets in {currency}" with the link "All budgets".
7. **Given** the dashboard is showing an earlier month, **When** the Budgets section is
   shown, **Then** it shows each budget's current period, as on the Budgets page, under the
   caption "Each budget shows its current period.", rather than presenting it as that
   month's figures.

---

### User Story 4 - 04-S06 See money in alongside spending over time (Priority: P2)

As Andrés, I want to see my income alongside my spending over time so that I can see how
lumpy months actually compare against what I spent in them.

**Why this priority**: Answers *when did money arrive, and how did spending track it?*
Andrés has no monthly figure to budget against, so this is the view that serves him. It
needs only the monthly totals Story 1 already reads.

**Independent Test**: With income of $2,400 in August, nothing in September, and $1,900 in
October, and spending each month, open "Money in and out" and see a column for each month in
both series, September's income printed as "$0" on the baseline, the three totals with the
range "Aug 2026 – Oct 2026", and the month table.

**Acceptance Scenarios**:

1. **Given** the dashboard, **When** the user chooses the tab "Money in and out", **Then**
   the page shows money in and spending for each month from the first month with data to
   the current month, up to twelve months, with the tabs "Spending" and "Money in and out"
   to move between the two pages. It shows the same currency as the dashboard, with the
   same switch and default.
2. **Given** the months shown, **When** the chart is drawn, **Then** money in and spending
   are two series told apart by their labels and their position in each month, not by
   colour alone, under the title "Money in and spending by month".
3. **Given** a month with spending and no income, **When** it is shown, **Then** its income
   is printed as zero on the baseline, not left as a gap.
4. **Given** the months shown, **When** the page is shown, **Then** three headline figures
   give Money in, Spent, and Left over for those months with the range as caption, and a
   table lists each month's Money in, Spent, and Left over, newest first.
5. **Given** months before the user's first data, **When** the page is shown, **Then** they
   are not drawn and not listed.
6. **Given** fewer than three months of data, **When** the page is shown, **Then** no chart
   is drawn, the totals and the table are still shown, and it says "Trends appear after
   three months of data. You have {n} so far."
7. **Given** the dashboard shows a month, **When** "Last 6 months" is shown, **Then** it
   draws money in and spending for the six months ending with that month, leaving out months
   before the first data, with a link "See 12 months" to "Money in and out"; **and given**
   fewer than three months of data, **Then** it shows the same "Trends appear…" message
   instead of a chart.
8. **Given** a user with no data at all, **When** they open "Money in and out", **Then** it
   shows "Nothing to show yet" with the same actions as the dashboard.
9. **Given** any "Money in and out" page, **When** it is shown, **Then** it has the same
   footnote as the dashboard, naming the currency shown and saying that transfers between
   the user's own accounts and card payments are not counted.

---

### Edge Cases

- A transaction's month is decided by its Costa Rica local date, so a purchase at 23:30 on
  the last day of a month counts in that month (as in 003).
- A category's refunds in a month exceed its purchases: its row shows its amount below zero
  after the ranked categories, with no bar, and it is never the headline. A tag whose
  refunds exceed its purchases is shown the same way in the tag view.
- Every category in the month is "Other" or "Uncategorized": no headline names a category;
  the headline reads "No category stands out in {month}: everything is in Other or not
  filed yet.", followed by the line on how much is not filed yet, and both rows are shown.
- Spending in a month is zero or below while income exists: Spent reads its value, the
  breakdown reads "Nothing spent in {month}.", and no share is computed.
- A transaction is recorded, filed, refiled, merged, deleted, or has its type changed: the
  next time the dashboard or "Money in and out" is opened or its month changed, every figure
  includes the change.
- A tag is targeted by more than one monthly budget of only that tag in the same currency:
  the row states no single limit and no marker is drawn; each budget's progress stays on the
  Budgets page.
- A tag's budget is weekly, quarterly, yearly, or a custom range, or it also targets
  categories or other tags: its limit is not compared with the tag's monthly total.
- A custom-range budget has ended or not yet started: it is left out of the dashboard's
  Budgets section.
- Spending without tags: it counts in the category view and in Spent, and in no tag row;
  the tag view states its amount in one line. When all of a month's spending is tagged, the
  line is not shown.
- A user whose accounts are all in dollars who once entered a colones amount by hand: the
  pages open in dollars and offer the switch, and the colones month says so in the dollar
  view.
- A user whose only spending and income are older than the last twelve months: the
  dashboard opens on the latest month that has any, with the month picker free to step
  forward to the current month.
- A user whose only transactions are transfers between their own accounts or card payments:
  they have no spending and no income, so the whole page shows "Nothing to show yet"
  (FR-007), and the month picker is not offered.
- A user with one account and one currency who configures nothing: the dashboard answers
  from the built-in categories and their transactions alone; no budget, tag, or setting is
  needed.

## Requirements *(mandatory)*

### Functional Requirements

**Dashboard (04-S01a)**

- **FR-001**: The product MUST offer a dashboard reachable in one step from every page,
  showing one month at a time.
- **FR-002**: Without a chosen month, the dashboard MUST open on the current month if it has
  spending or income in the currency shown, otherwise on the latest of the last twelve
  months that has; when none of the twelve has, on the latest earlier month that has.
- **FR-003**: Users MUST be able to step to earlier and later months, never later than the
  current month and never earlier than their first month with any transaction; the chosen month, currency, and breakdown MUST be part of the page address.
- **FR-004**: The dashboard MUST show, in order: Spent, Money in, Left over (money in minus
  spent, signed), and To review (the count the navigation shows, linking to Review); "Where
  the money went" and "Budgets"; then "Last 6 months".
- **FR-005**: Spent MUST be the sum of the month's spending as features 001 to 003 count it:
  purchases, SINPE payments sent, and bank transfers sent, less refunds. Money in MUST be the
  month's money-in transactions that count as income. Transfers between the user's own
  accounts and card payments MUST count as neither, and the page MUST say so.
- **FR-006**: The headline figures and the headline sentence MUST be on the first screen when
  the page opens on a 360 × 640 px phone screen, readable without scrolling or operating any
  control.
- **FR-007**: A user with no spending and no income in any month MUST see one "Nothing to
  show yet" state with the actions to import a statement and connect Gmail, instead of empty
  sections.

**Where the money went (04-S01)**

- **FR-008**: The category breakdown MUST list each category with spending in the month,
  with its amount and its share of the month's spending as a whole percentage, ranked by
  share.
- **FR-009**: Uncategorized spending MUST be its own row, with its amount and share, and
  MUST NOT be omitted or folded into another category. When it exists, a line MUST say what
  share of the month is not filed yet and link to Review.
- **FR-010**: A headline sentence MUST name the category with the largest share, as
  "{category} took {share}% of {month}". "Other" and "Uncategorized" MUST NOT be the
  headline and MUST be shown last, muted.
- **FR-011**: The breakdown MUST show at most six category rows and sum the rest into one
  line stating how many categories it holds and their amount.
- **FR-012**: The amounts of the rows MUST add up to the month's Spent figure.

**By tag, and budgets (04-S03)**

- **FR-013**: Users MUST be able to switch "Where the money went" between Category and Tag
  on the same page, for the same month, without going to another page.
- **FR-014**: The tag breakdown MUST list each tag with spending in the month, ranked by
  amount, counting a transaction in every tag it has, and MUST state that tags can add up to
  more than the total. It MUST NOT present tag amounts as shares of one whole. When some of
  the month's spending has no tag, it MUST state that amount in one line, without a row of
  its own. It MUST show at most six tag rows, then one line "{n} more tags" with no amount,
  which the user can open to see the remaining tags on the same page.
- **FR-015**: A tag targeted by exactly one monthly budget in the same currency that targets
  that tag alone MUST show that budget's limit in text beside its amount and marked on its
  bar.
- **FR-016**: The dashboard's Budgets section MUST show the four running budgets in the
  currency shown with the highest percentage used, with name, amount spent, limit, and percentage as feature 003
  shows them, and a link to the Budgets page; with no budgets it MUST say so and offer to
  create one.
- **FR-017**: The Budgets section MUST show each budget's current period, whatever month the
  dashboard shows, under the caption "Each budget shows its current period."

**Money in and out (04-S06)**

- **FR-018**: The product MUST offer a "Money in and out" page, reached from a tab on the
  dashboard, showing money in and spending per month from the first month with data to the
  current month, up to twelve months.
- **FR-019**: Money in and spending MUST be distinguishable at a glance by label and
  position, not only by colour.
- **FR-020**: A month with no income MUST show income as zero on the baseline, not as a gap.
  Months before the first data MUST NOT be drawn.
- **FR-021**: The page MUST show the totals of money in, spent, and left over for the months
  shown, with the range, and a table of each month's figures, newest first.
- **FR-022**: The dashboard's "Last 6 months" MUST show money in and spending for the six
  months ending with the dashboard's month, with a link to "Money in and out".
- **FR-023**: With fewer than three months of data, neither page MAY draw a trend chart;
  each MUST say that trends appear after three months and how many months exist, and still
  show the totals and the table.

**Across the feature**

- **FR-024**: Every chart's figures MUST also be readable as text (labels, or a table), so
  no value is conveyed by colour, length, or position alone.
- **FR-025**: Every view MUST be legible and fully usable at 360 px wide, with no horizontal
  scrolling and no figure cut off.
- **FR-026**: A view without enough data MUST say what is missing and what would fill it,
  rather than draw an empty or misleading chart.
- **FR-027**: Every page MUST show placeholders in the shape of its sections while its
  figures load, and "Your figures couldn't be loaded." with a "Try again" button when they
  cannot be loaded.
- **FR-027a**: All text on these pages MUST be the wording this spec gives, with
  `{braces}` marking values; a month is written as "Oct 2026".
- **FR-028**: Every figure on these pages MUST be in the one currency shown, colones or
  dollars, and MUST NOT include or convert amounts in the other. The currency MUST be named
  on the page.
- **FR-028a**: A user with spending or income in both currencies in the last twelve months
  MUST be able to switch both pages between them. Without a chosen currency, the pages MUST
  show the only currency with spending or income in the last twelve months when just one
  has any; otherwise the currency all the user's accounts share, or colones when their
  accounts are in both; a currency chosen with the switch MUST NOT be remembered for the next visit. The
  switch MUST NOT be shown to a user with one currency.
- **FR-028b**: When the month shown has spending or income in the currency not shown, the
  page MUST say so. Transfers between the user's own accounts and card payments, which
  count as neither, do not.
- **FR-029**: Every figure MUST be computed in whole minor units and MUST equal the sum of the
  transactions it counts.
- **FR-030**: Every figure MUST be visible only to the user who owns the transactions it
  counts.
- **FR-031**: A month MUST be decided by each transaction's Costa Rica local date.

### Key Entities

- **Month summary**: For one month and one currency: money in, spent, and left over. Derived
  from transactions, never entered.
- **Category share**: For one month and one currency: a category (or "Uncategorized"), its spending, and its
  share of the month's spending.
- **Tag total**: For one month and one currency: a tag, its spending, and the limit of the one monthly budget
  that targets it alone, if any. Tag totals can overlap.
- **Budget progress**: As feature 003 defines it; the dashboard reads it and changes nothing.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The dashboard and "Money in and out" each show their figures within 1.5 seconds
  for a user with 5,000 transactions, on a current mid-range phone.
- **SC-002**: A user opening the dashboard on a 360 × 640 px screen reads the month's
  spending, money in, and the category that took the largest share with zero interactions
  and no scrolling.
- **SC-003**: Every figure on both pages equals the sum of the transactions it counts, after
  every recording, filing, refiling, type change, merge, and deletion in the tests (0
  differences).
- **SC-004**: At 360 px wide, neither page scrolls sideways and no figure is cut off (checked
  for every section and state).
- **SC-005**: No series or state is told apart by colour alone, and all text meets a 4.5:1
  contrast ratio (100% of the pages' text and series).
- **SC-006**: Every view with too little data states what is missing and what would fill it
  (100% of empty and under-three-months states in the tests).
- **SC-007**: No figure on either page combines or converts colones and dollars (0
  occurrences in the tests), and every month shown with spending or income in the other currency
  says so (100% of such months in the tests).

## Assumptions

- Features 001 to 003 are done: transactions with their types, categories and tags with
  per-month, per-currency totals, the review count, and budget progress exist.
- 04-S01a is a supporting story taken from the 04 sequence diagrams: it fixes how 04-S01,
  04-S03, 04-S06, and 03-S11 share one page, as 01-S02a and 02-S02a did for their features.
  The sections that answer no 1-pager criterion on their own (the To review figure, the
  Budgets section, "Last 6 months", the footnotes, and the empty, loading, and error states)
  trace to the "Presentation" row of `docs/requirements-changes.md`, which specifies every
  page's sections, headline figures, states, and wording.
- The design's 04 sequence diagrams and its dashboard wording say "All amounts in USD",
  which contradicts the per-currency rule of `docs/requirements-changes.md` and the
  constitution. The pages show one currency at a time (FR-028 to FR-028b), recorded in
  `docs/requirements-changes.md` ("Dashboard currency"). A combined estimate in dollars was
  not chosen: the constitution keeps a combined figure for where one is needed, such as net
  worth. Both currencies side by side was not chosen: it doubles every figure at 360 px.
  Colones is the default for a user with accounts in both because the personas who hold
  both (Ezequiel, Patricia) spend almost everything in colones. The plan corrects the 04
  sequences, the footnotes of §2d, and §2b rule 6 of the class diagram.
- The 1-pager's "three periods of data" assumption becomes the under-three-months state
  (FR-023). With 04-S02 removed, no period is compared with another; "Last 6 months" and
  "Money in and out" show months side by side without stating a difference.
- Money in counts the money-in transactions features 001 and 002 treat as income (income and
  SINPE payments received); refunds reduce spending instead, as in 003.
- The dashboard opens on the current month (FR-002) per `docs/requirements-changes.md`
  ("Dashboard month"). The same rule for the transaction list belongs to that list, which
  feature 001 built; this feature does not change it.
- The tag limit (FR-015) is shown only where it compares like with like: one monthly budget,
  in the currency shown, that targets the tag alone. The design marks "the limit of each tag
  that has a budget", which would compare a weekly or yearly limit, or the limit of a budget
  that also counts other tags or categories, with a monthly tag total. Recorded in
  `docs/requirements-changes.md` ("Tag limits on the dashboard"); the plan corrects the
  04-S03 sequence and §2d. Every budget, whatever its period and targets, still appears with
  its own progress in the Budgets section and on the Budgets page.
- The dashboard's Budgets section shows current periods (FR-017), because feature 003 shows
  only each budget's current period.
- Two behaviours come from neither the 1-pager nor the design, and each settles a case the
  design leaves open:
  - The dashboard's Budgets section shows running budgets only (FR-016): a custom range that
    has ended or not yet started is left out. Feature 003 already keeps ended ranges out of
    the Budgets page's on-track and over counts (003 FR-008), and an ended range at 140%
    would otherwise sit among the four highest for good.
  - A category whose refunds in a month exceed its purchases is listed after the ranked
    categories with its amount below zero and no bar, and is never the headline: a bar
    cannot have a negative length, and a negative share is not a share of what was spent.
    The rows still add up to Spent (FR-012).
- Figures are read when a page is opened or its month changed; the pages do not update
  while open.
- The 1-pager's unverified assumption that one summary view serves both Daniela and Ezequiel
  is met by one page with a headline answer and a single Category/Tag switch; no further
  controls are added.
- The 1-pager's non-functional requirements map as follows: render latency to SC-001;
  phone-width legibility to FR-025 and SC-004; accessibility to FR-024 and SC-005; honest
  emptiness to FR-026 and SC-006; no silent currency mixing to FR-028 and SC-007.
  Drill-through latency and derivation are removed with 04-S04, which stays in the backlog
  (see Scope).
- The 1.5-second target assumes the figures are read from totals the product already keeps,
  not recomputed from every transaction on each visit.
