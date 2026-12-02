# Feature Specification: Accounts and Transaction Ingestion

**Feature Branch**: `feature/001-accounts-and-transaction-ingestion`

**Created**: 2026-11-30

**Status**: Draft

**Input**: User description: "SPECIFY_FEATURE_DIRECTORY=specs/001-accounts-and-transaction-ingestion Accounts and transaction ingestion (1-pager 01) @docs/one-pagers/01-accounts-and-transaction-ingestion.md @docs/requirements-changes.md @docs/backlog.md @docs/diagrams/sequences/01-accounts-and-ingestion.md @docs/diagrams/bank-formats.md @docs/personas.md"

## Scope

This feature covers every route by which a transaction enters Finance App: an account
registered by hand, transactions typed by hand, bank statement files, and bank card alert
emails forwarded from the user's own Gmail mailbox. It also covers keeping one record per
purchase when the same charge arrives by two routes, noticing when the email route stops
working, and removing a transaction entered by mistake.

Where 1-pager 01 and `docs/requirements-changes.md` disagree, the latter wins:

- There is no direct bank connection. The "connection" of 01-S08 and 01-S09 is the user's
  Gmail mailbox, which forwards the alerts the banks already send.
- Statement files are read by layouts known in advance for each supported bank, so the user
  never maps columns by hand.
- Two banks are supported, BAC Credomatic and Banco Nacional, with one statement export and
  one card alert email each, as specified in `docs/diagrams/bank-formats.md`.
- A charge that arrives as both an alert email and a statement row with the same amount,
  account, and date is merged automatically; only near matches wait for the user.
- Manual entry needs a network connection; offline entry is out of scope.

Stories of 1-pager 01 not in this feature: 01-S01 (split into 01-S07 to 01-S09), 01-S06 and
01-S07 (removed from scope in `docs/requirements-changes.md`). 01-S11 (colones statements) is
in the backlog awaiting samples.

## Clarifications

### Session 2026-12-01

- Q: How many days apart can two transactions with the same amount, currency, and account, from different routes, be and still be proposed as a possible duplicate? → A: Up to 3 days apart.
- Q: Can a user change a transaction's amount, date, account, or description after saving it, within this feature? → A: No. A transaction opens to a detail view with Delete; a typo is fixed by deleting and re-entering, and editing category and tags comes with feature 02.
- Q: How long should the product keep each bank alert email it receives? → A: 30 days, then the email is deleted.
- Q: Can a user have more than one Gmail connection working at the same time? → A: No, one at a time. Connecting again replaces the current connection, whose key stops working; past connections are listed as disconnected.
- Q: What happens when someone who hasn't registered any account tries to add a transaction by hand? → A: They are asked to add an account first, in a short form opened from the entry form; then the entry continues with that account selected.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 01-S02a Register an account (Priority: P1)

*Supports 01-S02 and 01-S08.* As Ezequiel, I want to register each of my bank accounts with
its bank, currency, number, and cards so that statements import into the right account and
card alerts find their account.

**Why this priority**: Every other route needs an account to record transactions against.
Nothing else in this feature can be demonstrated without it.

**Independent Test**: Register the four sample accounts listed in `docs/samples/README.md`
and see each in the account list and in the account picker of the import and manual-entry
forms.

**Acceptance Scenarios**:

1. **Given** a signed-in user with no accounts, **When** they add an account named "BAC
   colones" at BAC, in CRC, with IBAN `CR00010200000123456781` and card ending `1111`,
   **Then** the account appears in the account list and in every account picker, and a
   confirmation says the account was added.
2. **Given** card `1111` is already on "BAC colones", **When** the user adds or edits another
   account with card `1111`, **Then** the save is refused with a message under the cards
   field naming the account that already holds the card, and the form stays open with what
   was typed.
3. **Given** an existing account, **When** the user adds a new card's last four digits to it,
   **Then** the account shows the new card and alerts for that card are routed to it from
   then on.
4. **Given** the account form, **When** the user enters a bank other than BAC or Banco
   Nacional, a currency other than CRC or USD, an IBAN that is not `CR` followed by 20
   digits, or a card that is not exactly 4 digits, **Then** the save is refused and the
   invalid field is marked.
