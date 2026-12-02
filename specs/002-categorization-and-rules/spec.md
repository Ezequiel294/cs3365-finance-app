# Feature Specification: Categorization and Rules

**Feature Branch**: `feature/002-categorization-and-rules`

**Created**: 2026-12-01

**Status**: Draft

**Input**: User description: "SPECIFY_FEATURE_DIRECTORY=specs/002-categorization-and-rules Categorization and rules (1-pager 02) @docs/one-pagers/02-categorization-and-rules.md @docs/requirements-changes.md @docs/backlog.md @docs/diagrams/sequences/02-categorization-and-rules.md @docs/personas.md @specs/001-accounts-and-transaction-ingestion/spec.md"

## Scope

This feature lets a user file each transaction under one category and up to 20 tags,
has transactions from known merchants filed automatically, sends everything else to the
review inbox, and turns a correction into a remembered rule for that merchant. It also
provides the list of categories and tags every picker in the product reads, and the
Settings page where the user adds their own.

Where 1-pager 02 and `docs/requirements-changes.md` disagree, the latter wins:

- A transaction has **one category and any number of tags** (up to 20). The 1-pager's
  "spending group" (at most one per transaction) is a tag, so a purchase can belong to more
  than one area.
- There is **no prompt at the time of a charge** (02-S01 removed). A transaction that no
  rule files waits in the review inbox instead, which is where it is "filed later".
- Sixteen **built-in categories** exist for everyone; the user adds their own categories and
  tags on a Settings page (supporting story 02-S02a).
- The **rule editor** (02-S04) and the **view of silently filed transactions** (02-S07) are
  removed. Rules are created only from a correction (02-S05), one per merchant. 02-S04 is in
  `docs/backlog.md` (rank 13).

Stories of 1-pager 02 not in this feature: 02-S01, 02-S04, and 02-S07 (removed in
`docs/requirements-changes.md`). The part of 02-S07 that survives, that a transaction filed
by a rule never asks for a decision, is covered by 02-S03.

This feature builds on feature 001: the transactions it files are the ones 001 records, the
transaction detail view of 001 becomes the place to edit category, tags, and type, and the
review inbox of 001 gains the "To categorize" list.

## Clarifications

### Session 2026-12-01

- Q: When the user answers "Always" for a merchant, should the new rule also file the other transactions from that merchant that are still waiting uncategorized in the review inbox? → A: Yes. Waiting transactions from that merchant are filed by the new rule at once, leave the inbox, and the confirmation says how many were filed; transactions that already have a category keep it.
- Q: Should two branches of the same store, such as "AUTOMERCADO ESCAZU 042" and "AUTOMERCADO CURRIDABAT 11", count as the same merchant for a rule? → A: No. Branches are separate merchants; only letter case, digits, store numbers, punctuation, and padding are ignored.
- Q: How should SC-003 (80% of new transactions from merchants seen before get the right category after 30 corrections) be checked: by a scripted test, or by the product counting it on real use? → A: By a scripted acceptance test; the product stores and shows no accuracy figure.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 02-S02a List and create categories and tags (Priority: P1)

*Supports 02-S02 and 03-S02.* As Ezequiel, I want to see the categories and tags I can use
and add my own so that I can file a purchase, or set a budget, under a name that means
something to me.

**Why this priority**: Every other story here picks from this list. Nothing can be filed
until it exists.

**Independent Test**: Open Settings, see the sixteen built-in categories marked as built in,
add the tag "University" and the category "Hobby cooking", and see both offered in the
category and tag pickers of a transaction.

**Acceptance Scenarios**:

1. **Given** a signed-in user who has added nothing, **When** they open Settings, **Then**
   they see the sixteen built-in categories (Groceries, Eating out, Transport, Fuel,
   Utilities, Phone and internet, Subscriptions, Clothing, Education, Entertainment, Travel,
   Health, Gifts and donations, Bank fees, Income and interest, Other), each marked as built
   in, and an empty list of their own categories and of tags.
2. **Given** the Settings page, **When** the user adds the tag "University", **Then** it
   appears in their tag list and in every tag picker in the product, and a confirmation
   says it was added.
3. **Given** the user already has a tag "University", **When** they add "university" or
   " University ", **Then** it is refused with the message "You already have a tag called
   University." under the field, and what they typed stays in the field.
