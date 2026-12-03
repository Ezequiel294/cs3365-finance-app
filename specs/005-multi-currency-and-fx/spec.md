# Feature Specification: Multi-Currency and FX

**Feature Branch**: `feature/005-multi-currency-and-fx`

**Created**: 2026-12-02

**Status**: Draft

**Input**: User description: "SPECIFY_FEATURE_DIRECTORY=specs/005-multi-currency-and-fx Multi-currency and FX (1-pager 05) @docs/one-pagers/05-multi-currency-and-fx.md @docs/requirements-changes.md @docs/backlog.md @docs/diagrams/sequences/05-multi-currency-and-roles.md @docs/personas.md @specs/001-accounts-and-transaction-ingestion/spec.md @specs/002-categorization-and-rules/spec.md @specs/003-budgets-and-limits/spec.md @specs/004-dashboard-and-insights/spec.md"

## Scope

This feature makes the product's handling of two currencies, colones and US dollars,
explicit and checkable. Every amount stays in the currency it happened in, wherever it is
shown. Where the transaction list shows a month's figures in both currencies, it adds one
combined estimate in the currency the user chose, converted at the latest official rate of
the Banco Central de Costa Rica (BCCR), and states that rate, its date, and its source next
to it. Statements and alerts
keep the currency they arrive in, row by row.

Where 1-pager 05 and `docs/requirements-changes.md` disagree, the latter wins:

- **Nothing is converted when it is received or spent.** A transaction has no converted
  amount of its own and stores no rate. Totals and budgets are kept per currency (features
  002 to 004).
- **A combined figure is an estimate.** A figure that adds colones and dollars is converted
  at the latest BCCR rate, labeled as an estimate with that rate and its date, and never
  stored. It is not converted at each transaction's own date (the 1-pager's "historical
  stability"), so a past month's estimate moves with the rate.
- **The dashboard and "Money in and out" convert nothing.** They show one currency at a time
  with a switch (feature 004, "Dashboard currency"); this feature does not add a combined
  figure to them.
- **Transfer pairing, account roles, and conversion cost are removed** (05-S03 to 05-S05).
  Statement rows that move money to the holder's own registered accounts are already kept
  out of spending by feature 001 ("Own-account transfers").

Stories of 1-pager 05 not in this feature: 05-S03 (pair the two sides of a transfer), 05-S04
(account roles), and 05-S05 (conversion cost), all removed in `docs/requirements-changes.md`.
05-S03 stays in `docs/backlog.md` (rank 11, release 2). Colones statement exports (01-S11)
stay in the backlog awaiting samples.

This feature builds on features 001 to 004: the transactions and their currencies that 001
records, the per-currency totals of 002, the per-currency budgets of 003, and the
one-currency pages of 004. It changes no stored amount.

## Clarifications

### Session 2026-12-02

- Q: Should the "Combined figures in" setting and its rate line appear on the Settings page for everyone, or only for users who have accounts or transactions in both currencies? → A: Only when the user has accounts in both currencies, or any transaction in the currency none of their accounts uses.
- Q: When the transaction list needs a rate the product doesn't have yet and the BCCR service is slow, how long should the page wait before showing the month without the combined estimate? → A: Up to 2 seconds, then the page is shown without waiting further.
- Q: Should the "Combined figures in" choice also decide which currency the dashboard and "Money in and out" open on? → A: No. The setting affects only combined estimates; the dashboard and "Money in and out" keep feature 004's rule.
- Q: Should the combined estimate appear for a month when the second currency has only transfers between own accounts or card payments, so its spent and money in are both zero? → A: No. It appears only when each currency has a non-zero spent or money in figure for the month.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 05-S01 See every amount in the currency it occurred in (Priority: P1)

As Ezequiel, I want to see every amount in the currency it actually occurred in so that I can
check any figure against my bank statement.

