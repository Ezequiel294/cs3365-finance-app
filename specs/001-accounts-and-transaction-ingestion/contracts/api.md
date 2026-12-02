# Contract: `/api/*` (signed-in API)

Called only by the Next.js server's Server Actions, through `ApiClient`, with the user's
Cognito ID token as `Authorization: Bearer <token>`. API Gateway's JWT authorizer returns
`401` before `ApiFn` runs when the token is missing or expired. Request and response types
are the Zod schemas and types in `shared/`.

**Errors** are always `{code, message, fields?}`: `ValidationError` 400 (with `fields`),
`UnauthorizedError` 401, `NotFoundError` 404, `ConflictError` 409, `GoneError` 410 **Δ**,
anything else 500. A Server Action never throws; it returns `{ok: true, data}` or
`{ok: false, code, message, fields}`.

Routes marked **Δ** are added to the class diagram's routes table in this pull request.
Routes of other features (`/api/rules`, `/api/budgets`, `/api/analytics`, …) are not built.

## Accounts (01-S02a)

| Route | Body / query | Success | Errors |
|---|---|---|---|
| `GET /api/accounts` | — | `200 Account[]` | |
| `POST /api/accounts` | `NewAccount {name, bank, currency, iban?, cardLast4s[]}` | `201 Account` | `400` invalid field; `400 fields.cardLast4s` "Card {last4} is already on {account}." |
| `PATCH /api/accounts/{id}` | `AccountChanges {name?, bank?, currency?, iban?, cardLast4s?, version}` | `200 Account` | `400` as above; `400 fields.bank`/`fields.currency` "The bank and currency can't change once the account has transactions."; `404`; `409` stale version |

## Transactions (01-S03, 01-S05, 01-S10)

| Route | Body / query | Success | Errors |
|---|---|---|---|
| `POST /api/transactions` | `NewTransaction {accountId, direction, amountMinor, currency, localDate, merchantRaw?}` | `201 Transaction` (may carry `possibleDuplicateOf`) | `400`; `404` account |
| `GET /api/transactions?from=yyyy-mm-dd&to=yyyy-mm-dd` | — | `200 {transactions: Transaction[], latestMonthWithData: "yyyy-mm" \| null}` | `400` |
| `DELETE /api/transactions/{id}?version=n` **Δ** | — | `204` | `404`; `409` "This transaction changed since you opened it. Reload and try again." |

`PATCH /api/transactions/{id}` is not built in 001 (Clarification 2); feature 02 adds it for
category and tags.

## Statement imports (01-S02)

| Route | Body / query | Success | Errors |
|---|---|---|---|
| `POST /api/imports` | `NewImport {accountId, fileName, sha256, size}` (`size` 1 byte to 1 MiB) | `201 {importId, upload: {url, fields}}` (presigned POST, key `imports/<userId>/<importId>.csv`, 5 minutes) | `400`; `404` account; `409 {importId}` "This file was already imported." |
| `GET /api/imports/{id}` | — | `200 ImportJob` (see data model) | `404` |
| `POST /api/imports/{id}/upload-failed` **Δ** | — | `200 ImportJob` with `status: FAILED`, "The file could not be uploaded. Try again."; the file's claim is `FAILED`, so the same file can be chosen again at once | `404`; `409` "This import is no longer waiting for its file." when the job is not `UPLOADING` |

The browser posts the file straight to the bucket with `upload.fields`; the bucket event
starts `ImportWorkerFn`, which runs `IngestPipeline.processCsv`. When the browser's upload
fails, the wizard reports it with `upload-failed` (FR-017, Edge Cases: interrupted import).

## Review inbox (01-S04, 01-S08c)

| Route | Body / query | Success | Errors |
|---|---|---|---|
| `GET /api/review` | — | `200 {duplicates: DuplicatePair[], unparsed: UnparsedEmail[], count}` | |
| `POST /api/review/duplicates/merge` | `{keepId, dropId, keepVersion, dropVersion}` | `200 Transaction` (the kept one) | `404`; `409` |
| `POST /api/review/duplicates/dismiss` | `{id, version}` | `204` | `404`; `409` |
| `POST /api/review/messages/{messageId}/retry` | — | `200 {status: "imported" \| "unparsed" \| "rejected" \| "duplicate", reason?}` | `404`; `409` "Nothing to retry."; `410` **Δ** "This email is no longer stored. Add the purchase by hand or import its statement."; **Δ** `503` or `500` when reprocessing fails (for example the bank's DKIM key could not be looked up): the email stays under "Emails not understood" with its reason and can be retried (T179) |

`DuplicatePair = {a: Transaction, b: Transaction}`; `UnparsedEmail = {messageId, receivedAt,
reason}`. In 001 the inbox has no "To categorize" list (feature 02).

## Connections (01-S08, 01-S09)

| Route | Body / query | Success | Errors |
|---|---|---|---|
| `POST /api/connections/gmail` | — | `201 GmailSetup {connectionId, token, script}`; any non-revoked connection is revoked first (Clarification 4) | |
| `GET /api/connections` | — | `200 ConnectionView[] {connection, stale}`, newest first | |
| `POST /api/connections/gmail/{id}/rotate` | — | `201 GmailSetup` (old key invalid at once; status `pending`) | `404`; `409` revoked |
| `DELETE /api/connections/{id}` | — | `204` (status `revoked`, key invalid at once) | `404` |

`token` is returned only by these two `201` responses and never again. `script` is the Gmail
Apps Script source with this deployment's API base URL filled in and no key in it.
