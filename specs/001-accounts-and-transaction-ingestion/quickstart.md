# Quickstart: Accounts and Transaction Ingestion

How to prove feature 001 works: automated tests locally, then the story scenarios on the
deployed app. Routes are in [contracts/api.md](contracts/api.md) and
[contracts/gmail-ingest.md](contracts/gmail-ingest.md); records in
[data-model.md](data-model.md).

## Prerequisites

- Node.js 24 (`mise.toml`), npm, no Docker.
- Every npm project (root, `api/`, `infra/`) has an `.npmrc` with
  `registry=https://registry.npmjs.org/`.
- Deploys only: the AWS variables from `docs/aws-environment.md` in front of every `aws` or
  `npx cdk` command (written below as `<aws-env>`). Never open or print the credential files.

## 1. Install and run the automated tests

```sh
npm install                 # root workspace: app, api, infra
npm test                    # Vitest: shared, api (unit + golden), app/lib, infra (synth)
npm run test -- golden      # only the bank-sample golden tests
npm run typecheck
```

Expected:

- Golden tests pass for all four samples with the results of `bank-formats.md` §5 and §6c:
  BAC statement 65 rows (58 transfers, totals match `Total, 61, 2032.43, 4, 1913.67`);
  BN statement 5 rows (totals match `TOTAL;1,304.65;1,305.00`); BAC alert ₡2,000.00 at
  `FM ESC AVENIDA ESCAZU`, card 1111; BN alert ₡113.00 at `TRANSPORTES JACO CENTRAL CR`,
  card 2222.
- The `infra` synth test finds no `AWS::SSM::Parameter` in any template.

## 2. Deploy

Deploys run on Keisy's machine with the `finance-agent` profile (`docs/aws-environment.md`).

```sh
cd infra
<aws-env> aws sts get-caller-identity      # ARN must contain assumed-role/FinanceAgentDevRole
<aws-env> npx cdk synth                    # confirm no AWS::SSM::Parameter
<aws-env> npx cdk deploy --all --require-approval never > ../.part3-notes/deploy.log 2>&1
```

Run the deploy in the background; the first web deploy takes 10–20 minutes. Never start a
second deploy while one runs. The stack outputs give the CloudFront URL and the API URL.

## 3. Local development against the deployed API

```sh
API_BASE_URL=<api url> COGNITO_CLIENT_ID=<client id> COGNITO_REGION=us-east-2 npm run dev
```

`http://localhost:3000` is allowed by the upload bucket's CORS rule.

## 4. Story scenarios on the deployed app

Sign up at `/sign-up` with a new email, confirm the code, and sign in. Then:

| Story | Steps | Expected |
|---|---|---|
| 01-S02a | Accounts → "Add an account" four times with the accounts of `docs/samples/README.md`; then add card 1111 to "BN colones" | The four accounts are listed; the last save is refused with "Card 1111 is already on BAC colones." |
| 01-S03 | From Accounts, "Add transaction", type only `5000`, save | Dialog closes on Accounts, toast "Transaction saved"; Transactions shows ₡5,000 money out today on the preselected account |
| 01-S03 (no account) | New user, "Add transaction" | Asked to add an account first; after saving it the entry continues |
| 01-S05 | "Add transaction" → "Money in", BAC colones, `250`, currency USD, a past date | Listed as money in, $250.00, that date; not in the spent total |
| 01-S02 | Import → BAC dólares → `bac-statement-usd.csv` | Result: 65 imported, 58 between your accounts, 0 merged, 0 already imported, "Totals match the statement" |
| 01-S02 | Import → BN dólares → `bn-statement-usd.csv`; then the same file again | 5 imported, totals match; the second time "This file was already imported." with a link |
| 01-S02 | Import the BN file into BAC colones | Refused: "This is a Banco Nacional statement, but the account BAC colones is at BAC." Nothing imported |
| 01-S10 | Open the ₡5,000 transaction → Delete → confirm | The confirmation names ₡5,000, its description, and today; the row disappears without reload |
| 01-S10 | Only if a second, overlapping BN export is available: delete one row of the first import, then import the second export. Otherwise this is covered by the unit test of re-importing a deleted row (the same file is refused as already imported) | The deleted row does not come back; it counts as already imported |
| 01-S08 | Connections → "Connect Gmail"; follow the three steps in the Google account of a team member whose BAC or Banco Nacional card sends alerts there; make a small card purchase, or wait for the next real alert | Key shown once; status Working after `setup()`; within 15 minutes the purchase appears on the account holding that card. The sample alerts are checked by the golden tests: a forwarded email comes from the user's own address and carries no bank signature, so it is rejected |
| 01-S08c | Remove the card from its account before the next real alert arrives; then add it back and "Try again" | Review → "Emails not understood": "Card ending {last4} isn't linked to an account…"; after retry the purchase is recorded |
| 01-S08 | Connections → "Disconnect" → confirm; run the script | Status Disconnected; the script's next call gets `401` and removes its trigger |
| 01-S04 | Add by hand the amount of a purchase that arrived by alert, on the same account and currency, dated two days before it | Review → "Possible duplicates" shows the pair; "Different purchases, keep both" removes it and it never returns |
| 01-S09 | Stop the script's trigger and wait 24 hours (or set `lastSeenAt` back in a test account) | Every page shows "Bank emails stopped arriving on {date}." with Reconnect; Reconnect shows a new key and the old one is refused |

Check each page at 360 px wide: nothing scrolls sideways, and loading, empty, and error
states appear.