**Why this priority**: The invariant every other figure rests on. A single amount shown in a
currency it did not happen in breaks the only check Ezequiel can make against his statement.
It must hold before any combined figure is added.

**Independent Test**: With a ₡14,000 purchase on "BAC colones", a $12.00 purchase on "BAC
dólares", and a $40.00 manual entry on "BAC colones", open October's transactions and see
"₡14,000", "$12.00", and "$40.00" on their rows, the summary line giving spent per currency,
and no row with a converted amount.

**Acceptance Scenarios**:

1. **Given** a ₡14,000 purchase, **When** it is shown in the transaction list, in its detail
   view, in the review inbox, or in an import result, **Then** it reads "₡14,000" in colones,
   and no dollar amount is shown in its place or beside it.
2. **Given** a recorded transaction, **When** it is filed, refiled, has its type changed, is
   merged with a second source, or the exchange rate changes, **Then** its amount and
   currency stay exactly as recorded, to the minor unit.
3. **Given** a month with colones and dollar transactions, **When** the transaction list
   shows it, **Then** each row shows its amount in its own currency, and the summary line
   gives the count, then spent and money in once per currency (for example "42 transactions ·
   Spent ₡52,300 · $3,314.91 · In $2,018.67"), never adding one currency to the other.
4. **Given** a $40.00 entry recorded by hand on a colones account, **When** it is shown,
   **Then** it reads "$40.00" in dollars, on that account, and counts only in dollar totals
   and dollar budgets.
5. **Given** any figure on the transaction list, the Budgets page, the dashboard, or "Money
   in and out", **When** it is shown, **Then** it is in one named currency and counts only
   amounts recorded in that currency, except the combined estimate of Story 2.
6. **Given** a page that shows a combined estimate (Story 2), **When** it is shown, **Then**
   the per-currency figures it combines are shown first, in full, and the estimate follows
   them; the estimate never replaces or hides an original figure.

---

### User Story 2 - 05-S02 Choose a currency for combined figures and see the rate (Priority: P2)

As Ezequiel, I want to choose a currency for my totals and see which rate produced them so
that I can trust a combined figure enough to use it. *(Per `docs/requirements-changes.md`,
"Currency", a combined figure is an estimate at the latest BCCR rate, labeled with that rate
and its date, and never stored.)*

**Why this priority**: Gives Ezequiel the one number he wants, how much he spent and
received this month in both currencies together, without hiding how it was produced. It
needs Story 1's per-currency figures to exist first.

**Independent Test**: With October's colones spending of ₡52,300, dollar spending of
$3,314.91, and a latest BCCR buy rate of ₡510.95 per dollar dated today, open October's
transactions and read "In colones, both currencies together: Spent ≈ ₡1,746,053" with "Estimate
at ₡510.95 per dollar, BCCR buy rate of Dec 2, 2026."; switch "Combined figures in" to
Dollars in Settings and read "Spent ≈ $3,417.27".

**Acceptance Scenarios**:

1. **Given** a month whose transaction list summary has figures in both currencies, **When**
   it is shown, **Then** a line under the summary gives spent and money in for both
   currencies together, in the currency chosen in Settings, each marked "≈", followed by the
   rate, its date, and its source, for example "In colones, both currencies together: Spent ≈
   ₡1,746,053 · In ≈ ₡1,031,439. Estimate at ₡510.95 per dollar, BCCR buy rate of Dec 2,
   2026."
2. **Given** a user with accounts in both currencies, or with a transaction in the currency
   none of their accounts uses, **When** they open Settings, **Then** it shows "Combined
   figures in" with the choices Colones and Dollars, Colones chosen unless the user changed
   it, the hint "Used only where colones and dollars are added together. Every amount still
   shows in its own currency.", and under it the latest rate with its date and source (for
   example "Latest rate: ₡510.95 per dollar, BCCR buy rate of Dec 2, 2026.").
