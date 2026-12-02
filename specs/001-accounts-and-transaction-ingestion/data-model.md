# Data Model: Accounts and Transaction Ingestion

**Feature**: `specs/001-accounts-and-transaction-ingestion/spec.md` | **Date**: 2026-12-01

Three DynamoDB tables (on-demand, PITR, `RETAIN`) in `FinanceAppP3Data`, with keys built
only by `api/src/repositories/keys.ts`. Every item a user owns has `PK = USER#<userId>`,
where `userId` is the Cognito `sub` claim. Repositories strip `PK` and `SK` before returning
items. Money is integer minor units in the transaction's own currency; nothing is converted
(research R1).

Differences from `docs/diagrams/class-diagram.md` are marked **Δ** and are applied to the
diagrams in this pull request. Each entity heading gives, in brackets, the class name that
`tasks.md` cites as `Entity.field` where it differs from the heading.

## Enumerations

| Name | Values |
|---|---|
| `Bank` | `BAC`, `BN` |
| `Currency` | `CRC`, `USD` |
| `Direction` | `out`, `in` |
| `TransactionKind` | `purchase`, `refund`, `income`, `sinpe_sent`, `sinpe_received`, `payment_sent`, `transfer` (`card_payment` stays in the enum for feature 05 and is never produced in 001) |
| `Flow` (derived from kind) | `expense` (`purchase`, `sinpe_sent`, `payment_sent`), `refund` (`refund`), `income` (`income`, `sinpe_received`), `excluded` (`transfer`, `card_payment`) |
| `TransactionSource` | `manual`, `csv`, `gmail` |
| `ImportStatus` | `UPLOADING`, `PROCESSING`, `DONE`, `FAILED` |
| `MessageStatus` | `processing`, `imported`, `duplicate`, `rejected`, `unparsed` |
| `ConnectionStatus` | `pending`, `active`, `revoked`; "stopped" is derived: `active` and `lastSeenAt` older than 24 hours |

## Table `Reference`

### Account — `SK = ACCOUNT#<id>`

| Field | Type | Rule |
|---|---|---|
| `id` | string (ULID) | Server-generated |
| `name` | string | 1–40 characters, trimmed |
| `bank` | `Bank` | Required. Cannot change while `transactionCount > 0` (FR-004) |
| `currency` | `Currency` | Required. Same lock as `bank` |
| `iban` | string? | `CR` + 20 digits after removing spaces and upper-casing (FR-002) |
| `cardLast4s` | string[] | Each exactly 4 digits, no repeats; a card on another of the user's accounts is refused with "Card {last4} is already on {account}." (FR-003) |
| `transactionCount` | number | **Δ** Incremented with each manual or alert transaction, by an import's saved-row count once at its end, and decremented on delete and on a merge's dropped side (research R6) |
| `version` | number | Optimistic lock for edits |

`type` from the class diagram is not used in 001 (account roles are backlog 05-S04).

## Table `Transactions`

### Transaction — `SK = TXN#<localDate>#<id>`

| Field | Type | Rule |
|---|---|---|
| `id` | string (ULID) | Server-generated |
| `accountId` | string | Must be one of the user's accounts |
| `localDate` | `yyyy-mm-dd` | Costa Rica local date (default today for manual entry, FR-006) |
| `occurredAt` | ISO string? | Alerts only (`…-06:00`); statement rows and manual entries leave it `null` |
| `direction` | `Direction` | Manual: chosen "Money out" / "Money in"; statement and alert: from the template |
| `kind` | `TransactionKind` | Manual: `purchase` for out, `income` for in. Statements: `bank-formats.md` §4. Alerts: `typeMap` |
| `currency` | `Currency` | Manual: defaults to the account's, may differ (FR-008). Statement: account or preamble currency. Alert: parsed |
| `amountMinor` | integer > 0 | Always positive; `direction` gives the sign |
| `merchantRaw` | string? | Manual: optional "Merchant or description", ≤ 80 characters |
| `statementRef` | string? | Statement or alert reference |
| `sources` | `TransactionSource[]` | At least one; merges take the union (FR-039) |
| `sourceRefs` | object | **Δ** `{csv?: rowFingerprint, gmail?: messageId}` so a merge and a delete know their claims |
| `possibleDuplicateOf` | string? | Id of the other transaction of a proposed pair |
| `reviewPK` / `reviewSK` | string? | Sparse GSI **review**: `USER#<id>` / `DUPLICATE#<localDate>#<id>`, set only while a pair awaits a decision |
| `declinedDuplicateIds` | string[] | **Δ** Ids the user said are different purchases (research R4) |
| `userSetFields` | string[] | Fields set by hand, kept on merge (FR-029). In 001 only `merchantRaw` of manual entries |
| `createdAt` | ISO string | |
| `version` | number | Starts at 1; every update and delete is conditional on it |

