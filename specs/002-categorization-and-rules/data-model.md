# Data Model: Categorization and Rules

**Feature**: `specs/002-categorization-and-rules/spec.md` | **Date**: 2026-12-01

This feature extends the records of feature 001 ([001 data model](../001-accounts-and-transaction-ingestion/data-model.md))
and adds the `Aggregates` table. Keys are built only by `api/src/repositories/keys.ts`; every
item a user owns has `PK = USER#<userId>`. Money is integer minor units in the transaction's
own currency (constitution VI).

Differences from `docs/diagrams/class-diagram.md` are marked **Δ** and are applied to the
diagrams in this pull request. Each entity heading gives, in brackets, the class name that
`tasks.md` cites as `Entity.field` where it differs from the heading.

## Enumerations

| Name | Values |
|---|---|
| `CategorizedBy` **Δ** | `user`, `rule`; absent while the transaction has no category. The design's `global` value is dropped (no built-in rules) |
| `CatalogScope` | `global`, `user` |
| Kinds per direction **Δ** | `out`: `purchase`, `sinpe_sent`, `payment_sent`, `transfer`, `card_payment`; `in`: `income`, `sinpe_received`, `refund`, `transfer` (research R5) |

001's `TransactionKind` and `Flow` are unchanged. The spec and the screens call `kind` the
transaction's **type** ("Type" in the dialog); the word "kind" is never shown (class diagram
2b rule 10). The design's `TransactionStatus`
(`confirmed`, `pending_review`) is not stored: whether a transaction waits for a category is
the presence of its `uncategorized` index keys (research R2).

## Table `Transactions` (changed)

### Transaction — `SK = TXN#<localDate>#<id>`

Fields added to 001's Transaction:

| Field | Type | Rule |
|---|---|---|
| `categoryId` | string? | A built-in or the user's category id. Once set, can change but never back to empty (FR-007) |
| `tagIds` | string[] | The user's tag ids, no repeats, at most 20 (research R8); default `[]` |
| `categorizedBy` | `CategorizedBy`? | `user` when the user chose the category (dialog, review list, quick-add); `rule` when a rule set it; absent when there is no category (FR-024) |
| `merchantKey` | string? | `Normalizer.normalize(merchantRaw)` (research R4); absent when the result is empty. Written on every create, save, and merge |
| `uncatPK` / `uncatSK` | string? | Sparse GSI **uncategorized** **Δ**: `USER#<id>` / `<localDate>#<id>`, present exactly while `categoryId` is absent and `flow()` is not `excluded` (FR-013) |

Changed fields:

| Field | Change |
|---|---|
| `kind` | Can now be changed by the user, within the kinds of the transaction's direction (FR-007). A statement row's or alert's kind is replaced by its rule's `kind` when the rule has one; a manual entry's never is (FR-020) |
| `userSetFields` | Gains `categoryId`, `tagIds`, and `kind` when the user sets them, in the dialog, the review list, or the quick-add form. No automatic process changes a field listed here (FR-022) |

**Validation**: shared Zod `TransactionChanges {categoryId?: string, tagIds?: string[] (≤ 20,
unique), kind?: TransactionKind}` with at least one field; `categoryId` cannot be `null`.
`NewTransaction` gains `categoryId?` and `tagIds?` (≤ 20).

**Access patterns added**: query the **uncategorized** index by `uncatPK`, newest first
(`ScanIndexForward = false`), for the review list, its count, and the waiting transactions of
a merchant (filtered on `merchantKey`).

**State**:

```text
recorded ──(rule covers merchant)──────────────▶ filed by rule
recorded ──(no rule, counted)──▶ waiting (in uncategorized index)
waiting ──(user picks category)───────────────▶ filed by user
waiting ──("Always" saved for its merchant)───▶ filed by rule
waiting ──(type changed to transfer/card_payment)▶ not counted, not waiting
filed by rule ──(user changes category)───────▶ filed by user
filed (any) ──(user changes category)─────────▶ filed by user   (never back to waiting)
any ──(deleted, merged away)──────────────────▶ gone (rollups and index updated in the same write)
```

## Table `Aggregates` (new in this feature) **Δ**

On-demand, PITR, `RETAIN`, in `FinanceAppP3Data`. Only the category and tag rollups are
written in 002 (research R1).

### Category and tag rollup (`SpendingRollup`) — `SK = MONTH#<yyyy-mm>#CAT#<categoryId>#<currency>` or `MONTH#<yyyy-mm>#TAG#<tagId>#<currency>`

| Field | Type | Rule |
|---|---|---|
| `month` | `yyyy-mm` | From the transaction's `localDate` |
| `dimension` | `CAT` \| `TAG` | |
| `dimensionId` | string | Category or tag id |
| `currency` | `Currency` **Δ** | The transaction's currency; never converted |
| `expenseMinor` | integer **Δ** | Sum of `expense`-flow amounts minus `refund`-flow amounts (the design's `expenseCents` was USD) |
| `incomeMinor` | integer **Δ** | Sum of `income`-flow amounts |
| `count` | integer | Number of counted transactions (`expense`, `refund`, `income`) |

Written only with `ADD` in the same `TransactWriteItems` as the transaction (`RollupPlanner`,
research R1). `excluded`-flow transactions and transactions with no category write no `CAT`
item; tags follow the same flow rule. Items that fall to zero are left in place. `RETAIN`:
the totals of feature 03 and 04 read them.

## Table `Reference` (changed)

### Category — `PK = GLOBAL` or `USER#<id>`, `SK = CAT#<id>`

| Field | Type | Rule |
|---|---|---|
| `id` | string | Global: the fixed ids of class diagram §6 (`groceries` … `other`). User: ULID |
| `name` | string | 1–40 characters, trimmed; unique among the global categories and the user's own, ignoring case and surrounding spaces (FR-003) |
| `scope` | `CatalogScope` | `global` for the seeded sixteen, `user` otherwise |

The design's `archived` is not stored **Δ** (archiving is backlog). Global items are written
only by the deploy-time seed (research R9).

### Tag — `SK = TAG#<id>`

`{id (ULID), name (1–40, trimmed, unique among the user's tags ignoring case), scope: "user"}`.
There are no global tags. `archived` is not stored **Δ**.

### Rule — `SK = RULE#<merchantKey>`

| Field | Type | Rule |
|---|---|---|
| `merchantKey` | string | Normalized form (`normalize(key) === key`), non-empty |
| `categoryId` | string? | A built-in or the user's category |
| `tagIds` | string[] | The user's tags, ≤ 20 |
| `kind` | `TransactionKind`? | Applied to statement rows and alerts only (FR-020) |
| `updatedAt` | ISO string | |

At least one of `categoryId` and `kind`. One rule per merchant per user; a new "Always"
replaces it (FR-017). The design's `scope` and the `PK = GLOBAL` rules are dropped **Δ**.

## Relationships

```text
Transaction *──0..1 Category (built-in or own)
Transaction *──* Tag (own, ≤ 20)
Rule 1──1 merchantKey ──* Transaction (same normalized merchant)
Rule *──0..1 Category, Rule *──* Tag
SpendingRollup ── sums Transactions by month × category|tag × currency
```