3. **Given** "Combined figures in" is Colones, **When** the user changes it to Dollars and
   saves, **Then** a confirmation says the settings were saved, and every combined estimate
   is shown in dollars from then on (for example "In dollars, both currencies together:
   Spent ≈ $3,417.27"); no stored amount, total, or budget changes, and the dashboard and
   "Money in and out" still open on the currency feature 004's rule picks. The user can change it
   back at any time.
4. **Given** a combined estimate, **When** it is computed, **Then** the amounts in the other
   currency are converted at the latest rate, added to the amounts already in the chosen
   currency, and the result is rounded half to even once, to the cent for dollars and to the
   whole colón for colones.
5. **Given** the latest rate's date is earlier than today (Costa Rica date), **When** a
   combined estimate is shown, **Then** it states the rate's age, for example "Estimate at
   ₡508.20 per dollar, BCCR buy rate of Nov 28, 2026 (4 days old)."
6. **Given** the latest rate is more than 7 days old, **When** a page would show a combined
   estimate, **Then** no estimate is shown; the line reads "No combined estimate: the latest
   BCCR rate is from {date}, more than 7 days old.", and every per-currency figure is shown
   as usual.
7. **Given** no BCCR rate has ever been obtained, or the rate source cannot be reached and no
   rate of the last 7 days is known, **When** a page would show a combined estimate, **Then**
   it reads "No combined estimate: the BCCR rate couldn't be loaded.", and recording,
   importing, filing, budgets, the dashboard, and every other page work exactly as they do
   with a rate.
8. **Given** a month whose summary has figures in one currency only, or whose second
   currency has only transfers between the user's own accounts or card payments (spent and
   money in both zero, for example "Spent $0.00 · In $0.00"), **When** it is shown, **Then**
   no combined estimate and no rate are shown; the summary line still lists both currencies.
9. **Given** an estimate shown for October, **When** the user opens October again after a
   newer rate has been obtained, **Then** the estimate is recomputed at the newer rate and
   states the newer rate and date; the per-currency figures are unchanged.
10. **Given** a user whose accounts are all in one currency and who has no transaction in
    the other, **When** they open Settings, **Then** neither "Combined figures in" nor the
    rate line is shown; **and when** they later record a transaction in the other currency,
    or add an account in it, **Then** both appear, with Colones chosen, or the choice the
    user made the last time the setting was shown.

---

### User Story 3 - 05-S06 Import a statement and keep its currency (Priority: P3)

As Patricia, I want to import a statement in a currency and have it stay in that currency so
that I can reconcile what I imported against the document I downloaded.

**Why this priority**: Feature 001 already imports statements without converting them; this
story makes the currency rules of each route explicit and tested, including the alert or
entry whose currency differs from its account's. It changes no other story.

**Independent Test**: Import `docs/samples/bac-statement-usd.csv` into "BAC dólares" and
`docs/samples/bn-statement-usd.csv` into "BN dólares", and see every recorded amount in
dollars equal, to the cent, to the amount printed in the file; deliver a BAC alert for card
`1111` reading "Monto: USD 12.00" and see a $12.00 purchase on "BAC colones".

**Acceptance Scenarios**:

1. **Given** a BAC statement export, **When** it is imported, **Then** its currency is taken
   from the currency the statement itself states, and every row is recorded in that currency,
   without asking the user.
2. **Given** a Banco Nacional statement export, which states no currency, **When** it is
   imported, **Then** every row is recorded in the currency of the account it is imported
   into, which the user chose once when registering that account; the import asks for no
   currency. *(Replaces "asked for once per mapping": statement layouts are known in advance,
   per `docs/requirements-changes.md`, "Getting transactions in".)*
3. **Given** the two sample statements, **When** they are imported, **Then** each recorded
   amount equals the amount printed on its row, in the same currency, to the minor unit, and
   the import result's totals are given in that currency.
4. **Given** any import, **When** rows are recorded, **Then** no amount is converted, and no
   converted amount or rate is recorded with any row.
