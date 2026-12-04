# 06 Security and Data Control — Sequence Diagrams

Module 06 of the [context model](../context.md). The product never holds a bank or Gmail
password. Its only standing access is the Gmail ingest key (01-S08a), which is stored only
as a hash and can be revoked at any time. Statement import and manual entry reach the
product only when the user acts. Disconnect refuses the key first, then deletes every alert
email the product still holds (the `raw/<userId>/` objects and their "Emails not
understood" entries); the `MSG#` record that each email was processed is kept, without its
content.

---

### 06-S02 — See and withdraw access

**Story:** As Patricia, I want to see exactly what the product can currently access and
withdraw any of it immediately so that I can decide what it may see and change my mind
whenever I want.

Revoking deletes the key's hash in the same write that marks the connection revoked. Every
`/ingest/gmail` call reads the hash with `ConsistentRead`, so the next call from the script
is refused with no delay. The held emails are deleted after that write: a failed deletion
never keeps the key working, and the result says how many are left (`left`, or `null` when
the listing failed). The page shows "Delete them now" whenever it holds any alert email or
cannot count them.

```mermaid
sequenceDiagram
    autonumber
    actor U as Patricia
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant CS as ConnectionService
    participant Ing as Ingestion
    participant S3 as S3 raw-ingest
    participant GS as Gmail Apps Script

    U->>UI: Open "Connections"
    par Connections
        Web->>API: GET /api/connections
        API->>CS: list(userId)
        CS->>Ing: Query CONN#
        CS-->>Web: Gmail connection with status, key prefix, lastSeenAt
    and Held emails
        Web->>API: GET /api/connections/gmail/emails
        API->>CS: heldEmails(userId)
        CS->>S3: ListObjectsV2 raw/userId/ (every page)
        CS-->>Web: HeldEmails count and oldestReceivedAt (last 30 days)
    end
    Web-->>U: Gmail section (status, key prefix, last contact, what it reads,<br/>"Holds 14 alert emails, the oldest from Nov 4", retention),<br/>Statement import, Manual entry, What the app doesn't have, Past connections
    U->>UI: "Disconnect"
    UI-->>U: ConfirmDialog "Disconnect Gmail?": new bank emails stop arriving,<br/>14 alert emails will be deleted, including any under Emails not understood,<br/>transactions, statement import, and manual entry stay
    U->>UI: Confirm
    UI->>Web: revokeConnection(id)
    Web->>API: DELETE /api/connections/id
    API->>CS: revoke(userId, connId)
    CS->>Ing: TransactWriteItems
    Note right of Ing: Delete TOKEN#hash,<br/>Update CONN#gmail#id (REVOKED, revokedAt)
    CS->>CS: purgeHeldEmails(userId)
    CS->>S3: ListObjectsV2 raw/userId/
    CS->>S3: DeleteObjects (1,000 a batch, Quiet)
    CS->>Ing: Query UNPARSED#, then BatchWriteItem delete (25 a batch)
    CS-->>Web: 200 PurgeResult deleted and left
    alt left is 0
        Web-->>U: Toast "Disconnected. 14 alert emails deleted."<br/>Past connections lists it with today's date, the page offers "Connect Gmail"
    else left above 0, or null
        Web-->>U: Toast "Disconnected. 2 alert emails could not be deleted. Delete them from this page."<br/>The held line and "Delete them now" stay
        U->>UI: "Delete them now", then confirm
        UI->>Web: deleteHeldEmails()
        Web->>API: DELETE /api/connections/gmail/emails
        API->>CS: purgeHeldEmails(userId)
        CS-->>Web: 200 PurgeResult
    end
    GS->>API: POST /ingest/gmail (old key)
    API->>CS: authenticate(token)
    CS->>Ing: Get TOKEN#hash (ConsistentRead)
    Ing-->>CS: Not found
    CS-->>GS: 401, the script stops its trigger
```

An already disconnected connection answers `409` "This connection was already
disconnected." and nothing changes. A failure of the first write answers an error, and the
connection stays active. "Replace the key" and Connect Gmail delete no held email, since the
same mailbox keeps forwarding alerts. Transactions, totals, and budgets are never touched.
