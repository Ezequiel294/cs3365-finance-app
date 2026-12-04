# Feature Specification: Security and Data Control

**Feature Branch**: `feature/006-security-and-data-control`

**Created**: 2026-12-03

**Status**: Draft

**Input**: User description: "SPECIFY_FEATURE_DIRECTORY=specs/006-security-and-data-control Security and data control (1-pager 06) @docs/one-pagers/06-security-and-data-control.md @docs/requirements-changes.md @docs/backlog.md @docs/diagrams/sequences/06-security-and-data-control.md @docs/personas.md @specs/001-accounts-and-transaction-ingestion/spec.md"

## Scope

This feature gives the user one place that says everything Finance App can currently reach
and holds about them through its ways in, and lets them withdraw any standing access at
once. The product's only standing access is the key the user's own Gmail script presents
(feature 001, 01-S08); statement files and manual entries reach the product only when the
user acts. The page states, for each way in, what it can read, what the product keeps from
it and for how long, and what withdrawing it stops and removes.

Where 1-pager 06 and `docs/requirements-changes.md` disagree, the latter wins:

- **There is no bank connection.** The only connection is the user's Gmail mailbox, which
  forwards the card alerts BAC and Banco Nacional send ("Getting transactions in (01)").
  The product never holds a bank or email password.
- **There are no shared budgets.** Shared household budgets were removed (03-S07 to 03-S09),
  so the page lists none and nothing in the product is visible to another person.
- **One Gmail connection at a time.** Connecting again replaces the current connection,
  whose key stops working at once ("Gmail connections (01-S08)").

Stories of 1-pager 06 not in this feature: 06-S01 (no prompts to connect), 06-S03 (device
lock), 06-S04 (export all data), 06-S05 (delete all data), and 06-S06 (account recovery), all
removed in `docs/requirements-changes.md`. 06-S04 stays in `docs/backlog.md` (rank 14,
release 2). The non-functional requirements tied to those stories are removed with them.

This feature builds on feature 001, which already creates, replaces, and revokes the Gmail
connection and refuses a revoked key (01-S08, scenarios 3, 4, and 12). This feature makes
that page the complete statement of access, and makes revoking say what it stops and what it
removes.

## Clarifications

### Session 2026-12-03

- Q: When the user disconnects Gmail, what happens to the alert emails the product still holds from that connection (up to 30 days, including "Emails not understood")? → A: They are deleted at once; the record that each was processed is kept without its content, so nothing is recorded twice.
- Q: Should the Connections page let the user delete the statement files still held before their 30 days run out? → A: No. The page states that files are read only when the user chooses them and are deleted after 30 days.
- Q: When the key has been refused but some held emails cannot be deleted, what happens? → A: The key is always refused first; the result says how many emails are left, and the Connections page shows that count with "Delete them now" to try again.
- Q: Should the Connections page and the Disconnect confirmation show how many alert emails the product currently holds? → A: Yes: the count and the date of the oldest, and the confirmation says how many will be deleted.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 06-S02 See what the product can access and withdraw it (Priority: P1)

As Patricia, I want to see exactly what the product can currently access and withdraw any of
it immediately so that I can decide what it may see and change my mind whenever I want.

**Why this priority**: It is the only story of 1-pager 06 still in scope, and the one that
makes Patricia's condition for using the product checkable: she can see that nothing reaches
her bank, and she can cut off the one standing access there is without asking anyone.

**Independent Test**: With a working Gmail connection and one imported statement, open the
Connections page and see the Gmail connection, statement import, and manual entry, each with
what it can read and what the product keeps; choose Disconnect, read what will stop and what
will be removed, confirm, and see the connection listed as disconnected; then send an alert
from the script with the old key and see it refused, while a statement import and a manual
entry still work.

**Acceptance Scenarios**:

1. **Given** a signed-in user, **When** they open the Connections page, **Then** one page
   lists every way data reaches the product: the Gmail connection (or that there is none),
   statement import, and manual entry. Each entry states what it can read and what the
   product keeps from it and for how long; the Gmail connection also shows its status and
   the time of the script's last contact.
