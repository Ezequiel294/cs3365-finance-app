# Contract: `/api/*` changes for Categorization and Rules

Extends [001's API contract](../../001-accounts-and-transaction-ingestion/contracts/api.md):
same authentication (Cognito ID token as bearer, `401` from API Gateway's JWT authorizer),
same error shape `{code, message, fields?}`, and Server Actions that return `{ok: true, data}`
or `{ok: false, code, message, fields}`. Request and response types are the Zod schemas and
types in `shared/`.

Routes marked **Δ** differ from, or are added to, the class diagram's routes table in this
pull request. `GET /api/settings` and `PUT /api/settings` are not built (feature 03).

## Types

```text
Category    = {id, name, scope: "global" | "user"}
Tag         = {id, name, scope: "user"}
Catalog     = {categories: Category[] (global then own, each by name), tags: Tag[] (by name)}
Rule        = {merchantKey, categoryId?, tagIds: string[], kind?, updatedAt}
Transaction = 001's Transaction + {categoryId?, tagIds, categorizedBy?: "user" | "rule", merchantKey?}
```

## Catalog (02-S02a)

| Route | Body / query | Success | Errors |
|---|---|---|---|
| `GET /api/catalog` | — | `200 Catalog` | |
| `POST /api/categories` | `NewCatalogEntry {name}` (trimmed, 1–40) | `201 Category` | `400 fields.name`; `409 fields.name` "You already have a category called {name}." (also for a built-in name) |
| `POST /api/tags` | `NewCatalogEntry {name}` | `201 Tag` | `400 fields.name`; `409 fields.name` "You already have a tag called {name}." |

## Transactions (02-S02, 02-S03, 02-S05)

| Route | Body / query | Success | Errors |
|---|---|---|---|
| `POST /api/transactions` | 001's `NewTransaction` + `{categoryId?, tagIds?}` **Δ**. Without `categoryId` the user's rule files it | `201 Transaction` | 001's; `400 fields.categoryId`/`fields.tagIds` unknown or another user's id, more than 20 tags |
| `GET /api/transactions?from&to` | — | `200 {transactions, latestMonthWithData}`; each transaction carries the fields above | 001's |
| `PATCH /api/transactions/{id}` | `TransactionChanges {categoryId?, tagIds?, kind?}`, at least one; no version **Δ** (research R5) | `200 {transaction, offerRule: {merchantKey} \| null}` **Δ** | `400 fields.categoryId` "A category can be changed but not removed." or unknown id; `400 fields.tagIds` unknown id or "A transaction can have up to 20 tags."; `400 fields.kind` not a type of this transaction's direction; `404` "This transaction no longer exists. Reload the page."; `409` "This transaction changed while you were saving. Reload and try again." (after one automatic retry) |

`offerRule` is set when the category or the kind changed and the transaction has a
`merchantKey`; the UI then asks the remember question (research R10). `DELETE
/api/transactions/{id}` keeps 001's contract and now also subtracts the transaction's
category and tag totals.

## Rules (02-S05)

| Route | Body / query | Success | Errors |
|---|---|---|---|
| `PUT /api/rules/{merchantKey}` | `RuleInput {categoryId?, tagIds (≤ 20), kind?}`, at least one of `categoryId` and `kind`; `merchantKey` URL-encoded | `200 {rule: Rule, filed: number}` **Δ** | `400` key not in normalized form; `400 fields.*` unknown ids, neither category nor kind, more than 20 tags |

`filed` is the number of transactions from that merchant that were waiting uncategorized and
left the "To categorize" list because of the new rule (Clarification 1): all of them for a
rule with a category; for a rule with only a type, those whose new type is not counted
(research R6). Transactions that already have a category are not changed.

## Review inbox (02-S06)

| Route | Body / query | Success | Errors |
|---|---|---|---|
| `GET /api/review` | — | `200 {uncategorized: Transaction[] (newest first), duplicates, unparsed, count}` **Δ** | |

`count` = `uncategorized.length + duplicates.length + unparsed.length`, the number the shell's
Review badge shows. Filing a row uses `PATCH /api/transactions/{id}` with `{categoryId}`.
001's merge, dismiss, and retry routes are unchanged.
