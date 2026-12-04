# Contracts: Security and Data Control

Changes to feature 001's `/api/connections` contract
([001 contracts](../../001-accounts-and-transaction-ingestion/contracts/api.md#connections-01-s08-01-s09)),
and the Connections page. Every route is behind the Cognito authorizer and scoped to the
signed-in user (constitution VII). Errors use 001's shape `{code, message}`.

## Routes

| Route | Body / query | Success | Errors |
|---|---|---|---|
| `GET /api/connections` | — | Unchanged: `200 ConnectionView[] {connection, stale}`, newest first. `connection.revokedAt` is shown for past connections | |
| `GET /api/connections/gmail/emails` | — | `200 HeldEmails {count, oldestReceivedAt?, entries}` ([data-model](../data-model.md#heldemails)) | `503` when the bucket cannot be listed or the entries cannot be counted |
| `DELETE /api/connections/{id}` | — | **Changed:** `200 PurgeResult {deleted, left}` instead of `204`. The key is refused before any deletion; a failed deletion still answers `200`, with `left > 0` or `left: null` (research R2) | `404` unknown id; **`409` already disconnected** (R4), nothing changes |
| `DELETE /api/connections/gmail/emails` | — | `200 PurgeResult {deleted, left}`. Deletes every held email and `UNPARSED#` entry; works with or without a connection. A listing failure is `503`, never `200` with `left: null` (research R2) | `503` when the bucket cannot be listed |
| `POST /ingest/gmail`, `POST /ingest/gmail/heartbeat`, `GET /ingest/gmail/config` | as 001 | Unchanged. With a revoked key: `401`, read with `ConsistentRead` (R5) | `401` |

`createGmail` and `rotate` are unchanged; neither deletes held emails.

## Server Actions (`app/actions/connections.ts`)

| Action | Calls | Returns |
|---|---|---|
| `getHeldEmails()` | `GET /api/connections/gmail/emails` | `HeldEmails`, or `undefined` when the count fails. A failed count never fails the page: the held line shows its error text and every action stays available (research R7) |
| `revokeConnection(id)` | `DELETE /api/connections/{id}` | `ActionResult<PurgeResult>`; revalidates `/connections`, `/review`, and the app layout (the review badge counts "Emails not understood") |
| `deleteHeldEmails()` | `DELETE /api/connections/gmail/emails` | `ActionResult<PurgeResult>`; revalidates `/connections`, `/review`, and the app layout |

## Connections page

`/connections`, server-rendered (constitution III), with `loading.tsx` and `error.tsx` as in
001. Sections in order:

| # | Section | Shows |
|---|---|---|
| 1 | Header | Title "Connections"; subtitle |
| 2 | Gmail connection | With a connection: `StatusBadge`, the key line, last contact, "Can read", the held line, the retention line, and `GmailActions` (Replace the key, Disconnect). With none: the 001 `EmptyState`, "Connect Gmail", and, when `HeldEmails.count > 0` or `HeldEmails.entries > 0`, the held line. In both cases, "Delete them now" whenever `HeldEmails.count > 0`, `HeldEmails.entries > 0`, or the count failed (spec FR-007a) |
| 3 | Statement import | "Can read" and "Keeps" lines; a link "Import a statement" |
| 4 | Manual entry | "Can read" and "Keeps" lines |
| 5 | What the app doesn't have | Four lines, below |
| 6 | Past connections | `Disclosure`, closed by default: one line each, key prefix and "Disconnected {date}" |

### Wording (`app/lib/access-labels.ts`)

| Where | Text |
|---|---|
| Subtitle | "Everything that can bring data into the app, what it keeps, and how to stop it." |
| Gmail · Key | "Key •••• {prefix}" (the start of the current key, never the key; spec FR-003) |
| Gmail · Can read | "Reads only the BAC and Banco Nacional alert emails your script forwards, and has access until you disconnect. It never sees your Gmail or bank password." |
| Gmail · Held | `count > 0`: "Holds {n} alert email(s), the oldest from {MMM d}." · `count = 0`: "Holds no alert emails." (with `entries > 0`, followed by " {e} entry/entries are still listed under Emails not understood.") · count failed: "The number of alert emails held couldn't be checked. Disconnecting still deletes all of them." |
| Gmail · Retention | "Each email is deleted 30 days after it arrives. Transactions recorded from it stay." |
| Statement import · Can read | "Reads only the statement files you choose. It has no access to your bank." |
| Statement import · Keeps | "Each file is deleted 30 days after you upload it. Transactions recorded from it stay." |
| Manual entry · Can read | "Only what you type." |
| Manual entry · Keeps | "The transactions you save, until you delete them." |
| Doesn't have | "No bank account is linked." · "No bank or email password is stored." · "Nothing is shared with anyone else." · "No transaction data is sent to any other company." |
| Disconnect dialog · title | "Disconnect Gmail?" |
| Disconnect dialog · consequence | "New bank emails will stop arriving. {n} alert email(s) the app holds will be deleted, including any waiting under Emails not understood. Your transactions, statement import, and manual entry stay." With `n = 0`: "New bank emails will stop arriving. The app holds no alert emails, so none will be deleted. Your transactions, statement import, and manual entry stay." Count failed: "New bank emails will stop arriving. Every alert email the app holds will be deleted, including any waiting under Emails not understood. Your transactions, statement import, and manual entry stay." |
| After Disconnect (toast) | `left = 0`: "Disconnected. {n} alert email(s) deleted." · `left > 0`: "Disconnected. {left} alert email(s) could not be deleted. Delete them from this page." · `left = null`: "Disconnected. Some alert emails may not have been deleted. Check this page." |
| Delete them now · button | "Delete them now" (`destructive`), through `ConfirmDialog` "Delete held emails?". No connection: "{n} alert email(s) will be deleted, including any waiting under Emails not understood. Your transactions stay." With a connection: "{n} alert email(s) will be deleted, including any waiting under Emails not understood. Your transactions stay, and your Gmail connection keeps working." Count failed: "Every alert email the app holds will be deleted, including any waiting under Emails not understood. Your transactions stay." (with a connection, followed by ", and your Gmail connection keeps working.") With `count = 0` and `entries > 0`: "The {e} entry/entries left under Emails not understood will be deleted. Your transactions stay." (with a connection, as above) |
| After Delete them now (toast) | `left = 0`: "{n} alert email(s) deleted." · `left > 0`: "{left} alert email(s) could not be deleted. Try again." · failed (`503` or any other error): "Couldn't delete the alert emails. Try again." |
| Disconnect failed (toast) | "Couldn't disconnect. The connection is still active. Try again." |
| Already disconnected (toast) | "This connection was already disconnected." (the page re-renders with the current state) |
| Past connection | "•••• {prefix} · Disconnected {MMM d}" |