2. **Given** a user with a working Gmail connection, **When** they read its entry, **Then**
   it says the script reads only the BAC and Banco Nacional alert emails it forwards, that
   each received email is kept 30 days and then deleted, how many alert emails the product
   holds now and the date of the oldest (for example "Holds 14 alert emails, the oldest from
   Nov 4"), and that the product never sees the user's Gmail or bank password.
3. **Given** any user, **When** they read the Connections page, **Then** it states that no
   bank account is linked, that statement import and manual entry reach the product only when
   the user acts, and that nothing is shared with another person. *(Replaces "shared budget"
   in the criterion: shared budgets were removed, per `docs/requirements-changes.md`.)*
4. **Given** a Gmail connection that is waiting, working, or stopped, **When** the user
   chooses Disconnect, **Then** before anything changes a confirmation states what will stop
   working (new bank emails stop arriving and are no longer recorded), what data is removed
   (every alert email the product still holds, with their number, for example "14 alert
   emails will be deleted", including any under "Emails not understood"), and what stays (the transactions already recorded, statement
   import, and manual entry).
5. **Given** the user confirms the disconnection, **When** it completes, **Then** the key is
   refused from then on, every alert email the product held is deleted and none is listed
   under "Emails not understood", the connection moves under past connections as
   disconnected, the page offers "Connect Gmail", and no support request, waiting period, or
   further step is needed.
6. **Given** a disconnected connection, **When** the script next contacts the product with
   its old key, **Then** it is refused, no email is accepted or recorded, and the script stops
   checking for alerts.
7. **Given** a disconnected connection, **When** the user wants email alerts again, **Then**
   the only way back is to choose "Connect Gmail", which issues a new key; the old key never
   works again.
8. **Given** a disconnection, **When** the user goes on using the product, **Then** every
   transaction, total, and budget already recorded is unchanged, and statement import and
   manual entry work exactly as before.
9. **Given** a working Gmail connection and alert emails the product holds, **When** the
   user chooses "Delete them now" and confirms, **Then** every held email is deleted,
   including any under "Emails not understood", the confirmation having said so and that
   the connection keeps working; the key still works and the next alert is recorded.

---

### Edge Cases

- A user who never connected Gmail opens the page: the Gmail entry says there is no
  connection and offers "Connect Gmail"; statement import and manual entry are listed as
  usual, and nothing on the page suggests the product is incomplete without a connection
  (constitution VI: the app is fully usable without linking any bank account).
- The product holds no alert emails when the user disconnects (none received yet, or all
  older than 30 days): the confirmation says no emails will be deleted, and the key is still
  refused at once.
- A user disconnects a connection marked as stopped: the stopped notice of 01-S09 no longer
  appears on any page, since there is no connection left to stop.
- The script is sending an email at the moment the user confirms: an email accepted before
  the disconnection completed is recorded; any request after it is refused.
- The disconnection cannot reach the service: nothing changes, the connection stays as it
  was, and the user is told the connection is still active and they can retry.
- The key is refused but some held emails cannot be deleted: the connection is listed as
  disconnected, the result says how many emails are left, and the Connections page shows
  that count with "Delete them now" until a retry deletes them all (FR-007a).
- The number of held emails cannot be checked when the page opens: the Gmail entry says the
  number couldn't be checked, Disconnect and "Delete them now" stay available, and the
  Disconnect confirmation says every held email will be deleted without giving a number.
- The connection was already replaced or disconnected in another tab or device: the
  disconnection says it is already disconnected and the page shows the current state.
- An email waiting under "Emails not understood" when the user disconnects: it is deleted
  with every other held email and can no longer be retried; the purchase can
  still be entered by hand or imported from a statement.
- The same email is sent again after a disconnection, through a new connection: it is not
  recorded twice, because the fact that it was processed is kept without its content
  (feature 001, FR-026).

## Requirements *(mandatory)*

### Functional Requirements

**Seeing access (06-S02, criterion 1)**

- **FR-001**: The Connections page MUST list, on one page, every way data reaches the
  product: the Gmail connection (or "No connection"), statement import, and manual entry.
- **FR-002**: For each way in, the page MUST state what it can read, whether it has
  standing access or reaches the product only when the user acts, and what the product keeps
  from it and for how long.
- **FR-003**: The Gmail entry MUST show the connection's status (waiting for the first
  email, working, or stopped), the time of the script's last contact, the start of its key
  for recognition, that the script reads only BAC and Banco Nacional alert emails, and how
  many alert emails the product holds now with the date of the oldest ("Holds no alert
  emails" when there are none). When the number cannot be checked, the entry MUST say so
  instead, and every action on the page MUST stay available. It MUST NOT show the key itself
  or anything from which the key can be recovered.
- **FR-004**: The page MUST state that no bank account is linked, that the product never
  holds a bank or email password, that nothing is shared with another person, and that no
  transaction data is sent to any third party.
- **FR-005**: Disconnected connections MUST be listed under past connections, each with the
  start of its key and when it was disconnected.

**Withdrawing access (06-S02, criteria 2 and 3)**

- **FR-006**: Before a disconnection takes effect, the user MUST be shown what will stop
  working, what data is removed with the number of alert emails to be deleted, and what
  stays, and MUST confirm.
- **FR-007**: Disconnecting MUST remove the connection's key so that it can never be used
  again, and MUST delete at once the content of every alert email the product still holds
  for the user, including those under "Emails not understood" and those received through
  connections replaced earlier. The record that each email was processed MUST be kept,
  without its content, so no email is recorded twice.
- **FR-007a**: Disconnecting MUST refuse the key before it deletes any email, so withdrawing
  access never waits on the deletion. If some held emails cannot be deleted, the
  disconnection still counts as done; the result MUST say how many emails are left, or, when
  they cannot be counted, that some may be left. The Connections page MUST show "Delete them
  now", which tries again, while it holds any alert email or cannot count them.
- **FR-008**: A disconnection MUST take effect immediately: the next request with the old
  key is refused, with no waiting period, support request, or further step by the user.
- **FR-009**: A disconnection MUST NOT be reversible except by connecting again, which
  issues a new key.
- **FR-010**: A disconnection MUST NOT change any transaction, total, or budget already
  recorded, and MUST NOT affect statement import or manual entry.
- **FR-011**: A disconnection that fails before the key is refused MUST change nothing and
  tell the user the connection is still active.

**Statement files (06-S02, criteria 1 and 2)**

- **FR-012**: The statement import entry MUST state that the product reads only the files the
  user chooses, keeps each uploaded file 30 days and then deletes it, and keeps the
  transactions recorded from it. Statement files are not deleted from this page: they have
  no standing access, and they expire on that schedule.

**Data protection (1-pager 06 non-functional requirements)**

- **FR-013**: Every piece of the user's financial data the product holds (transactions,
  accounts, stored alert emails, statement files, and everything derived from them) MUST be
  encrypted at rest with AES-256 or equivalent.
