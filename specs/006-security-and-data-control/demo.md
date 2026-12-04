# Demo: Security and Data Control

Demo steps and measurements recorded at the end of each phase of [tasks.md](tasks.md).
Commands that talk to AWS use the variables of `docs/aws-environment.md`, written here as
`<aws-env>`. Signed-in flows were checked by invoking `ApiFn` directly with synthetic user
ids (`synthetic-p3-006…`), because the agent's role cannot create Cognito users (as in the
demos of [001](../001-accounts-and-transaction-ingestion/demo.md) to
[005](../005-multi-currency-and-fx/demo.md)). Disconnect and "Delete them now" delete held
emails, so they were run only for those synthetic users; the one real user's data was never
read or changed. Lambda times are the `Duration` of the function's own `REPORT` log line:
this machine's calls to AWS are slow.

## Phase 1: Setup

What it shows: the design documents match the plan before any code (T001–T005). The 06-S02
sequence diagram reads `GET /api/connections` and `GET /api/connections/gmail/emails` in
parallel, shows the held count, states the count in the Disconnect confirmation, and makes
`revoke` the `TransactWriteItems` (delete `TOKEN#hash`, `CONN#` `REVOKED`) followed by
`purgeHeldEmails` (`ListObjectsV2`, `DeleteObjects`, query and `BatchWriteItem` delete of
`UNPARSED#`), returning `200 {deleted, left}`, with an `alt` for `left > 0` and "Delete them
now", and the old key's `401` read with `ConsistentRead`. The sequences README has the new
06-S02 row and the `S3 raw-ingest` row. The class diagram has the Connections page's seven
sections and wording (§2d), the two new routes (§3a), `MissingObjectError`, the store and
repository methods (§3c), `heldEmails`, `purgeHeldEmails`, `HeldEmails`, `PurgeResult`, and
`ConnectionService --> RawObjectStore` (§5b), the notes on `revoke` and `retry`, and the
paragraph on module 06. The architecture diagram has the `apifn → s3raw` label, SSE-S3
(AES-256) on `raw-ingest`, and the note on the tables' default AES-256 encryption with no
KMS key. All Mermaid blocks of `docs/diagrams/` parse (`mermaid@11` with `jsdom`,
`mermaid.parse` per block, a scratch script outside the repository): 63 blocks, 0 failures.

## Phase 2: Foundational

What it shows: feature 005 is done, so 006 starts from a working app (T006).

- **Baseline commit**: `ea18873` (branch `feature/006-security-and-data-control`), based on
  `006694b`, the tip of `feature/005-multi-currency-and-fx`, which is merged into `main` as
  `e3af2eb`.
- `specs/005-multi-currency-and-fx/tasks.md`: every task is checked or moved to the backlog
  (`TECH-11`) except **T045a** (SC-006's browser timing, superseded by its T048, which timed
  the estimate on the deployed stack) and **T046** (reading the BCCR terms of use, for a
  person). Both are known and outside 006: neither touches the Gmail connection, the
  `raw-ingest` bucket, or the Connections page that 06-S02 builds on. The older open tasks
  (001 T171, 004 T061) are phone timings for a person and are equally unrelated.
- `npx vitest run`: 111 files, 821 tests, all pass. `npm run typecheck`: clean (app, `api`,
  `infra`).
- The stacks are deployed in `us-east-2`: `FinanceAppP3Data` (`UPDATE_COMPLETE`, last
  updated 2026-12-02 17:05 UTC), `FinanceAppP3Api` and `FinanceAppP3Web`
  (`UPDATE_COMPLETE`, 2026-12-03 16:41 UTC, by 005's convergence deploy).