5. **Given** a BAC card alert for card `1111`, held by the colones account "BAC colones",
   that reads "Monto: USD 12.00", **When** it arrives, **Then** a $12.00 purchase is recorded
   on "BAC colones" in dollars, not converted and not refused, and it counts only in dollar
   totals and budgets.
6. **Given** "BAC dólares" already holds a ₡2,000 entry recorded by hand, **When**
   `bac-statement-usd.csv` is imported into it, **Then** its 65 rows are recorded in dollars,
   the import is neither refused nor converted because the account holds colones, and the
   account lists both currencies, each transaction in its own. *(Replaces "an import mixing
   currencies in one file is handled per row": neither supported statement layout carries a
   currency per row, so the mix arises across the transactions of one account, per
   `docs/requirements-changes.md`, "Mixed currencies in one account".)*
7. **Given** a statement that states one currency for the whole file, different from the
   account's, including a currency other than colones or dollars, **When** it is imported,
   **Then** the whole file is refused with the reason (for example "This statement is in USD,
   but the account BAC colones is in CRC."), as in feature 001, because it belongs to another
   account rather than mixing currencies.

---

### Edge Cases

- A user whose accounts and transactions are all in one currency: no combined estimate, no
  rate, and no "Combined figures in" setting appear anywhere, and nothing needs to be set.
- A user whose transactions in the second currency are all deleted, with no account in that
  currency (or whose only account in it has its currency changed while it has no
  transactions): the setting and the rate line are hidden again, and the choice made earlier
  is kept for if they return.
- A month with spending in colones only and money in in dollars only: the summary has figures
  in both currencies, so the estimate is shown, each of its two figures combining whatever
  each currency holds.
- A month whose spending nets below zero in one currency (refunds larger than purchases): the
  per-currency figure is shown below zero, and the estimate adds it as it is.
- Transfers between the user's own accounts and card payments: counted as neither spending
  nor income, so they are in no per-currency figure and in no estimate. A currency whose only
  transactions in the month are of these kinds has spent and money in of zero, so it does not
  make the month show an estimate (Story 2, scenario 8).
- A weekend or holiday with no rate published for that day: the latest earlier rate is used
  and its own date is stated, with its age.
- The BCCR publishes one rate per date: once the day's rate is obtained, every later view
  that day uses it without asking the BCCR again, and an estimate already on screen is not
  updated while open.
- The rate source is slow when the first page of the day needs the new rate: after 2
  seconds the page is shown with the previous rate and its age, or, with none of the last 7
  days, with "No combined estimate: the BCCR rate couldn't be loaded."; a later view uses the
  new rate once it has been obtained.
- The rate source answers with something that is not a rate (an error, an empty series, a
  value that is not a positive number): it is treated as no rate, and the last known rate,
  if 7 days old or less, keeps being used.
- A manual entry in dollars on a colones account, or a dollar alert on a colones card: it
  keeps its dollar amount and is shown on that account in dollars.

## Requirements *(mandatory)*

### Functional Requirements

**Original currency (05-S01)**

- **FR-001**: Every amount MUST be shown in the currency it was recorded in, on every page
  that shows it: the transaction list, the transaction detail view, the review inbox, import
  results, budgets, the dashboard, and "Money in and out".
- **FR-002**: A transaction's amount and currency MUST NOT change after it is recorded, by any
  filing, refiling, type change, merge, or change of rate; a transaction MUST NOT carry a
  converted amount or a rate of its own.
- **FR-003**: A list or summary that holds amounts in both currencies MUST show each currency
  separately and MUST NOT add one to the other, except in the combined estimate (FR-005).
- **FR-004**: A combined estimate MUST be shown after the per-currency figures it combines,
  and MUST NOT replace or hide any of them.

**Combined estimate (05-S02)**

- **FR-005**: When the transaction list's summary for a month has, in each currency, a spent
  or money in figure other than zero, the page MUST show one combined estimate of spent and
  money in, in the currency chosen in Settings, each figure marked "≈". A currency whose
  spent and money in are both zero MUST NOT make the month show an estimate.
- **FR-006**: Users with accounts in both currencies, or with any transaction in the
  currency none of their accounts uses, MUST be able to choose, on the Settings page, the
  currency of combined figures ("Combined figures in": Colones or Dollars), Colones by default, and change it at
  any time. The choice MUST change only how combined estimates are shown, never a stored
  amount, total, or budget, and never the currency the dashboard and "Money in and out" open
  on, which keeps feature 004's rule.
- **FR-007**: Every combined estimate MUST state the rate used (colones per dollar), the date
  of that rate, and its source by name ("BCCR buy rate"), on the same line as the figure.
- **FR-008**: A combined estimate MUST use the latest official BCCR rate the product has
  obtained, MUST be computed when the page is shown, and MUST NOT be stored.
- **FR-009**: A combined estimate MUST convert the other currency's amounts at that rate, add
  them to the amounts already in the chosen currency, and round the result half to even
  once, to the cent for dollars and to the whole colón for colones. Amounts MUST be exact
  decimal values throughout, never binary floating point; the rate MUST be kept to at least 6
  decimal places and used exactly as published, with no rounding of its own.
- **FR-010**: On each day a page needs the rate, the product MUST check the BCCR for that
  day's rate before showing an estimate, and MUST NOT ask again that day once it has it. For
  a day with no published rate, it MUST use the latest earlier rate and state that rate's own
  date.
- **FR-011**: When the latest rate's date is before today's Costa Rica date, the estimate MUST
  state the rate's age in days. When the rate is more than 7 days old, the product MUST NOT
  show a combined estimate and MUST say why, showing per-currency figures only.
- **FR-012**: When the rate source cannot be reached, the product MUST keep using the latest
  rate it obtained while that rate is 7 days old or less, stating its age (FR-011). When no
  rate of the last 7 days is available, it MUST show per-currency figures only and say that
  the rate could not be loaded. The loss of the rate MUST NOT block or delay recording,
  importing, filing, budgets, the dashboard, or any other page. A page that needs a rate it
  has not yet obtained MUST NOT wait more than 2 seconds for it; past that, it MUST be shown
  with the latest rate of the last 7 days, or without the estimate as above.
- **FR-013**: Wherever "Combined figures in" is shown, the Settings page MUST show the latest
  rate with its date and source under it, or say that the rate could not be loaded. Neither
  is shown to a user without accounts or transactions in both currencies.

**Imports keep their currency (05-S06)**

- **FR-014**: A statement's currency MUST be taken from the statement where its layout states
  one (BAC), and otherwise from the account it is imported into (Banco Nacional). The import
  MUST NOT ask the user for a currency.
- **FR-015**: Imported, alert, and manually entered amounts MUST be recorded exactly as they
  appear, in their own currency, with no conversion.
- **FR-016**: Each transaction MUST carry its own currency, so an alert or entry in a currency
  other than its account's MUST be recorded in its own currency on that account, not refused
  and not converted.
- **FR-017**: An account that already holds transactions in the other currency MUST NOT
  cause an import, alert, or entry on it to be refused or converted; each transaction keeps
  its own currency, and the transaction list shows each currency separately.

**Across the feature**

- **FR-018**: The chosen currency for combined figures MUST be visible only to the user who
  set it. The BCCR rate is public data and the same for every user. *(Constitution VII.)*
- **FR-019**: A user with one account and one currency MUST NOT need to set anything for
  any page to work.
- **FR-020**: All text added by this feature MUST be the wording this spec gives, with
  `{braces}` marking values; a date is written as "Dec 2, 2026". *(Per
  `docs/requirements-changes.md`, "Presentation".)*

### Key Entities

- **Exchange rate**: The official BCCR buy rate of colones per US dollar for one date: its
  value, the date it applies to, its source name, and when the product obtained it. Public,
  shared by every user.
- **Combined estimate**: For one month's transaction list: spent and money in for both
  currencies together, in the chosen currency, with the rate, rate date, source, and age used.
  Derived when shown, never stored.
- **User settings (extended)**: Gains "Combined figures in" (Colones or Dollars), Colones by
  default.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: No stored amount or currency is ever changed by a conversion: after every
  recording, import, alert, filing, refiling, type change, merge, and rate change in the
  tests, every transaction's amount and currency equal what was recorded (0 differences).
- **SC-002**: Both sample statements and both sample alerts are recorded with 100% of their
  amounts and currencies identical to the source file, to the minor unit.
- **SC-003**: Every combined estimate shown states its rate, rate date, and source on the same
  line (100% of estimates in the tests), and is never shown without the per-currency figures
  it combines.
- **SC-004**: Every combined estimate equals the exact conversion rounded half to even to the
  cent or the whole colón (0 differences across the tests, including values that fall exactly
  halfway).
- **SC-005**: With the rate unavailable, or older than 7 days, no combined estimate is shown
  (0 occurrences), and every recording, import, filing, budget, and dashboard scenario of
  features 001 to 004 still passes.
- **SC-006**: For a month of 5,000 transactions across two currencies, converting and
  totalling them for the combined estimate completes within 1 second when the rate is
  already obtained, so the estimate adds no more than 1 second to the transaction list; when
  the rate must be obtained, the page never waits more than 2 seconds for it (100% of slow or
  failing rate responses in the tests).
- **SC-007**: A user with one account and one currency sees no combined estimate and sets
  nothing (0 steps added to features 001 to 004 for that user).

## Assumptions

- Features 001 to 004 are done: transactions keep their currency, totals and budgets are kept
  per currency, and the dashboard and "Money in and out" show one currency at a time. Much of
  05-S01 and 05-S06 is already met; their scenarios are written so that it is tested, and
  the work of this feature is the combined estimate, the rate, and the tests.
- The combined estimate appears only in the transaction list's summary line. The
  constitution (VI) allows a figure that combines both currencies "only where it is needed
  (such as net worth)", and it is needed here: 05-S02 asks for a combined total Ezequiel can
  trust, and the transaction list's summary is the one built place that shows a month's
  spent and money in in both currencies, side by side, with nothing to add them. Every other
  place already settles its currency without one: the dashboard and "Money in and out" show
  one currency at a time (`docs/requirements-changes.md`, "Dashboard currency"), and each
  budget has one currency (003). Net worth, the constitution's example, depends on account
  balances (01-S06, 07-S06), which stay in the backlog; when it is built it follows FR-007 to
  FR-012. This placement is a new row in `docs/requirements-changes.md` ("Combined
  estimate").
- The 1-pager's "Historical stability" (each transaction converts at the rate of its own
  date) is replaced by the latest rate, as `docs/requirements-changes.md` ("Currency")
  already states: a past month's estimate changes with the rate and is labeled an estimate.
  The rest of the 1-pager's non-functional requirements map as follows: no implicit
  conversion to FR-002 and SC-001; rate provenance to FR-007 (on the same line, so zero
  interactions rather than one); rate freshness to FR-010 and FR-011; rate availability to
  FR-012 and SC-005; arithmetic precision to FR-009 and SC-004; conversion performance to
  SC-006. Transfer detection safety is removed with 05-S03.
- The 1-pager's "retrieved at least once per business day" becomes a check on each day a
  page needs the rate (FR-010): nothing in the product can run on a schedule, and on a day no
  page needs the rate there is no estimate to keep fresh. Recorded in
  `docs/requirements-changes.md` ("Exchange rate freshness").
- "More than 24 hours old" (rate freshness) is read as a rate whose date is before today's
  Costa Rica date, because the BCCR publishes one rate per date; the 7-day cutoff is counted
  in days from that date.
- The 1-pager's "Rate freshness" and "Rate availability" cannot both hold: one shows a rate
  up to 7 days old with its age, the other drops to original currencies "within one refresh
  cycle" of losing the source. Freshness wins (FR-012): an outage of a day or a weekend
  leaves a rate that is still labeled with its date and age, so dropping the estimate at
  once would remove a checkable figure for no gain; past 7 days the estimate goes, as both
  rules want. What availability protects, that nothing else ever waits on the rate, is kept.
  Recorded in `docs/requirements-changes.md` ("Exchange rate freshness").
- The rate is the BCCR's published reference buy rate (colones per dollar), the one source
  `docs/requirements-changes.md` names. It is the rate a bank pays for dollars changed into
  colones, which is the direction of the personas' own exchanges (Ezequiel moves his dollar
  salary into the colones account behind his card). The Ministerio de Hacienda endpoint in
  the 1-pager's assumptions is not used.