5. **Given** an account that already has transactions, **When** the user tries to change its
   bank or currency, **Then** the change is refused with a message saying why, and its other
   fields (name, IBAN, cards) can still be edited.

---

### User Story 2 - 01-S03 Add a transaction by hand (Priority: P1)

As Daniela, I want to add a transaction by hand in a few seconds so that I can record a cash
payment before I forget it.

**Why this priority**: The baseline story of the product and the smallest complete path:
with one account and this story, a user who configures nothing else can already keep
records.

**Independent Test**: With one registered account, open the quick-add form from any page,
type only an amount, save, and see the transaction in the transaction list on today's date
in the account's currency.

**Acceptance Scenarios**:

1. **Given** a user with one account, **When** they open "Add transaction", type an amount,
   and save without filling any other field, **Then** the transaction is saved as money out
   on that account, dated today, in the account's currency.
2. **Given** the quick-add form is open, **When** it first appears, **Then** the date field
   shows today (Costa Rica local date) and the currency field shows the chosen account's
   currency; changing the account changes the default currency to that account's.
3. **Given** the user is on any page of the app, **When** they open "Add transaction" and
   save, **Then** the form closes on the same page they started from and a confirmation says
   the transaction was saved.
4. **Given** the quick-add form, **When** the amount is empty, zero, or negative, or the date
   is empty, **Then** the save is refused, the form stays open with its values, and the
   field in error is marked.
5. **Given** the save cannot reach the service, **When** the user saves, **Then** nothing is
   recorded, the form stays open with its values, and the user is told they can retry.
6. **Given** a user with no registered account, **When** they open "Add transaction",
   **Then** they are asked to add an account first, the account form opens from there, and
   once it is saved the entry continues with the new account selected and anything already
   typed kept.

---

### User Story 3 - 01-S05 Record incoming money (Priority: P1)

As Andrés, I want to record a payment that has arrived from a client so that I can have
money coming in counted as well as money going out.

**Why this priority**: Without incoming money the records describe only half of what
happened to an account. It reuses Story 2's form, so it is cheap once that exists.

**Independent Test**: Record a USD payment as "Money in" on a USD account with a received
date in the past, and see it in the transaction list marked as money in, in USD, on that
date, and absent from any spending figure.

**Acceptance Scenarios**:

1. **Given** the quick-add form, **When** the user chooses "Money in", an account, and an
   amount, and saves, **Then** the transaction is recorded against that account as income
   and is shown distinctly from spending wherever transactions are listed or totalled.
2. **Given** a CRC account, **When** the user records money in with currency USD, **Then**
   the transaction is stored and shown in USD, the currency it arrived in, with no
   conversion.
3. **Given** a client payment invoiced on 3 November that became available on 7 November,
   **When** the user records it with date 7 November, **Then** the transaction's date is
   7 November.

---

### User Story 4 - 01-S02 Import a statement file (Priority: P1)

As Patricia, I want to import a statement file I downloaded from my bank so that I can use
the product without giving it access to my account.

**Why this priority**: The route that makes the product fully usable without linking
anything (Patricia), and the source of most transactions for every persona.

**Independent Test**: Import `docs/samples/bac-statement-usd.csv` into "BAC dólares" and
`docs/samples/bn-statement-usd.csv` into "BN dólares", with the accounts of
`docs/samples/README.md` registered, and check the results against section 5 of
`docs/diagrams/bank-formats.md`.

**Acceptance Scenarios**:

1. **Given** a BAC or Banco Nacional statement export the user has never imported, **When**
   they choose an account and the file, **Then** the product recognizes the bank's layout
   and reads amount, date, description, and currency without asking the user to map any
   column. *(Replaces "map its columns the first time she uses a given layout",
   per `docs/requirements-changes.md`.)*
2. **Given** a statement from the same bank imported before, **When** the user imports a
   later statement from that bank, **Then** the layout is recognized again automatically,
   with no setup step. *(Replaces "a saved mapping is reused automatically".)*
3. **Given** a file in which some rows cannot be read (unreadable date, both or neither of
   debit and credit, unknown currency), **When** it is imported, **Then** each unreadable row
   is listed with its line number and reason, and every other row is imported.