4. **Given** the Settings page, **When** the user adds a category whose name matches a
   built-in category or one of their own, ignoring case and surrounding spaces, **Then** it
   is refused with a message naming the existing category.
5. **Given** the Settings page, **When** the user submits a name that is empty after
   trimming or longer than 40 characters, **Then** it is refused and the field is marked.
6. **Given** two users, **When** one adds a category or tag, **Then** the other never sees
   it.

---

### User Story 2 - 02-S02 Give a transaction a category and tags (Priority: P1)

As Ezequiel, I want to give a transaction both a category and tags so that I can ask what I
spent on food and what my university living cost me without the two answers competing.

**Why this priority**: The core of the feature. With the catalog and this story, a user can
already file every transaction by hand and get both answers.

**Independent Test**: Open a ₡14,000 supermarket purchase, set category Groceries and tag
University, and see both on the row; then check that the month's colones totals for
Groceries and for University each grew by ₡14,000.

**Acceptance Scenarios**:

1. **Given** an uncategorized transaction, **When** the user opens it and sets category
   Groceries and tag University, **Then** the transaction keeps both, independently, and the
   row shows a Groceries badge and a University badge.
2. **Given** a transaction, **When** the user sets only tags and no category, or only a
   category and no tag, **Then** it is saved that way; a transaction with tags and no
   category is still shown as needing a category.
3. **Given** a transaction with category Groceries and tags University and Hobby, **When**
   the user changes the category to Eating out and removes Hobby, **Then** the transaction
   shows Eating out and University, and every total it counts in moves from the old
   category and tag to the new ones.
4. **Given** the transaction list, **When** any transaction is shown, **Then** its category
   (or "Needs a category" when it has none) and all its tags are visible on its row.
5. **Given** filed transactions, **When** any of them is recorded, filed, refiled, or
   deleted, **Then** the product's total for each category and for each tag, per month and
   per currency, equals the sum of the transactions filed there, leaving out transactions
   that are not counted. These are the totals the dashboard shows (04-S01, 04-S03); a
   category and a tag together is a budget that targets both (03-S02). *(Per
   `docs/requirements-changes.md`.)*
6. **Given** the quick-add form of 01-S03, **When** the user picks a category and tags
   before saving, **Then** the transaction is saved with them as set by hand; **When** the
   category is left on "Choose automatically", **Then** it is filed as in Story 5.
7. **Given** a category or tag ID that does not exist or belongs to another user, **When** it
   is submitted for a transaction, **Then** the change is refused and nothing changes.
8. **Given** a transaction with a category and tags, **When** the user edits it, **Then** they
   can choose another category but not remove it, and they can remove tags down to none.

---

### User Story 3 - 02-S06 Clear the uncategorized transactions in one sitting (Priority: P2)

As Daniela, I want to find the transactions that have not been categorized so that I can
clear them in one sitting instead of hunting for them.

**Why this priority**: Replaces the removed at-the-time prompt (02-S01) as the place every
unfiled transaction waits. Useful as soon as transactions arrive uncategorized.

**Independent Test**: With three uncategorized purchases, open Review from the navigation,
see "To categorize (3)", choose a category in each row without opening it, and see the
count fall to zero and "All caught up" appear.

**Acceptance Scenarios**:

1. **Given** uncategorized transactions exist, **When** the user is on any page, **Then** the
   navigation shows Review with the number waiting, and one tap opens it.
2. **Given** the Review page, **When** it opens, **Then** the "To categorize" list shows one
   row per uncategorized transaction with merchant, date, account, amount, and a category
   picker, and its tab shows how many remain.
3. **Given** a row in the list, **When** the user chooses a category in it, **Then** the
   transaction is filed at once without opening it, the row leaves the list, the tab count
   and navigation count go down by one, and a confirmation says "Filed under {category}."
4. **Given** the last uncategorized transaction is filed and no duplicates or unread emails
   wait, **When** the list empties, **Then** the page shows "All caught up".
