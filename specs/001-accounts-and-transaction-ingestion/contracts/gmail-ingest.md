# Contract: Gmail Apps Script ↔ `/ingest/gmail*`

The script runs in the user's own Google account (class diagram section 11). It reads the
key from Script Properties (`INGEST_TOKEN`), never from its source. These routes have no
Cognito authorizer: each call sends `Authorization: Bearer <key>`, and `ConnectionService`
looks up `TOKEN#<sha256(key)>`. An unknown or revoked key gets `401`. Every authenticated
call updates the connection's `lastSeenAt`; the first one moves it from `pending` to
`active`.

## `GET /ingest/gmail/config`

Called by `setup()`.

- `200 {senders: string[], label: "financeapp-processed"}`; `senders` is
  `TemplateRegistry.senderAllowlist()` (`notificacionbac@baccredomatic.cr`,
  `bncontacto@bncr.fi.cr`).
- `401` → the script logs "Setup failed: the key was not accepted" and creates no trigger.
- On `200` the script creates a time trigger for `run()` every 5 minutes.

## `POST /ingest/gmail`

Called by `run()` once per unlabelled message from an allowlisted sender. Body: the raw MIME
(`message.getRawContent()`), `Content-Type: message/rfc822`, at most 10 MB.

| Response | Meaning | Script action |
|---|---|---|
| `200 {status: "imported", transactionId}` | Recorded, or merged with a statement row | Label the message |
| `200 {status: "duplicate"}` | This Message-ID was processed before | Label |
| `200 {status: "rejected"}` | Sender not allowed or no valid DKIM signature from the bank's domain | Label |
| `200 {status: "unparsed", reason}` | Stored and shown under "Emails not understood" | Label |
| `401` | Key revoked | Delete the trigger and stop |
| `503 {code: "UNAVAILABLE"}` **Δ** | The bank's DKIM key could not be looked up right now (a DNS failure or a DKIM `temperror`); nothing is recorded and the claim is released | Leave unlabelled; sent again on the next run |
| `5xx` or network error | Not accepted | Leave unlabelled; sent again on the next run (FR-021) |

Processing order: store the raw object under `raw/<userId>/<messageId>.eml` → claim
`MSG#<messageId>` (a claim left `processing` for more than a minute is taken back; when
processing fails the claim is released before the `5xx`, so the resend is not a `duplicate`) → match the template by sender and subject → verify DKIM (`d=` equal to or a
subdomain of the template's `dkimDomain`; only a definite failure is `rejected`, a temporary one
is `503`) → parse the fields (`bank-formats.md` §6) → route by
card → duplicate match → save or merge.

## `POST /ingest/gmail/heartbeat`

Sent at the end of every `run()`, with or without new email, so a week without purchases is
not shown as a stopped connection (01-S09). `204`; `401` as above.

## Transport

All three routes are HTTPS only. `UrlFetchApp.fetch` validates certificates by default and the
script never sets `validateHttpsCertificates: false`.