4. **Given** the four sample accounts are registered, **When** the user imports
   `bac-statement-usd.csv` into "BAC dólares", **Then** 65 transactions are recorded, 58 of
   them as transfers between the user's own accounts (56 out, 2 in), 2 as payments sent, 2
   as SINPE payments sent, 1 as a purchase, 1 as a SINPE payment received, and 1 as income,
   and the summary shows that the out total (61 rows, $2,032.43) and in total (4 rows,
   $1,913.67) match the totals printed by the bank.
5. **Given** the four sample accounts are registered, **When** the user imports
   `bn-statement-usd.csv` into "BN dólares", **Then** 5 transactions are recorded, 2
   purchases totalling $1,304.65 and 3 incomes totalling $1,305.00, and the summary shows
   the totals match the bank's total row.
6. **Given** each selected row listed in section 5 of `docs/diagrams/bank-formats.md`,
   **When** its sample is imported, **Then** the recorded transaction has exactly that row's
   date, bank reference, description, direction, amount, and type.
7. **Given** an import has finished, **When** the user views its result, **Then** they see
   how many rows were imported, how many were transfers between their own accounts, how many
   were merged with an alert already received, how many were already imported, whether the
   totals match the bank's, and the table of unreadable rows.
8. **Given** a statement row that sends money to an account whose IBAN the user registered,
   or that receives money from the account holder's own name, **When** it is imported,
   **Then** it is recorded as a transfer and is counted as neither spending nor income.