- Colones is the default for combined figures for the reason feature 004 opens its pages in
  colones: the personas who hold both currencies (Ezequiel, Patricia) spend almost everything
  in colones, so converting the smaller dollar part leaves most of the combined figure exact.
  The design's "base currency is USD" (05 sequences) belongs to the per-transaction
  conversion this feature does not adopt. A user who thinks in dollars switches once.
- The design's 05 sequence diagrams and class diagram §9 convert every colones transaction to
  dollars when it is saved, store a dollar amount, a rate, and a rate date on it, show
  "$27.40 at 510.95" under each row, and refuse a save when no rate is available. This
  contradicts the constitution (VI), `docs/requirements-changes.md` ("Currency"), and feature
  001 (no exchange rate on a transaction), and the 1-pager's own "Rate availability". The plan
  corrects the 05 sequences, the 05 rows of the sequences README, and §9 of the class
  diagram: the rate is obtained and cached by date, but used only to compute the combined
  estimate when a page is shown.
- The design also says, of the Transactions page summary in class diagram §2d, "currencies
  are never added together", and gives the Settings page "Week starts on (Monday to Sunday)
  only"; the user settings in §1a and in the sequences README hold the week start only. The
  plan updates all four for the combined estimate (FR-005), "Combined figures in" (FR-006),
  and the rate line (FR-013), keeping the per-currency summary as it is.