- **FR-014**: The product MUST NOT send transaction data to any third party for advertising,
  analytics, or resale, under any circumstance. A way in collects only what its capability
  needs: the Gmail script forwards only BAC and Banco Nacional alert emails.

### Key Entities

- **Way in**: A route by which data reaches the product: the Gmail connection, statement
  import, or manual entry. What it can read, whether it has standing access, what the product
  keeps from it, and for how long.
- **Gmail connection** (feature 001): The link to the user's mailbox. Status (waiting for
  the first email, working, stopped, disconnected), the start of its key, the time of its last
  contact, and when it was disconnected.
- **Held alert emails**: The alert emails the product still holds for the user, from any of
  their connections, each kept at most 30 days. Shown as a count and the date of the oldest;
  all of them are deleted on Disconnect.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: After the user confirms a disconnection, the old key is refused within
  5 seconds, and on every attempt after that (0 accepted requests with a revoked key).
- **SC-002**: A user withdraws the Gmail connection from the Connections page with one
  action and one confirmation, and no other step, request, or wait.
- **SC-003**: The Connections page lists the Gmail connection, statement import, and manual
  entry, and the product has no other way for data to reach it.
- **SC-004**: After a disconnection, 100% of the transactions, totals, and budgets recorded
  before it are unchanged, and a statement import and a manual entry succeed.
- **SC-005**: No page, response, or log shows a connection key after the moment it was first
  issued, and the key is never stored on the user's device.

## Assumptions

- Users are signed in; sign-up and sign-in are provided by the product's account sign-in, as
  in feature 001.
- Feature 001 already provides connecting, replacing the key, disconnecting, refusing a
  revoked key, and past connections (01-S08, 01-S09). This feature changes what the
  Connections page states and what the disconnection confirmation says, not how the key is
  issued or checked.
- "Replace the key" and connecting again (feature 001) also withdraw the old key
  immediately; they are part of 01-S08 and are not specified again here. They do not delete
  held emails, since the same mailbox keeps forwarding alerts; only Disconnect does
  (FR-007). Because all of a user's alerts come from one mailbox, Disconnect deletes every
  held email rather than only those of the current connection (Clarifications Q1 asked about
  "that connection"; emails left from a replaced one would make the confirmation's "what
  data is removed" untrue).
- Account sign-in itself (the user's own password to Finance App) is not an access the user
  grants the product, so it is not listed as a way in.
- Shared budgets do not exist (removed in `docs/requirements-changes.md`), so the criterion's
  "shared budget" is met by stating that nothing is shared with another person.
- The 1-pager's non-functional requirements map as follows. Revocation latency ("within
  5 seconds and irreversible without the user re-granting access") is SC-001 and FR-009.
  Encryption at rest is FR-013, and data minimisation is FR-014 and FR-004. Token custody is
  SC-005, with feature 001's FR-020. Credential storage, logging, and encryption in transit
  are already product-wide rules (feature 001 FR-019, FR-042, and constitution VII).
  Authentication and the deletion service level belong to 06-S03 and 06-S05, which are
  removed. Breach notification is removed, as recorded in `docs/requirements-changes.md`:
  the product has no way to send a notification, and notifying is a duty of whoever runs it,
  not behavior of the app.
- Received alert emails and uploaded statement files are already deleted 30 days after they
  arrive (feature 001, FR-025a, and the statement upload's retention); the page states those
  periods. Disconnecting shortens the emails' period to now (FR-007); statement files keep
  theirs (Clarifications, 2026-12-03).
- The design describes Disconnect as removing only the key, and the Connections page as the
  Gmail connection alone. The plan updates, in the same pull request: the 06-S02 sequence
  diagram (the confirmation's wording, the deletion of held emails and their "Emails not
  understood" entries); the note on revoking in section 5b of the class diagram; and the
  Connections page in section 2d (entries for statement import and manual entry, the
  statement that no bank account is linked and nothing is shared, retention periods in the
  wording table, the count and oldest date of held alert emails with "Delete them now", and
  the disconnection date on past connections).