9. **Given** a file that is not a BAC or Banco Nacional statement export, a statement from
   a bank other than the chosen account's, a statement in a currency other than the chosen
   account's, or a statement whose columns are not the expected ones, **When** it is
   imported, **Then** the whole file is refused with the specific reason (for example "This
   statement is in USD, but the account BAC colones is in CRC.") and nothing is recorded.
10. **Given** a file that was already imported, **When** the user imports the same file
    again, **Then** the product says it was already imported and links to that import's
    result, and nothing is recorded twice.
11. **Given** a later statement whose period overlaps one already imported, **When** it is
    imported, **Then** rows already imported are skipped and counted as already imported,
    and only the new rows are recorded.
12. **Given** the printed totals do not match the imported rows, **When** the import
    finishes, **Then** the rows are still imported and the summary shows a warning that the
    totals do not match.

---

### User Story 5 - 01-S10 Delete a transaction (Priority: P2)

*Backlog feature change on 01-S03.* As Daniela, I want to delete a transaction I entered by
mistake so that I can keep a typo out of my totals and budgets.

**Why this priority**: Without it, a single typo in Story 2 stays in every figure forever.
Ranked first in the product backlog.

**Independent Test**: Add a transaction by hand, delete it after confirming, and see it gone
from the transaction list without reloading; re-import a statement containing a deleted row
and see it not reappear.

**Acceptance Scenarios**:

1. **Given** a recorded transaction, **When** the user opens its detail view and chooses
   Delete, **Then** a confirmation names its amount, merchant or description, and date before anything is
   deleted.
2. **Given** the user confirms, **When** the deletion completes, **Then** the transaction
   no longer appears in any list or total it counted in, without a page reload.
3. **Given** a deleted transaction that came from an alert email or a statement row,
   **When** the same email or the same row arrives again, **Then** it is not recorded again.
4. **Given** the transaction was changed elsewhere after the user opened it, **When** they
   confirm the deletion, **Then** the deletion is refused and the user is told to reload and
   try again.

---

### User Story 6 - 01-S08 Connect Gmail so bank alerts arrive by themselves (Priority: P2)

As Ezequiel, I want to authorise a connection to an institution that supports one so that I
can have its transactions arrive without my typing them. *(Per
`docs/requirements-changes.md`, the connection is the user's own Gmail mailbox, which
forwards the card alerts that BAC and Banco Nacional send.)*

**Why this priority**: Turns every card purchase into a transaction within minutes with no
typing, which is what keeps records true between statements. It depends on Story 1 (cards
route alerts to accounts) and is not needed for basic use.

**Independent Test**: Connect Gmail, install the provided script with the shown key, and
deliver the two sample alert emails; see a ₡2,000.00 purchase at `FM ESC AVENIDA ESCAZU` on
"BAC colones" and a ₡113.00 purchase at `TRANSPORTES JACO CENTRAL CR` on "BN colones".

**Acceptance Scenarios**:

1. **Given** the user chooses "Connect Gmail", **When** the connection is created, **Then**
   the product shows a connection key exactly once, the script to install in their own Gmail
   account, and numbered setup steps; the product never asks for a Gmail or bank password.
2. **Given** the script is installed with a valid key, **When** it first contacts the
   product, **Then** the connection shows as working and the script starts checking for new
   bank alerts every few minutes.
3. **Given** the key is unknown or revoked, **When** the script contacts the product,
   **Then** it is refused, the script reports that setup failed, and statement import and
   manual entry keep working unchanged.
4. **Given** a working connection, **When** the user revokes it from within the product,
   **Then** the key stops working immediately, no further emails are accepted with it, and
   the connection is listed as disconnected.
5. **Given** the BAC sample alert `bac-card-alert.eml` and an account holding card `1111`,
   **When** it arrives, **Then** a purchase of ₡2,000.00 at `FM ESC AVENIDA ESCAZU` on
   10 November 2026 at 12:18 Costa Rica time is recorded on that account.
6. **Given** the BN sample alert `bn-voucher-digital.eml` and an account holding card
   `2222`, **When** it arrives, **Then** a purchase of ₡113.00 at `TRANSPORTES JACO CENTRAL
   CR` on 31 August 2026 at 10:42 Costa Rica time is recorded on that account.
7. **Given** an email already processed, **When** it is sent again, **Then** no second
   transaction is recorded.
8. **Given** an email from a sender that is not a supported bank's alert address, or one
   whose signature does not verify as coming from that bank, **When** it arrives, **Then** it
   is rejected and no transaction is recorded.
9. **Given** an email from a supported bank that cannot be read (no layout for its subject,
   a required field missing, a transaction type other than purchase or refund, or a card on
   no account), **When** it arrives, **Then** no transaction is recorded and the email
   appears in the review inbox under "Emails not understood" with its reason, for example
   "Card ending 1111 isn't linked to an account".
10. **Given** the product cannot accept an email at the moment, **When** the script sends
    it, **Then** the script tries it again on its next run, so no alert is lost.
11. **Given** the authorisation fails or the user never completes setup, **When** they use
    the account, **Then** statement import and manual entry work exactly as before.
12. **Given** a connection that is waiting, working, or stopped, **When** the user chooses
    "Connect Gmail" again, **Then** the new connection replaces it, the old key stops working
    at once, and the old connection is listed under past connections as disconnected.

---

### User Story 7 - 01-S08c Retry an email that was not understood (Priority: P3)

*Supports 01-S08.* As Ezequiel, I want to retry an alert the product could not read once I
have fixed the cause so that I don't have to type that purchase by hand.

**Why this priority**: The usual cause of an unread alert is a card not yet added to an
account. Without retry, every such purchase must be typed. Useful only once Story 6 exists.

**Independent Test**: Deliver the BAC sample alert with no account holding card `1111`, see
it under "Emails not understood", add card `1111` to "BAC colones", choose Retry, and see
the purchase recorded and the email leave the inbox.

**Acceptance Scenarios**:

1. **Given** an email under "Emails not understood" because its card is on no account,
   **When** the user adds the card to an account and chooses Retry, **Then** the same email
   is processed again, the transaction is recorded, and the email leaves the inbox.
2. **Given** the cause has not been fixed, **When** the user chooses Retry, **Then** the
   email stays in the inbox with its current reason.
3. **Given** an email that is not in the "not understood" state, **When** a retry is
   requested, **Then** the product says there is nothing to retry and records nothing.
4. **Given** an email under "Emails not understood" received more than 30 days ago, **When**
   the user looks for it, **Then** it is no longer stored or listed, and the purchase can
   still be entered by hand or imported from a statement.

---

### User Story 8 - 01-S04 Keep one record per purchase (Priority: P3)

As Ezequiel, I want to be shown transactions that look like duplicates of each other so
that I can keep one record per purchase when the same charge arrives by two routes.

**Why this priority**: Only matters once two routes (Stories 4 and 6) deliver the same
charges; until then there is nothing to match.

**Independent Test**: Receive an alert for a purchase, then import a statement containing
the same purchase on the same date, and see one transaction; then record the same amount on
the same account two days apart, from two routes and see the pair proposed in the review
inbox.

**Acceptance Scenarios**:

1. **Given** a transaction from an alert email, **When** a statement row arrives on the same
   account with the same amount, currency, and date (or the reverse order), **Then** the two
   are merged automatically into one transaction that keeps both sources, and the import
   summary counts it as merged. *(Replaces "nothing is merged without him confirming it" for
   exact matches, per `docs/requirements-changes.md`.)*
2. **Given** two transactions from different routes on the same account with the same amount
   and currency and dates up to 3 days apart, but not an exact match,
   **When** the second is recorded, **Then** it is recorded and the pair is proposed under
   "Possible duplicates" in the review inbox, side by side with amount, currency, date,
   account, and source.
3. **Given** a proposed pair, **When** the user has not decided, **Then** neither transaction
   is merged or removed.
4. **Given** a proposed pair, **When** the user chooses "Same purchase, merge them", **Then**
   one transaction remains, keeping both sources, the richer of each field, and any value the
   user set by hand; the other no longer counts anywhere; and the pair leaves the list.
5. **Given** a proposed pair, **When** the user chooses "Different purchases, keep both",
   **Then** both remain, the pair leaves the list, and that pair is never proposed again.
6. **Given** two rows of the same statement with the same amount and date, **When** the
   statement is imported, **Then** both are recorded as separate transactions and not
   proposed as duplicates.

---

### User Story 9 - 01-S09 Notice when bank emails stop arriving (Priority: P3)

As Ezequiel, I want to be told when a connection has stopped working so that I can notice
before I rely on figures that quietly stopped updating.

**Why this priority**: Protects trust in figures fed by Story 6, but only matters once a
connection exists.

**Independent Test**: With a connection whose script last made contact more than 24 hours
ago, open any page and see the notice with its date; choose Reconnect and see a new key
issued and the old one refused.

**Acceptance Scenarios**:

1. **Given** the Gmail script has not contacted the product for more than 24 hours, **When**
   the user opens any page, **Then** a notice on every page says the connection stopped, with
   the date of the script's last contact (for example "Bank emails stopped arriving on
   Oct 29.").
2. **Given** the script contacts the product on every run even when no new alert exists,
   **When** a week passes with no card purchases, **Then** the connection is not marked as
   stopped.
3. **Given** a stopped connection, **When** the user opens any page that shows transactions
   or totals, **Then** the notice appears on that page, so every figure on it is read
   together with the date the email data stopped. *(The notice is how totals state their
   age, per `docs/requirements-changes.md`.)*
4. **Given** the notice is shown, **When** the user chooses Reconnect in it, **Then** a new
   key and the setup steps are shown, the old key stops working, and the connection waits
   for the script's first contact as in Story 6.

---

### Edge Cases

- A user with no registered account opens "Add transaction" or "Import a statement": they
  are asked to add an account first, the account form opens from there, and once it is saved
  they continue with the new account selected (Story 2, scenario 6).
- A statement file larger than the size limit (1 MiB) or empty is refused before upload with
  a message saying why.
- A statement row has no time of day; its time is left empty and only its date is shown.
- A statement row was saved before an interruption: re-running the import skips it and
  records the rest, so an interrupted import never leaves a transaction recorded twice.
- An import cut off before it finishes may not count the rows it saved towards the account's
  transactions. Until another transaction is recorded on that account (re-running the import
  does not count the skipped rows), its bank and currency can still be changed; this is the
  one exception to FR-004. An import that stops on an error counts the rows it saved.
- An alert for a refund (BAC `DEVOLUCION`) is recorded as a refund, which reduces spending
  rather than adding to it.
- Banco Nacional writes amounts with a decimal comma (`CRC 113,00` is 113 colones); BAC
  writes a decimal point. Both are read as the same amount.
- A transfer description names an account number the user has not registered: it is a
  payment to someone else and counts as spending.
- A Banco Nacional statement names no counterparty, so its transfers between the user's own
  accounts are recorded as purchases or income until the user corrects them.
- Two accounts would share a card: refused (Story 1, scenario 2).
- The connection key is lost after it was shown: the user reconnects to get a new one; the
  old key is never shown again.
- An alert arrives for a card that is later added to an account: it waits under "Emails not
  understood" until retried, for up to 30 days (Story 7).

## Requirements *(mandatory)*

### Functional Requirements

**Accounts (01-S02a)**

- **FR-001**: Users MUST be able to register an account with a name, a bank (BAC Credomatic
  or Banco Nacional), a currency (CRC or USD), an optional IBAN, and the last four digits of
  zero or more cards.
- **FR-002**: The system MUST refuse an IBAN that is not `CR` followed by 20 digits and a card
  that is not exactly 4 digits.
- **FR-003**: The system MUST refuse a card that already belongs to another of the user's
  accounts, naming that account.
- **FR-004**: Users MUST be able to edit an account, including adding or removing cards,
  under the same checks. An account's bank and currency MUST NOT change once it has
  transactions, except after an import that was cut off (Edge Cases).

**Manual entry (01-S03, 01-S05)**

- **FR-005**: Users MUST be able to add a transaction from any page without leaving it, with
  amount and date as the only required entries.
- **FR-005a**: A user with no account who starts a manual entry MUST be asked to add one
  first, from the entry itself, and MUST then continue the entry with that account selected.
- **FR-006**: The date MUST default to today in Costa Rica local time, and the currency to
  the chosen account's currency; when the user has one account it MUST be preselected.
- **FR-007**: Users MUST be able to mark an entry as money out or money in; money in MUST be
  recorded as income against the chosen account and never counted as spending.
- **FR-008**: Users MUST be able to record an entry in a currency other than the account's,
  and the amount MUST be kept in the currency entered.
- **FR-009**: The date of an income entry MUST be the date the user enters as the date the
  money became available.
- **FR-010**: A failed save MUST record nothing and keep the form open with its values.

**Statement import (01-S02)**

- **FR-011**: Users MUST be able to import a statement export of BAC Credomatic or Banco
  Nacional into one of their accounts, and the system MUST recognize the layout without any
  column mapping by the user.
- **FR-012**: The system MUST read each supported layout exactly as specified in
  `docs/diagrams/bank-formats.md` (sections 1 to 5), including its encoding, its rows that
  are not transactions, its amount format, and its printed totals.
- **FR-013**: The system MUST refuse the whole file, recording nothing, when it is not a
  supported statement, its bank differs from the account's, its stated currency differs from
  the account's, or its columns are not the expected ones, and MUST show the specific reason.
- **FR-014**: The system MUST report each unreadable row with its line number and reason and
  MUST still import every readable row.
- **FR-015**: The system MUST assign each imported row a type: purchase, income, transfer
  between own accounts, payment sent, SINPE payment sent, or SINPE payment received, by the
  rules in section 4 of `docs/diagrams/bank-formats.md`.
- **FR-016**: A row that sends money to an account whose IBAN the user registered, or that
  receives money from the account holder's own name, MUST be recorded as a transfer and
  counted as neither spending nor income.
- **FR-017**: The system MUST NOT record the same statement row twice, whether the same file
  is imported again, an overlapping statement is imported, or an interrupted import is
  re-run; a re-imported file MUST be identified as already imported with a link to its
  result.
- **FR-018**: The import result MUST show the counts of rows imported, transfers between own
  accounts, rows merged with an alert, and rows already imported; whether the totals match
  the bank's printed totals (a mismatch is a warning, not a failure); and the unreadable rows.

**Alert emails (01-S08, 01-S08c)**

- **FR-019**: Users MUST be able to connect their Gmail mailbox by installing a script the
  product provides, authorised by a connection key shown exactly once; the product MUST NOT
  ask for or hold any bank or email password.
- **FR-019a**: A user MUST have at most one Gmail connection that is not disconnected.
  Connecting again MUST replace it and invalidate its key; earlier connections MUST be listed
  as disconnected.
- **FR-020**: The product MUST keep the connection key only in a form from which it cannot be
  read back, and users MUST be able to revoke the connection at any time, after which the key
  is refused.
- **FR-021**: The script MUST check for new BAC and Banco Nacional alert emails every few
  minutes and resend any email the product did not accept, so no alert is lost.
- **FR-022**: The system MUST accept an alert only from a supported bank's alert address and
  only when its signature verifies as coming from that bank's domain; other emails MUST be
  rejected without recording anything.
- **FR-023**: The system MUST read each supported alert exactly as specified in section 6 of
  `docs/diagrams/bank-formats.md` and route it to the account that holds the card it names.
- **FR-024**: An alert that cannot be read or routed MUST record nothing and appear in the
  review inbox under "Emails not understood" with a reason the user can act on.
- **FR-025**: Users MUST be able to retry an email that was not understood; a retry processes
  the same stored email again.
- **FR-025a**: The system MUST delete each received email 30 days after it arrives, whatever
  its outcome; an email not understood can be retried only within that time.
- **FR-026**: The system MUST NOT record the same email twice, including after the email
  itself has been deleted: the fact that an email was processed is kept, without its
  content.

**Duplicates (01-S04)**

- **FR-027**: A transaction from an alert and a statement row on the same account with the
  same amount, currency, and date MUST be merged automatically into one transaction that
  keeps both sources.
- **FR-028**: Transactions from different routes on the same account with the same amount and
  currency, dated up to 3 days apart but not an exact match, MUST be
  proposed as possible duplicates in the review inbox and MUST NOT be merged without the
  user's confirmation.
- **FR-029**: Merging a proposed pair MUST keep one transaction with both sources, the richer
  value of each field, and every value the user set by hand, and MUST remove the other from
  every list and total.
- **FR-030**: A pair the user declines MUST NOT be proposed again.

**Stale connection (01-S09)**

- **FR-031**: The system MUST mark a connection as stopped when its script has not made
  contact for more than 24 hours, independently of whether any purchase occurred.
- **FR-032**: While a connection is stopped, every page MUST show a notice with the date of
  the script's last contact and a Reconnect action that issues a new key and invalidates the
  old.
- **FR-033**: The stopped-connection notice MUST appear on every page that shows
  transactions or totals, as the statement of how old their email data is; individual
  figures carry no age of their own.

**Deleting (01-S10)**

- **FR-034**: Users MUST be able to delete a transaction from its detail view, after a
  confirmation that names its amount, merchant or description, and date.
- **FR-034a**: Users MUST be able to open any transaction to a detail view showing its date,
  account, amount, currency, merchant or description, money in or out, type, and sources. Its
  fields MUST NOT be editable in this feature: a mistake is fixed by deleting the transaction
  and entering it again.
- **FR-035**: A deleted transaction MUST disappear from every list and total it counted in,
  without a page reload.
- **FR-036**: A deleted transaction that came from an email or a statement row MUST NOT be
  recorded again when that email or row arrives again.
- **FR-037**: A deletion of a transaction changed since the user opened it MUST be refused.

**Across the feature**

- **FR-038**: Every amount MUST be kept in the currency it happened in, in whole minor units
  (cents and céntimos), with no conversion on entry, import, or alert.
- **FR-039**: Every transaction MUST record which routes it came from (manual, statement,
  alert email).
- **FR-040**: Users MUST be able to see their transactions with date, account, amount,
  currency, merchant or description, money in or out, and type.
- **FR-041**: All data MUST be visible only to the signed-in user who owns it.
- **FR-042**: All traffic between the user's browser, the script, and the product MUST use
  HTTPS only, with TLS 1.3 negotiated wherever the client supports it, and connections
  presenting an invalid certificate MUST be refused. The lowest TLS version accepted is
  recorded in `docs/requirements-changes.md`.

### Key Entities

- **Account**: A bank account the user holds. Name, bank (BAC or Banco Nacional), currency
  (CRC or USD), optional IBAN, and the last four digits of its cards. A card belongs to at
  most one account.
- **Transaction**: One movement of money on an account. Date (and time when known), amount
  in minor units, currency, direction (in or out), type, merchant or description, bank
  reference when known, and the routes it came from. Belongs to one account.
- **Statement import**: One file imported into one account. Its status (in progress, done,
  failed), the reason when failed, the counts of its result, whether its totals matched, and
  its unreadable rows with line numbers and reasons. A file is imported at most once.
- **Gmail connection**: The link to the user's mailbox. Status (waiting for first contact,
  working, stopped, disconnected), the start of its key for recognition, and the time of its
  last contact. A user has at most one connection that is not disconnected.
