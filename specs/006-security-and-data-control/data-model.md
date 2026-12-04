# Data Model: Security and Data Control

Phase 1 of [plan.md](plan.md). Feature 006 adds **no table, item type, index, or attribute**.
It reads and deletes items that feature 001 already writes, and adds two derived shapes
returned by the API. Keys are 001's ([001 data-model](../001-accounts-and-transaction-ingestion/data-model.md)).

## Stored items it touches

| Item | Where | Feature 006's use |
|---|---|---|
| `Connection` `CONN#gmail#<id>` | `Ingestion`, `PK = USER#<sub>` | Read for the page. `revoke` sets `status = revoked` and `revokedAt`, as in 001. A connection already `revoked` is refused with `409` (research R4) |
| `IngestToken` `TOKEN#<sha256>` / `TOKEN` | `Ingestion`, global key | Deleted by `revoke`, in the same `TransactWriteItems` as the connection. Read with `ConsistentRead` by `authenticate` (R5) |
| Raw email `raw/<userId>/<messageId>.eml` | `raw-ingest` bucket | **Listed** for the held count (R1) and **deleted** by `revoke` and by "Delete them now" (R2). Lifecycle expiry after 30 days is unchanged |
| `UnparsedEntry` `UNPARSED#<receivedAt>#<messageId>` | `Ingestion`, `PK = USER#<sub>` | Deleted by the purge (R2). TTL after 30 days unchanged |
| `IngestMessage` `MSG#<messageId>` | `Ingestion`, `PK = USER#<sub>` | **Kept.** It holds no email content and is the permanent record that the email was processed (001 FR-026), so a re-sent email is never recorded twice (spec FR-007). Its `rawRef` may point at a deleted object; nothing reads `rawRef` outside a retry, and a retry starts from an `UNPARSED#` entry, which the purge deletes |

Encryption at rest: every table uses DynamoDB's default AES-256 encryption, and the bucket
uses SSE-S3 (AES-256), now stated in the stack (R8).

## Derived shapes (not stored)

### HeldEmails

What the product holds of the user's alert emails now (spec FR-003, Key Entity "Held alert
emails").

| Field | Type | Rule |
|---|---|---|
| `count` | integer ≥ 0 | Objects under `raw/<userId>/` whose `LastModified` is within the last 30 days (R1) |
| `oldestReceivedAt` | ISO-8601 instant, optional | The earliest `LastModified` among them; absent when `count` is 0 |
| `entries` | integer ≥ 0 | The user's `UNPARSED#` entries (any age, with or without a reason), the ones the purge deletes. Above 0 with `count` 0 when entries outlived their deleted emails (a purge that left entries), so "Delete them now" stays (FR-007a). When they cannot be counted, the whole `HeldEmails` is unknown, as a failed listing is |

### PurgeResult

The outcome of deleting the held emails (spec FR-007, FR-007a).

| Field | Type | Rule |
|---|---|---|
| `deleted` | integer ≥ 0 | Raw email objects from the last 30 days deleted, the ones `HeldEmails.count` counts; older objects are deleted too but not counted (research R2) |
| `left` | integer ≥ 0, or `null` | Objects and `UNPARSED#` entries that could not be deleted; `null` when the listing failed and the number is unknown (the bucket listing, or the query of the `UNPARSED#` entries). `0` means nothing is left |

### Way in (presentation only)

The three entries of the Connections page (spec Key Entity "Way in") are fixed text built by
`app/lib/access-labels.ts`, not data. Only the Gmail entry reads data: the connection and
`HeldEmails`.

## State transitions

```text
Connection:    pending ──first contact──▶ active
               pending | active ──Disconnect (revoke)──▶ revoked     (key deleted first)
               pending | active ──Connect again / createGmail──▶ revoked (no purge)
               revoked ──Disconnect──▶ 409, unchanged                (R4)

Held email:    stored ──30 days (lifecycle)──▶ gone
               stored ──Disconnect, or "Delete them now"──▶ gone      (content; MSG# stays)
               stored ──deletion fails──▶ stored, counted in PurgeResult.left and HeldEmails.count
                                           (an entry left: HeldEmails.entries)
```

"Replace the key" (`rotate`) keeps the connection and its held emails: the same mailbox keeps
forwarding alerts (spec Assumptions).