- The 1-pager's "asked for once per mapping" (05-S06) becomes the currency taken from the
  statement or the account (Story 3, scenarios 1 and 2): statement layouts are known in
  advance, so there is no mapping to ask in (`docs/requirements-changes.md`, "Getting
  transactions in"). Neither supported statement layout carries a currency per row, so a
  file mixing currencies cannot occur among them; alerts and manual entries carry their own
  currency, which is where a currency differing from its account's arises (Story 3,
  scenarios 5 and 6). The design's row error "unknown currency" (`bank-formats.md` §5, 05-S06
  sequence) cannot be reached by either layout: a statement currency other than colones or
  dollars already differs from every account's and refuses the file (scenario 7).
- Only USD statement samples exist; importing colones statement exports is 01-S11 in the
  backlog, awaiting samples. Colones amounts are covered by the sample alerts and manual
  entry.
- No sample alert is in dollars. The dollar alert of Story 3, scenario 5 is
  `bac-card-alert.eml` with only its amount line changed to "Monto: USD 12.00"; it is a test
  alongside the golden tests on the unchanged samples, not one of them.
- The 1-pager leaves unverified whether the BCCR rate stays available without a commercial
  agreement as usage grows. The plan's research reads the terms of use of the BCCR service
  and records what they permit; the product obtains each date's rate once and shares it
  with every user, so its use does not grow with the number of users.
- One item comes from neither the 1-pager nor the design: the rate shown on the Settings page
  (FR-013), which lets the user see the rate before any page shows an estimate, in the same
  place they choose the currency.