- **Received email**: One alert email the script sent. Its outcome (recorded, rejected, not
  understood), the reason when not understood, and the transaction it produced. Its content
  is kept for 30 days so it can be retried; the record that it was processed is kept longer,
  so it is never recorded twice.
- **Possible duplicate pair**: Two transactions proposed as the same purchase, and the user's
  decision (pending, merged, declined).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can add a transaction by hand, from opening the form to seeing the
  confirmation, in under 10 seconds, entering only the amount.
- **SC-002**: Saving a hand-entered transaction is confirmed to the user within 1 second in
  normal conditions.
- **SC-003**: Both sample statements import with 100% of their rows matching the expected
  results in `docs/diagrams/bank-formats.md`, and both sample alerts produce exactly the
  expected transactions.
- **SC-004**: A statement file of up to 5,000 rows finishes importing, including duplicate
  detection, and shows its result within 10 seconds of the upload completing.
- **SC-005**: Re-importing any file or overlapping statement, re-sending any email, or
  re-running an interrupted import never produces a second copy of a transaction (0
  duplicates across repeated runs of the samples).
- **SC-006**: An alert email reaches the product as a transaction within 15 minutes of
  arriving in the user's mailbox while the connection is working, and the interface shows
  the time of the last successful contact rather than implying it is live.