**Removed for 001 (Δ)**: `amountUsdCents`, `fxRate`, `fxDate` (research R1);
`categoryId`, `tagIds`, `categorizedBy`, `merchantKey`, `status`, `reviewReason` arrive with
feature 02.

**Validation (shared Zod `NewTransaction`)**: `{accountId, direction, amountMinor (int ≥ 1),
currency, localDate, merchantRaw?}`. Amount and date are the only fields the user must type;
the form fills `accountId`, `direction`, and `currency` with defaults (FR-005).

**Access patterns**: list by date range (`begins_with`/`between` on `TXN#`); `findNear`
(account and ±3 days, filtered on `accountId`); review GSI for duplicate pairs.

**State**: a transaction is created (manual, statement row, alert), may be flagged
(`possibleDuplicateOf`), may absorb another (merge) or be absorbed (deleted by merge), and
may be deleted by the user. There is no edit of amount, date, account, or description in 001
(Clarification 2).

## Table `Ingestion`

### Import job (`ImportJob`) — `SK = IMPORT#<id>`

| Field | Type | Rule |
|---|---|---|
| `id`, `accountId`, `fileHash`, `fileName` | string | `fileHash` is the browser's SHA-256 |
| `status` | `ImportStatus` | `UPLOADING` → `PROCESSING` → `DONE` or `FAILED`. The worker sets `PROCESSING` when it starts; a worker error or a failed upload sets `FAILED` |
| `updatedAt` | ISO string | **Δ** Set on every status change. A job still `UPLOADING` 5 minutes after its last change (the upload link has expired) or still `PROCESSING` 2 minutes after it (the worker's limit is 60 s) is reported as `FAILED`, with "The file was not uploaded. Choose it again." or "The import stopped before it finished. Import the file again; rows already saved are skipped." respectively |
| `failureReason` | string? | One of the four reasons of `bank-formats.md` §5 |
| `templateId`, `statementIban`, `statementDate`, `holderName` | string? | From the file's preamble (BAC) |
| `imported`, `transfers`, `merged`, `skipped` | number | Counts shown in step 3 (FR-018) |
| `checksum` | object? | `{expectedOutMinor, expectedInMinor, actualOutMinor, actualInMinor, ok}`, plus **Δ** `{expectedOutCount, expectedInCount, actualOutCount, actualInCount}` for BAC, whose `Total` line also prints the number of debits and credits (`bank-formats.md` §3); `ok` needs the counts to match too |
| `rowErrors` | `{line, reason}[]` | Every unreadable row (FR-014) |

### File claim (`FileClaim`) — `SK = FILE#<sha256>`

`{importId, status, updatedAt}`. Claimed with `attribute_not_exists(SK) OR status = FAILED`,
**Δ** or a claim stuck in `UPLOADING` for more than 5 minutes or in `PROCESSING` for more than
2 minutes (or one without `updatedAt` that is not `DONE`), so a failed or interrupted file can
be imported again and a done file returns `409` with its import id (FR-017). Its `status`
follows the job's.

### Row claim (`RowClaim`) — `SK = ROWFP#<hash>`

`RowClaim.hash = SHA-256(accountId | templateId | localDate | statementRef | amountMinor | direction)`.
Written in the same `TransactWriteItems` as the row's transaction; never deleted, so a
deleted or merged row is not imported again (FR-017, FR-036).

### Message claim (`MessageClaim`) — `SK = MSG#<messageId>`

`{status, reason?, templateId?, transactionId?, receivedAt, claimedAt}`. **Δ No TTL** and no
content: the permanent record that an email was processed (FR-026, research R7). Conditional
put `attribute_not_exists(SK)`, **Δ** or a claim still `processing` whose `claimedAt` is more
than 1 minute old (`ApiFn` stops at 15 s, so that request has ended). When processing throws,
the claim is deleted before the `5xx`, so the script's resend is processed and not answered
`duplicate` (FR-021, FR-026). **Δ** A retry (01-S08c) does not take this claim: it sets the
record to `processing` keeping its `reason` (with `claimedAt`), and when reprocessing throws
it puts the record back to `unparsed` with that reason instead of deleting it, because the
script will not resend an email it already labelled (T179). A retry left `processing` for
more than 1 minute can be retried again. `transactionId` is the transaction saved or merged
into.

### Unparsed entry (`UnparsedEntry`) — `SK = UNPARSED#<receivedAt>#<messageId>` **Δ**

`{messageId, reason, receivedAt, ttl}` with `ttl = receivedAt + 30 days`. Listed under
"Emails not understood"; deleted when a retry ends `imported` or `rejected`, or by TTL
(FR-024, FR-025a). A retry that ends `unparsed` rewrites it with the new reason, and one that
throws leaves it in place (T179). Because
TTL deletion lags, an entry with `receivedAt` more than 30 days old is treated as gone by the
list and by retry, even if it still exists.

Reasons and their wording:

| Reason | Shown as |
|---|---|
| `UNKNOWN_CARD:<last4>` | "Card ending {last4} isn't linked to an account. Add the card to an account, then try again." |
| `FIELD_MISSING:<field>` | "This email is missing its {field}. It can't be read." |
| `UNKNOWN_TYPE:<type>` | "This email is for a {type}, which the app doesn't record yet." |
| `NO_TEMPLATE` | "This email from your bank isn't a card alert the app can read." |

### Gmail connection (`Connection`) — `SK = CONN#gmail#<id>`

| Field | Type | Rule |
|---|---|---|
| `id` | string | |
| `status` | `ConnectionStatus` | `pending` on create or rotate; `active` on first valid contact; `revoked` on disconnect or replacement |
| `tokenPrefix` | string | First 6 characters of the key, to recognize it |
| `lastSeenAt` | ISO string? | Updated by every authenticated script call (config, email, heartbeat) |
| `createdAt`, `revokedAt` | ISO string? | |

At most one connection per user has `status ≠ revoked` (FR-019a, research R8).

### Ingest token (`IngestToken`) — `PK = TOKEN#<sha256(key)>`, `SK = TOKEN`

`{userId, connectionId}`. The key itself is never stored or logged (FR-020). Deleting this
item revokes the key.

## Object storage (`raw-ingest` bucket)

| Prefix | Content | Lifecycle |
|---|---|---|
| `raw/<userId>/<messageId>.eml` | Raw MIME of each received email | Expires after 30 days (FR-025a) |
| `imports/<userId>/<importId>.csv` | Uploaded statement | Expires after 30 days |

## State transitions

```text
Import:      UPLOADING → PROCESSING → DONE
                       ↘            ↘ FAILED (file refused or worker error; FILE# FAILED, may be re-claimed)
                        FAILED (upload failed, or stuck: UPLOADING > 5 min, PROCESSING > 2 min)
Message:     processing → imported | duplicate | rejected | unparsed
             processing → (error) claim deleted; (stuck > 1 min) claimed again
             unparsed → (retry) processing → …      unparsed entry expires after 30 days
             retry processing → (error) unparsed, reason kept; (stuck > 1 min) retried again
Connection:  pending → active → revoked
             active → (24 h without contact) shown as stopped → (rotate) pending
             any non-revoked → (Connect Gmail again) revoked, and a new pending connection
Duplicate:   flagged → merged (one remains, the other deleted) | declined (never again)
```