5. **Given** a transaction no rule filed, **When** it is recorded by any route, **Then** it is
   left uncategorized and appears in the list, rather than being given a guessed category.
   *(Replaces 02-S01's "dismissing the prompt leaves the transaction unfiled rather than
   guessing, and it can be filed later", per `docs/requirements-changes.md`.)*
6. **Given** a transaction that is not counted as spending or income (a transfer between the
   user's own accounts or a credit card payment), **When** it is recorded uncategorized,
   **Then** it does not appear in the "To categorize" list, and it can still be filed from
   its detail view. *(Per `docs/requirements-changes.md`.)*

---

### User Story 4 - 02-S05 Correct a categorization and have it remembered (Priority: P2)

As Ezequiel, I want to correct a categorization and have that correction remembered so that
I can fix a mistake once rather than every month.

**Why this priority**: Creates the rules that Story 5 applies. Without it every merchant
must be filed by hand every time.

**Independent Test**: Change a Spotify charge to Subscriptions, choose "Always", then record
another Spotify charge and see it filed as Subscriptions without entering the review inbox.

**Acceptance Scenarios**:

1. **Given** a transaction from merchant "Spotify", **When** the user changes its category to
   Subscriptions, **Then** the product asks "Always file Spotify as Subscriptions?" with
   "Always" and "Only this one".
2. **Given** the question is shown, **When** the user chooses "Only this one", **Then** only
   this transaction changes and no rule is created or changed.
3. **Given** the question is shown, **When** the user chooses "Always", **Then** a rule for
   that merchant is saved with the chosen category and the transaction's tags, and every
   later transaction from that merchant is filed by it.
4. **Given** a rule already exists for a merchant, **When** the user corrects a transaction
   from that merchant and chooses "Always", **Then** the rule is updated to the new values,
   and there is still one rule for that merchant.
5. **Given** a transaction filed from the review list, **When** it is filed, **Then** the
   confirmation offers "Always file {merchant} this way", which saves the same rule as
   "Always".
6. **Given** a transaction whose type is wrong, for example the BAC statement row
   `DTR:inversiones_hapi_VT` recorded as a bank transfer sent when it is money sent to the
   user's own broker account, **When** the user changes its type to "Between my own
   accounts", **Then** the transaction stops counting as spending, the same question offers
   to remember the type, and with "Always" later transactions from that merchant arrive as
   transfers.
7. **Given** past transactions from the same merchant that already have a category, **When**
   the user chooses "Always", **Then** they keep their category, and only transactions
   recorded from then on, and those still waiting uncategorized (scenario 9), are filed by
   the rule. *(Replaces "or also to past ones" for filed transactions, per
   `docs/requirements-changes.md`.)*
8. **Given** two merchant texts that differ only in store number (a run of up to 5 digits),
   letter case, punctuation, or padding (for example "AUTOMERCADO ESCAZU 042" and
   "Automercado Escazu 17"), **When** a rule is saved from one, **Then** it also covers the
   other; **and given** a branch of the same store elsewhere ("AUTOMERCADO CURRIDABAT 11"),
   or a bank transfer to a different account ("TEF A : 987654321" and "TEF A : 123456781"),
   **Then** the rule does not cover it, and it waits for its own decision.
9. **Given** four other transactions from "Automercado" waiting uncategorized in the review
   inbox, **When** the user files one as Groceries and chooses "Always", **Then** the four are
   filed by the new rule at once, leave the inbox, the counts go down by five in all, and
   the confirmation says "Filed 4 more from Automercado". *(The count is what remains of
   "applying a correction to past transactions reports how many were changed".)*
10. **Given** a money-out transaction, **When** the user opens its type, **Then** the choices
    are Purchase, SINPE sent, Bank transfer sent, Between my own accounts, and Credit card
    payment; **and given** a money-in transaction, **Then** they are Income, SINPE received,
    Refund, and Between my own accounts. The direction itself cannot be changed.

---

### User Story 5 - 02-S03 Have transactions categorized automatically (Priority: P2)

As Daniela, I want to have my transactions sorted into categories without doing it myself
so that I can see where my week went without filing anything.

**Why this priority**: The payoff of Stories 2 and 4: once merchants are settled, new
transactions file themselves. It needs rules to exist to show its value.

**Independent Test**: With a rule saved from an "AUTOMERCADO ESCAZU" charge, import or enter a purchase at
"AUTOMERCADO ESCAZU 042" and see it filed as Groceries, outside the review inbox, showing
which rule filed it; enter a purchase at an unknown merchant and see it uncategorized in the
review inbox.

**Acceptance Scenarios**:

1. **Given** a rule covers a merchant, **When** a transaction from that merchant is recorded
   by any route (manual entry with "Choose automatically", statement import, or alert email),
   **Then** it receives the rule's category and tags, and does not enter the review inbox.
   A statement row or alert also receives the rule's type if the rule sets one; a manual
   entry keeps the type picked in the form. *(Also 02-S07's "a transaction matched by a rule is filed silently
   and raises no prompt".)*
2. **Given** no rule covers a merchant, **When** a transaction from it is recorded, **Then** it
   is left uncategorized and waits in the review inbox; no fallback category, including
   "Other", is ever assigned automatically.
3. **Given** a transaction whose category the user set by hand, **When** a rule is created or
   changed for its merchant, or a statement row or alert is merged into it, **Then** its
   category, tags, and type stay as the user set them.
4. **Given** the same transaction and the same rules, **When** it is categorized any number
   of times, **Then** the result is the same every time.
5. **Given** a filed transaction, **When** the user opens it, **Then** it says how it was
   filed: by the user, or by the user's rule for that merchant, naming the merchant.
6. **Given** a new user who has saved no rule, **When** their first transactions arrive,
   **Then** every one is left uncategorized and waits in the review inbox: the product ships
   no merchant rules of its own, so every rule is one the user saved.

---

### Edge Cases

- A transaction is deleted (01-S10) while it waits in the review list: it leaves the list and
  the count goes down.
- The user edits a transaction that changed elsewhere since they opened it (for example, a
  statement row was merged into it): the change is applied to its latest version, and only
  if it changes again during the save is the edit refused and the user told to reload. An
  edit of a transaction deleted meanwhile is refused with the same message.
- A transaction has no merchant text (a manual entry with only an amount): it cannot be
  covered by a rule, so it waits in the review inbox, and the "Always" question is not
  offered when it is corrected.
- Banco Nacional statements name no counterparty, so their transfers between own accounts
  arrive as purchases or income (001 edge case); the user corrects their type here (Story 4,
  scenario 6).
- A rule saved with a tag: later transactions get that tag too. A rule saved with no tags
  gives later transactions no tags.
- A user picks "Other": it is an ordinary category; only the user ever assigns it.
- The same merchant appears in both currencies: one rule covers both, and each transaction
  keeps its own currency.
- A rule sets a type on a manual entry: the type the user picked in the form is kept.
- Income: a transaction of money in can be filed (for example under Income and interest) and
  is never counted as spending.

## Requirements *(mandatory)*

### Functional Requirements

**Catalog (02-S02a)**

- **FR-001**: The product MUST offer sixteen built-in categories to every user (Groceries,
  Eating out, Transport, Fuel, Utilities, Phone and internet, Subscriptions, Clothing,
  Education, Entertainment, Travel, Health, Gifts and donations, Bank fees, Income and
  interest, Other). Users MUST NOT be able to change or remove them.
- **FR-002**: Users MUST be able to add their own categories and tags on a Settings page,
  with a name of 1 to 40 characters after trimming.
- **FR-003**: The system MUST refuse a tag whose name matches one of the user's tags, and a
  category whose name matches a built-in category or one of the user's, ignoring case and
  surrounding spaces, with a message naming the existing entry.
- **FR-004**: Every category and tag picker in the product MUST offer the same list: the
  built-in categories, then the user's own, and the user's tags, each sorted by name.
- **FR-005**: "Uncategorized" MUST NOT be a category: it is how a transaction without a
  category is shown.

**Filing (02-S02)**

- **FR-006**: A transaction MUST have at most one category and up to 20 tags, set
  independently; either MAY be set without the other.
- **FR-007**: Users MUST be able to set and change a transaction's category, tags, and type
  from its detail view, which becomes the edit view for these three fields. Once set, a
  category MAY be changed but not removed; tags MAY be removed down to none. The type MUST
  be one of the types of the transaction's direction (Story 4, scenario 10). Amount, date,
  account, direction, and description stay read-only, as in 001.
- **FR-008**: Users MUST be able to choose a category and tags when entering a transaction by
  hand; the category defaults to "Choose automatically".
- **FR-009**: Every transaction row MUST show its category, or "Needs a category" when it has
  none, and all its tags.
- **FR-010**: A change of category, tags, or type MUST move the transaction's amount out of
  every total it counted in and into the ones it now belongs to, at once.
- **FR-011**: The system MUST keep a total per category and per tag, for each month and
  each currency, that stays equal to the sum of the transactions filed there, leaving out
  transactions that are not counted. Showing these totals belongs to the dashboard (04-S01,
  04-S03), and the total for a category and a tag together to a budget (03-S02).
- **FR-012**: The system MUST refuse a category or tag that does not exist or belongs to
  another user.

**Review (02-S06)**

- **FR-013**: Every uncategorized transaction MUST appear in the review inbox's "To
  categorize" list until it has a category, except a transaction that is not counted (a
  transfer between own accounts or a credit card payment).
- **FR-014**: The review inbox MUST be reachable in one step from every page, and the
  navigation MUST show how many items wait in it.
- **FR-015**: Users MUST be able to file a transaction from the list by choosing a category
  in its row, without opening it; the row MUST leave the list and the counts MUST go down
  without a page reload.

**Corrections and rules (02-S05)**

- **FR-016**: After a user changes a transaction's category or type, the product MUST offer
  to remember it for that merchant ("Always" or "Only this one"); filing from the review
  list MUST offer the same.
- **FR-017**: "Always" MUST save one rule per merchant holding the category, the tags, and
  the type if it was changed; saving again for the same merchant MUST replace that rule.
- **FR-018**: A rule MUST apply to transactions recorded after it is saved and, at the moment
  it is saved, to the transactions from that merchant still waiting uncategorized in the
  review inbox, reporting how many of those it filed. Transactions that already have a
  category MUST keep it.
- **FR-019**: Two merchant texts that differ only in letter case, punctuation, padding, or
  store numbers (runs of up to 5 digits) MUST be treated as the same merchant. Any other
  difference, including a branch's place name or a run of 6 or more digits such as an
  account or phone number, MUST make them different merchants.

**Automatic categorization (02-S03)**

- **FR-020**: Every transaction recorded by any route MUST be filed by the rule that covers
  its merchant, unless the user chose its category by hand. Every rule is the user's own;
  the product ships none. A rule's type MUST apply only to statement rows and alerts; a
  manual entry keeps the type the user picked.
- **FR-021**: A transaction no rule covers MUST be left uncategorized; no automatic process
  MAY assign a fallback category.
- **FR-022**: No automatic process (a rule, a new or changed rule, a merge of two sources)
  MAY change a category, tags, or type the user set by hand.
- **FR-023**: Categorization MUST be deterministic: the same transaction and the same rules
  MUST always give the same result.
- **FR-024**: A transaction MUST show how it was filed: by the user, or by the user's rule
  for its merchant.

**Across the feature**

- **FR-025**: Categories, tags, rules, and filings MUST be visible only to the user who owns
  them; built-in categories are shared and read-only.
- **FR-026**: Filing MUST NOT change a transaction's amount or currency, and totals MUST stay
  per currency.

### Key Entities

- **Category**: A name a transaction is filed under. Built in (shared by everyone,
  read-only) or the user's own. A transaction has at most one.
- **Tag**: A name for an area of spending that cuts across categories (for example
  University). Always the user's own. A transaction has up to 20.
- **Rule**: What the user decided for one merchant: a category, tags, and optionally a type.
  At most one per merchant per user, and always the user's own.
- **Transaction (extended)**: Gains a category, tags, how it was filed (by the user, by the
  user's rule, or not yet), and whether it waits for review. Its type
  can now be changed by the user.
- **Merchant**: The normalized form of a transaction's merchant text that rules are keyed by,
  so case, punctuation, padding, and store-number differences of one merchant match the same
  rule. Each branch of a chain whose text names a place is its own merchant, and each account
  or phone number named in a transfer is its own counterparty.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Filing a transaction from the review list takes exactly one interaction (choosing
  its category) and no typing.
- **SC-002**: A user can clear 20 uncategorized transactions from the review list in under 2
  minutes.
- **SC-003**: After 30 user corrections in an account, at least 80% of newly recorded
  transactions from merchants seen before receive the category the user would have chosen.
  It is checked by a scripted acceptance test, not asserted: 30 corrections answered
  "Always" on a recorded set of transactions, then new transactions from those merchants,
  each compared with the category the script expects. The product stores and shows no
  accuracy figure.
- **SC-004**: Categorizing the same transactions with the same rules gives identical results
  on every run (0 differences across repeated imports of the samples).
- **SC-005**: No category, tag, or type the user set by hand is ever changed by an automatic
  process (0 occurrences across the scenario tests).
- **SC-006**: The review count shown in the navigation always equals the number of rows in
  the list (verified after every filing, deletion, and import in the tests).
- **SC-007**: A category, tag, or type change is reflected in the row and in every total
  within 1 second of saving, without a page reload, including the waiting transactions a
  new rule files (up to 100 of one merchant).
- **SC-008**: A user with one account who configures nothing can still file every
  transaction from the built-in categories alone.

## Assumptions

- No merchant rules ship with the product. The design looks up a global rule after the
  user's (02-S03 sequence, class diagram §6) but seeds only categories, so nothing would
  ever match; the plan removes that lookup from both diagrams. Daniela's purchases file
  themselves once she has answered "Always" for each merchant, which 02-S03 permits: a
  category is assigned only "where one can be determined with confidence".
- "Confident" categorization (02-S03) means a rule covers the merchant. The product learns
  only from corrections the user answers with "Always", so SC-003 is reached by a user who
  remembers their recurring merchants; a correction answered "Only this one" teaches it
  nothing, by design. The product makes no
  other guess, as the design states; anything else waits for the user.
- "Similar ones" in 02-S05 means transactions from the same merchant, as normalized by
  FR-019. The 02-S03 sequence's example normalizes "AUTOMERCADO ESCAZU 042" to
  "automercado"; under FR-019 it is "automercado escazu", and the plan corrects the
  example. Rules on amount ranges or accounts belong to 02-S04, which stays in the backlog.
- Without a rule list (02-S04 removed), a wrong rule is fixed by correcting a later
  transaction from that merchant and choosing "Always" again, which replaces the rule.
  Rules cannot be listed, switched off, or deleted in this feature.
- Changing a transaction's type is part of this feature because the 02-S05 sequence diagram
  makes it part of a correction and 001 relies on it for Banco Nacional transfers. The
  "Correcting a transaction" row of `docs/requirements-changes.md` names category, tags, and
  type as the fields this feature makes editable.
- Transactions that are not counted (transfers between own accounts and credit card
  payments) are kept out of the review list (Story 3, scenario 6): they count as neither
  spending nor income, and the BAC sample alone holds 58 transfers. The design sends every
  transaction no rule files to review, so this is recorded in
  `docs/requirements-changes.md` ("Review inbox"), and the plan updates the 02-S03 sequence
  and §6 of the class diagram.
- A category cannot be removed once set (Story 2, scenario 8): 02-S02 asks that it "can be
  changed afterwards", and a filed transaction that became uncategorized again would
  re-enter the review inbox for a decision the user has already made. A wrong category is
  fixed by choosing the right one, or "Other".
- Three limits come from planning and are recorded in `docs/requirements-changes.md`:
  - Store numbers are runs of up to 5 digits (FR-019). Ignoring every digit, as Clarification
    2 put it, would make every BAC bank transfer (`TEF A : <account>`) one merchant, so a
    rule for a payment to one person would file payments to everyone.
  - A transaction has at most 20 tags (FR-006): each tag adds totals that must be written
    together with the transaction.
  - The type is limited to the transaction's direction (FR-007), because the direction
    cannot be edited.
- Renaming and archiving categories and tags stay in the backlog with 02-S04, as the class
  diagram states.
- The week-start setting that the design places on the Settings page serves weekly budgets
  (03-S10) and is built with feature 03, not here.
- The 1-pager's non-functional requirements on prompt latency, prompt cost, prompt
  suppression, and lock-screen privacy are removed with 02-S01 and 02-S07. Prompt cost
  survives as SC-001 for the review list.
- The 1-pager's bulk-correction target (5,000 transactions in 5 seconds) is removed with
  the option to apply a correction to filed past transactions (Story 4, scenario 7), as
  recorded in `docs/requirements-changes.md` ("Correction scope"). Filing the waiting
  transactions of a merchant (Story 4, scenario 9) is bounded by SC-007 instead.
- Three items come from neither the 1-pager nor the design, and each makes a criterion
  testable: SC-002 (20 transactions in under 2 minutes) makes 02-S06's "clear them in one
  sitting" measurable; SC-007 (1 second) bounds 02-S02's totals moving "at once" (FR-010);
  and the edge case of a transaction with no merchant text follows from 02-S05's rule
  "covering similar ones", which needs a merchant to cover.
- Feature 001 is done: accounts, all three ingestion routes, the transaction detail view, and
  the review inbox with its "Possible duplicates" and "Emails not understood" lists exist.