- **SC-007**: A stopped connection is shown on every page within one page load after 24 hours
  without contact.
- **SC-008**: Every bank or card the product cannot handle is reported with a specific,
  actionable reason; no import or email fails without one.
- **SC-009**: A user with one account and one currency can record and see transactions
  without configuring anything beyond that one account.

## Assumptions

- Users are signed in; how they sign up and sign in is provided by the product's account
  sign-in and is not specified here.
- Editing a saved transaction is out of scope for this feature (Clarifications,
  2026-12-01). The detail view that hosts Delete becomes the edit dialog when feature 02 adds
  category and tags, which is the only editing the design provides.
- Feature 001 is the first feature: no categories, budgets, or dashboards exist yet.
  Transactions are left uncategorized; filing them is feature 02. The figures 01-S10 refers
  to are, in this feature, the transaction list and the import result.
- The account balances of 01-S06 stay out of scope, as recorded in
  `docs/requirements-changes.md`, and remain in `docs/backlog.md` (rank 3) for a later
  feature, as they did after Part 2.
- The near-duplicate window is 3 days (Clarifications, 2026-12-01), which makes the
  1-pager's "a date within a short window" concrete. The design disagrees with itself there:
  the class diagram matches on "a date window of the same day when a statement gives the
  transaction date", and the 01-S04 sequence describes near matches as having a "different
  amount". The plan reconciles both with FR-028 and updates those diagrams.
- No exchange rate is needed in this feature: per `docs/requirements-changes.md` and the
  constitution, amounts are not converted when received or spent, so the "rate not yet
  available" path in the 01 sequence diagrams does not apply.
- The 1-pager's 300 ms manual-entry target assumed saving on the device without waiting on
  the network; with offline entry removed, the target becomes SC-002 (1 second), as recorded
  in `docs/requirements-changes.md`.
- The 1-pager's import durability ("all readable rows or none") is met instead by an import
  that can be re-run safely (FR-017): rows already saved are skipped, the rest are recorded,
  as recorded in `docs/requirements-changes.md`.
- The 1-pager's 12-hour freshness target is tightened by the script's few-minute schedule
  (SC-006).
- Only USD statement samples exist; colones statement import is 01-S11 in the backlog.
- The user has a Gmail mailbox that receives their bank alerts; users without one rely on
  statement import and manual entry, which are complete on their own.
