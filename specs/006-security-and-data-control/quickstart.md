# Quickstart: Security and Data Control

How to prove feature 006 works: automated tests locally, then the story's scenarios on the
deployed app. Routes and wording are in [contracts/api.md](contracts/api.md), and the shapes
in [data-model.md](data-model.md). Prerequisites, install, deploy, and local development are
those of [001's quickstart](../001-accounts-and-transaction-ingestion/quickstart.md)
(sections 1 to 3); `<aws-env>` means the AWS variables of `docs/aws-environment.md`.

Feature 006 is implemented after feature 005's tasks are done (constitution V, dependency
order). It needs no backfill and no new parameter.

## 1. Automated tests

```sh
npm test                    # all projects; includes the 006 unit tests
npm run typecheck
```

Expected:

- `ConnectionService.revoke` deletes `TOKEN#` and marks the connection `revoked` before it
  touches the bucket. When the bucket delete or the `UNPARSED#` delete fails, `revoke` still
  resolves, with `left` > 0, and when the listing fails, with `left: null`. A second `revoke`
  answers `409` and leaves `revokedAt` unchanged (research R2, R4).
- `heldEmails` counts only objects under `raw/<userId>/` from the last 30 days, gives the
  oldest of them, and never lists another user's prefix (R1).
- `purgeHeldEmails` deletes in batches of 1,000 objects and 25 entries, keeps every `MSG#`
  item, and logs only counts (R2, R11).
- `getToken` reads with `ConsistentRead` (R5).
- A retry of an "Emails not understood" entry whose stored email is missing answers `410`
  and deletes the entry, as one older than 30 days does (R2).
- The connections router answers `200 PurgeResult` to `DELETE /api/connections/{id}`, and
  serves `GET`/`DELETE /api/connections/gmail/emails` without matching `{id}` (R6).
- `access-labels.ts` gives each line of the wording table, singular and plural, and the
  three toasts for `left` = 0, > 0, and `null`. With a failed count, it gives the held line's
  error text and the Disconnect consequence without a number, and the page still renders
  Disconnect (research R7).
- `outbound-calls.test.ts` passes, and fails if a `fetch` is added to a file outside the
  allowed list or a dependency outside the reviewed list is added (R9, R10).
- The `infra` synth test finds an AES256 default encryption rule on the `raw-ingest` bucket,
  no table with SSE disabled, and an `ApiFn` policy that allows `s3:List*` on the bucket and
  `s3:DeleteObject*` on its objects (R8). It still finds no `AWS::SSM::Parameter`.

## 2. Deploy

The Data and Web stacks don't change. The Api stack changes the `raw-ingest` bucket's
encryption property (updated in place) and `ApiFn`'s code. Deploy as in 001's quickstart.

## 3. Scenarios on the deployed app

Keep the connection key when connecting during setup: row 4 sends a request with it, and it
is shown only once. Sign in as a test user with "BAC colones" (card `1111`) registered, one imported statement,
and a working Gmail connection whose script has forwarded at least one alert. Send one more
alert whose card is on no account, so that something waits under "Emails not understood".

| # | Steps | Expected | Spec |
|---|---|---|---|
| 1 | Open Connections | The Gmail section shows "Working", the last contact, the "Can read" line, "Holds {n} alert emails, the oldest from {date}", and the retention line. Statement import, manual entry, and "What the app doesn't have" follow, with the wording of the contract | Scenarios 1–3, FR-001–FR-004 |
| 2 | Choose Disconnect | The dialog states that new emails stop, that {n} alert emails will be deleted including those under Emails not understood, and what stays | Scenario 4, FR-006 |
| 3 | Confirm, noting the time | Toast "Disconnected. {n} alert emails deleted."; the section offers "Connect Gmail" and says "Holds no alert emails"; Past connections lists the key prefix with today's date; the review inbox no longer shows the not-understood email | Scenario 5, FR-005, FR-007 |
| 4 | Within 5 s of confirming, have the script send an alert, or `curl` `POST /ingest/gmail` with the key kept at setup | `401`; nothing recorded; the script's trigger stops | Scenario 6, SC-001, FR-008 |
| 5 | `<aws-env> aws s3 ls s3://<RawBucketName output>/raw/<sub>/` (the role can read the bucket) | No objects (or only one that arrived during step 3; see R3, shown on the page with "Delete them now") | FR-007 |
| 6 | Open the dashboard, transactions, and budgets; import a statement; add a transaction by hand | Every earlier figure is unchanged; the import and the entry succeed | Scenario 8, SC-004, FR-010 |
| 7 | Choose "Connect Gmail" | A new key is shown; the old key is still refused | Scenario 7, FR-009 |
| 8 | In a second tab still showing the old page, choose Disconnect on the old connection | "This connection was already disconnected."; the page shows the current state | Edge case, R4 |
| 9 | Disconnect a connection whose banner says it stopped | The stopped banner disappears from every page | Edge case |
| 9a | Connect Gmail again, have the script forward one alert, then choose "Delete them now" and confirm | The dialog says the connection keeps working; the count becomes "Holds no alert emails"; the next alert is still recorded | Scenario 9, FR-007a |
| 10 | Open Connections with no connection ever made (new test user) | "Bank emails can file themselves" and "Connect Gmail", with no held line and nothing suggesting the app is incomplete; the other three sections as usual | Edge case |

Record the results, with the time between confirming and the `401`, in the feature's
`demo.md`, as features 001 to 005 did.
