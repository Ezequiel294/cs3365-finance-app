import { isKindAllowed } from "@shared/kinds";
import { flow } from "@shared/money";
import type { NewTransaction, TransactionChanges } from "@shared/schemas/transaction";
import type { Category, Rule, Tag, Transaction } from "@shared/types";
import { Normalizer } from "../categorize/normalizer";
import { ulid } from "ulid";
import type { Clock } from "../clock";
import { ConflictError, NotFoundError, ValidationError } from "../errors";
import { failedConditionIndexes, isConditionFailure } from "../repositories/dynamo-store";
import type { TransactItem } from "../repositories/dynamo-store";
import type { AggregateStore } from "../repositories/aggregate-repository";
import type { TransactionStore } from "../repositories/transaction-repository";
import type { ParsedTransaction } from "../ingest/types";
import { RollupPlanner } from "../rollups/rollup-planner";

/** What the service needs from the reference repository. */
export interface AccountCounter {
  getAccount(userId: string, id: string): Promise<{ id: string; currency: string } | undefined>;
  accountCountItem(userId: string, accountId: string, delta: number): TransactItem;
}

export interface TransactionWriteStore {
  transactWrite(items: TransactItem[]): Promise<void>;
}

export interface DuplicateMatchLike {
  findMatch(userId: string, candidate: ParsedTransaction & { id?: string }): Promise<{ type: "exact" | "near" | "none"; existing?: Transaction }>;
}

/** The catalog lookups that validate the ids of a filing (research R5, FR-012). */
export interface CatalogLookup {
  getCategories(userId: string, ids: string[]): Promise<Category[]>;
  getTags(userId: string, ids: string[]): Promise<Tag[]>;
}

export interface TransactionServiceDeps {
  reference: AccountCounter;
  /** Defaults to `reference` when it has the catalog lookups (ReferenceRepository does). */
  catalog?: CatalogLookup;
  transactions: TransactionStore;
  store: TransactionWriteStore;
  /** The user's rule for a manual entry; defaults to `reference` when it has `getRule`. */
  rules?: { getRule(userId: string, merchantKey: string): Promise<Rule | undefined> };
  /** Category and tag rollups; without it no rollup items are written (001's tests). */
  aggregates?: AggregateStore;
  clock: Clock;
  newId?: () => string;
  matcher?: DuplicateMatchLike;
  /** The backoff between TransactionConflict retries (research R8); replaced in tests. */
  sleep?: (ms: number) => Promise<void>;
}

/** What `update` returns (contracts/api.md PATCH). `offerRule` is set by 02-S05. */
export interface UpdateResult {
  transaction: Transaction;
  offerRule: { merchantKey: string } | null;
}

const MESSAGES = {
  removed: "A category can be changed but not removed.",
  category: "Choose a category from the list.",
  tags: "Choose tags from the list.",
  kind: { out: "Choose a type for money out.", in: "Choose a type for money in." },
  gone: "This transaction no longer exists. Reload the page.",
  changed: "This transaction changed while you were saving. Reload and try again.",
};

/** DynamoDB's limit on the items of one TransactWriteItems (research R8). */
const MAX_WRITE_ITEMS = 100;

/** Retries of a write cancelled by a TransactionConflict on a shared rollup item (research R8). */
const CONFLICT_RETRIES = 5;

function isTransactionConflict(e: unknown): boolean {
  const err = e as { name?: string; CancellationReasons?: { Code?: string }[] };
  if (err?.name === "TransactionConflictException") return true;
  if (err?.name !== "TransactionCanceledException") return false;
  const codes = (err.CancellationReasons ?? []).map((r) => r?.Code);
  return codes.includes("TransactionConflict") && !codes.includes("ConditionalCheckFailed");
}

/** A cancelled write whose version condition (item 0) failed. */
function isVersionFailure(e: unknown): boolean {
  if ((e as { name?: string })?.name === "ConditionalCheckFailedException") return true;
  return failedConditionIndexes(e).includes(0);
}

/** What saving a parsed row or alert did, and the id of the transaction saved or merged into. */
export interface SaveResult {
  status: "saved" | "merged";
  near: boolean;
  transactionId: string;
}

/** Thrown when a source's claim already exists, so the pipeline counts the row as already imported. */
export class AlreadyClaimedError extends Error {
  constructor() {
    super("already claimed");
    this.name = "AlreadyClaimedError";
  }
}

/** Manual entry, statement rows, and alerts all end here (class diagram 4). */
export class TransactionService {
  private readonly ref: AccountCounter;
  private readonly txns: TransactionStore;
  private readonly store: TransactionWriteStore;
  private readonly clock: Clock;
  private readonly newId: () => string;

  private readonly catalog?: CatalogLookup;
  private readonly rules?: { getRule(userId: string, merchantKey: string): Promise<Rule | undefined> };
  private readonly aggregates?: AggregateStore;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(deps: TransactionServiceDeps) {
    this.ref = deps.reference;
    this.txns = deps.transactions;
    this.store = deps.store;
    this.clock = deps.clock;
    this.newId = deps.newId ?? ulid;
    this.matcher = deps.matcher;
    const ref = deps.reference as Partial<CatalogLookup>;
    this.catalog = deps.catalog ?? (ref.getCategories && ref.getTags ? (ref as CatalogLookup) : undefined);
    this.aggregates = deps.aggregates;
    const withRules = deps.reference as Partial<{ getRule(userId: string, merchantKey: string): Promise<Rule | undefined> }>;
    this.rules = deps.rules ?? (withRules.getRule ? (withRules as { getRule(userId: string, merchantKey: string): Promise<Rule | undefined> }) : undefined);
    this.sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  private readonly matcher?: DuplicateMatchLike;

  /**
   * Every write of a transaction ends here (research R1, R8): `items` plus the netted rollup
   * deltas of `old` → `next` in one TransactWriteItems, retried up to 5 times with 25–400 ms
   * jittered backoff when DynamoDB cancels it for a TransactionConflict.
   */
  private async write(userId: string, old: Transaction | Transaction[] | undefined, next: Transaction | Transaction[] | undefined, items: TransactItem[]): Promise<void> {
    const all = [...items, ...(this.aggregates?.addItems(userId, RollupPlanner.plan(old, next)) ?? [])];
    for (let attempt = 0; ; attempt++) {
      try {
        await this.store.transactWrite(all);
        return;
      } catch (e) {
        if (!isTransactionConflict(e) || attempt >= CONFLICT_RETRIES) throw e;
        await this.sleep(Math.min(400, 25 * 2 ** attempt) * (0.5 + Math.random() / 2));
      }
    }
  }

  /** Refuses a category or tag that does not exist or is another user's (FR-012, research R5). */
  private async assertCatalog(userId: string, categoryId: string | undefined, tagIds: string[] | undefined): Promise<void> {
    const fields: Record<string, string> = {};
    if (categoryId !== undefined) {
      const found = this.catalog ? await this.catalog.getCategories(userId, [categoryId]) : [];
      if (found.length !== 1) fields.categoryId = MESSAGES.category;
    }
    if (tagIds && tagIds.length > 0) {
      const unique = [...new Set(tagIds)];
      const found = this.catalog ? await this.catalog.getTags(userId, unique) : [];
      if (found.length !== unique.length) fields.tagIds = MESSAGES.tags;
    }
    if (Object.keys(fields).length) throw new ValidationError("Check the highlighted fields.", fields);
  }

  /** Manual entry (01-S03, 01-S05): purchase for money out, income for money in. */
  async create(userId: string, input: NewTransaction): Promise<Transaction> {
    const accountExists = await this.ref.getAccount(userId, input.accountId);
    if (!accountExists) throw new NotFoundError("That account no longer exists.");
    await this.assertCatalog(userId, input.categoryId, input.tagIds);
    const handTags = (input.tagIds?.length ?? 0) > 0;

    const txn: Transaction = {
      id: this.newId(),
      accountId: input.accountId,
      localDate: input.localDate,
      direction: input.direction,
      kind: input.direction === "in" ? "income" : "purchase",
      currency: input.currency,
      amountMinor: input.amountMinor,
      ...(input.merchantRaw ? { merchantRaw: input.merchantRaw } : {}),
      sources: ["manual"],
      sourceRefs: {},
      declinedDuplicateIds: [],
      userSetFields: [...(input.merchantRaw ? ["merchantRaw"] : []), ...(input.categoryId ? ["categoryId"] : []), ...(handTags ? ["tagIds"] : [])],
      createdAt: this.clock.now().toISOString(),
      version: 1,
      tagIds: input.tagIds ?? [],
      // A category chosen in the form is set by hand (research R3).
      ...(input.categoryId ? { categoryId: input.categoryId, categorizedBy: "user" as const } : {}),
    };

    if (this.matcher) {
      const match = await this.matcher.findMatch(userId, { ...toCandidate(txn), id: txn.id });
      if (match.type === "near" && match.existing) {
        this.flagNear(txn, match.existing.id);
        txn.reviewPK = `USER#${userId}`;
      }
    }
    setMerchantKey(txn);
    // "Choose automatically": the user's rule gives the category and its tags, never its kind;
    // tags chosen in the form stay (research R3, FR-020).
    if (!input.categoryId && txn.merchantKey && this.rules) {
      const rule = await this.rules.getRule(userId, txn.merchantKey);
      if (rule?.categoryId) {
        txn.categoryId = rule.categoryId;
        txn.categorizedBy = "rule";
        if (!handTags) txn.tagIds = [...rule.tagIds];
      }
    }
    setIndexKeys(userId, txn);
    await this.write(userId, undefined, txn, [this.txns.putItem(userId, txn), this.ref.accountCountItem(userId, input.accountId, 1)]);
    return txn;
  }

  /** The ingest save path: merges an exact match, flags a near one, else saves (01-S04). */
  async saveParsed(userId: string, parsed: ParsedTransaction, extraItems: TransactItem[] = []): Promise<SaveResult> {
    const match = this.matcher ? await this.matcher.findMatch(userId, parsed) : { type: "none" as const };
    return this.saveMatched(userId, parsed, match, extraItems);
  }

  /** The account's transactions in [from, to], loaded once for an import's in-memory matching (research R10). */
  async nearby(userId: string, accountId: string, from: string, to: string): Promise<Transaction[]> {
    return this.txns.findNear(userId, accountId, from, to);
  }

  /** Saves a statement row against a match the caller already made in memory (research R10). */
  async saveMatched(userId: string, parsed: ParsedTransaction, match: { type: "exact" | "near" | "none"; existing?: Transaction }, extraItems: TransactItem[] = []): Promise<SaveResult> {
    if (match.type === "exact" && match.existing) {
      await this.mergeIntoExisting(userId, match.existing, parsed, extraItems);
      return { status: "merged", near: false, transactionId: match.existing.id };
    }
    const txn = this.buildFromParsed(userId, parsed);
    if (match.type === "near" && match.existing) this.flagNear(txn, match.existing.id);
    await this.saveBuilt(userId, txn, extraItems);
    return { status: "saved", near: match.type === "near", transactionId: txn.id };
  }

  /**
   * Saves several new statement rows in one write (research R8): each row's TXN# item and its
   * extra items (the row claim), plus the rows' netted rollup items once. The caller keeps the
   * write within 100 items. A refused condition (a row claimed before) is an
   * AlreadyClaimedError for the whole batch, which the caller writes again row by row.
   */
  async saveBatch(userId: string, rows: { parsed: ParsedTransaction; near?: Transaction; extraItems: TransactItem[] }[]): Promise<SaveResult[]> {
    const built = rows.map((r) => {
      const txn = this.buildFromParsed(userId, r.parsed);
      if (r.near) this.flagNear(txn, r.near.id);
      if (txn.reviewSK) txn.reviewPK = `USER#${userId}`;
      setMerchantKey(txn);
      setIndexKeys(userId, txn);
      return txn;
    });
    const items = built.flatMap((txn, i) => [this.txns.putItem(userId, txn), ...rows[i].extraItems]);
    try {
      await this.write(userId, undefined, built, items);
    } catch (e) {
      if (isConditionFailure(e) && !isTransactionConflict(e)) throw new AlreadyClaimedError();
      throw e;
    }
    return built.map((txn, i) => ({ status: "saved" as const, near: Boolean(rows[i].near), transactionId: txn.id }));
  }

  private flagNear(txn: Transaction, existingId: string): void {
    txn.possibleDuplicateOf = existingId;
    txn.reviewSK = `DUPLICATE#${txn.localDate}#${txn.id}`;
    // reviewPK (USER#<userId>) is set by the caller, which knows the user.
  }

  private async mergeIntoExisting(userId: string, existing: Transaction, parsed: ParsedTransaction, extraItems: TransactItem[]): Promise<void> {
    const sources = [...new Set([...existing.sources, parsed.source])];
    const merged: Transaction = {
      ...existing,
      sources,
      sourceRefs: { ...existing.sourceRefs, ...(parsed.source === "csv" ? { csv: parsed.sourceRef } : { gmail: parsed.sourceRef }) },
      statementRef: existing.statementRef ?? parsed.statementRef,
      occurredAt: existing.occurredAt ?? parsed.occurredAt,
      // A type set by hand stays (research R7, FR-022); otherwise the statement row's.
      kind: !existing.userSetFields.includes("kind") && parsed.source === "csv" ? parsed.kind : existing.kind,
      tagIds: existing.tagIds ?? [],
      version: existing.version + 1,
    };
    // Research R7: a category or tags set by hand stay; otherwise the side with a category (the
    // existing one if both), and the existing tags then the row's, up to 20.
    if (!existing.categoryId && parsed.categoryId) {
      merged.categoryId = parsed.categoryId;
      merged.categorizedBy = parsed.categorizedBy ?? "rule";
    }
    if (!existing.userSetFields.includes("tagIds") && parsed.tagIds?.length) {
      merged.tagIds = [...new Set([...(existing.tagIds ?? []), ...parsed.tagIds])].slice(0, MAX_TAGS);
    }
    // R3 merged fields: a merchant set by hand stays; otherwise the alert's, which a BN
    // statement may have cut at 30 characters (FR-027).
    if (!existing.userSetFields.includes("merchantRaw") && parsed.source === "gmail" && parsed.merchantRaw) merged.merchantRaw = parsed.merchantRaw;
    setMerchantKey(merged);
    setIndexKeys(userId, merged);
    await this.write(userId, existing, merged, [this.txns.updateItem(userId, merged, existing.version), ...extraItems]);
  }

  private buildFromParsed(userId: string, parsed: ParsedTransaction): Transaction {
    void userId;
    return {
      id: this.newId(),
      accountId: parsed.accountId,
      localDate: parsed.localDate,
      ...(parsed.occurredAt ? { occurredAt: parsed.occurredAt } : {}),
      direction: parsed.direction,
      kind: parsed.kind,
      currency: parsed.currency,
      amountMinor: parsed.amountMinor,
      ...(parsed.merchantRaw ? { merchantRaw: parsed.merchantRaw } : {}),
      ...(parsed.statementRef ? { statementRef: parsed.statementRef } : {}),
      sources: [parsed.source],
      sourceRefs: parsed.source === "csv" ? { csv: parsed.sourceRef } : parsed.source === "gmail" ? { gmail: parsed.sourceRef } : {},
      declinedDuplicateIds: [],
      userSetFields: [],
      createdAt: this.clock.now().toISOString(),
      version: 1,
      tagIds: parsed.tagIds ? [...parsed.tagIds] : [],
      ...(parsed.categoryId ? { categoryId: parsed.categoryId, categorizedBy: parsed.categorizedBy ?? ("rule" as const) } : {}),
    };
  }

  private async saveBuilt(userId: string, txn: Transaction, extraItems: TransactItem[]): Promise<void> {
    if (txn.reviewSK) txn.reviewPK = `USER#${userId}`;
    setMerchantKey(txn);
    setIndexKeys(userId, txn);
    const items = [this.txns.putItem(userId, txn), ...extraItems];
    try {
      await this.write(userId, undefined, txn, items);
    } catch (e) {
      if (isConditionFailure(e) && !isTransactionConflict(e)) {
        const failed = failedConditionIndexes(e);
        if (failed.length === 0 || failed.some((i) => i >= 1)) throw new AlreadyClaimedError();
      }
      throw e;
    }
  }

  /**
   * Deletes a transaction (01-S10, research R5): one write that removes the TXN# item with its
   * version, decrements the account counter, and clears possibleDuplicateOf on its partner.
   * The ROWFP#/MSG# claims are kept, so a re-import or re-sent email does not bring it back.
   */
  async delete(userId: string, id: string, version: number): Promise<void> {
    const txn = await this.txns.get(userId, id);
    if (!txn) throw new NotFoundError("That transaction no longer exists.");
    const items: TransactItem[] = [
      this.txns.deleteItem(userId, { ...txn, version }),
      this.ref.accountCountItem(userId, txn.accountId, -1),
    ];
    // Clear the flag of every transaction proposed as a duplicate of this one. A near match flags
    // only the newer side, so the flagged one is found through the review index (FR-035, R5).
    const pointing = (await this.txns.listReview(userId)).filter((t) => t.id !== id && t.possibleDuplicateOf === id);
    for (const partner of pointing) {
      const cleared = { ...partner, version: partner.version + 1 };
      delete cleared.possibleDuplicateOf;
      delete cleared.reviewPK;
      delete cleared.reviewSK;
      items.push(this.txns.updateItem(userId, cleared, partner.version));
    }
    try {
      // The category and tag totals lose its contribution in the same write (research R7).
      await this.write(userId, txn, undefined, items);
    } catch (e) {
      if (isConditionFailure(e)) throw new ConflictError("This transaction changed since you opened it. Reload and try again.");
      throw e;
    }
  }

  /** Merges a possible-duplicate pair (01-S04, research R3 "Merged fields"). */
  async merge(userId: string, keepId: string, dropId: string, versions: { keep: number; drop: number }): Promise<Transaction> {
    const keep = await this.txns.get(userId, keepId);
    const drop = await this.txns.get(userId, dropId);
    if (!keep || !drop) throw new NotFoundError("One of these transactions no longer exists.");

    const union = <T>(a: T[], b: T[]): T[] => [...new Set([...a, ...b])];
    const merchantRaw = pickMerchant(keep, drop);
    const merged: Transaction = {
      ...keep,
      sources: union(keep.sources, drop.sources),
      sourceRefs: { ...drop.sourceRefs, ...keep.sourceRefs, ...(keep.sourceRefs.csv || drop.sourceRefs.csv ? { csv: keep.sourceRefs.csv ?? drop.sourceRefs.csv } : {}), ...(keep.sourceRefs.gmail || drop.sourceRefs.gmail ? { gmail: keep.sourceRefs.gmail ?? drop.sourceRefs.gmail } : {}) },
      userSetFields: union(keep.userSetFields, drop.userSetFields),
      declinedDuplicateIds: union(keep.declinedDuplicateIds, drop.declinedDuplicateIds),
      occurredAt: keep.occurredAt ?? drop.occurredAt,
      statementRef: keep.statementRef ?? drop.statementRef,
      kind: drop.sources.includes("csv") ? drop.kind : keep.kind,
      version: versions.keep + 1,
    };
    if (merchantRaw !== undefined) merged.merchantRaw = merchantRaw;
    applyMergedFiling(merged, keep, drop);
    setMerchantKey(merged);
    setIndexKeys(userId, merged);
    delete merged.possibleDuplicateOf;
    delete merged.reviewPK;
    delete merged.reviewSK;

    try {
      // Both sides' contributions out, the merged one in, netted per key (research R1, R7).
      await this.write(userId, [keep, drop], merged, [
        this.txns.updateItem(userId, merged, versions.keep),
        this.txns.deleteItem(userId, { ...drop, version: versions.drop }),
        this.ref.accountCountItem(userId, drop.accountId, -1),
      ]);
    } catch (e) {
      // A version condition failed: one side changed since the pair was shown (contracts/api.md 409).
      if (isConditionFailure(e)) throw new ConflictError("One of these transactions changed since you opened it. Reload and try again.");
      throw e;
    }
    return merged;
  }

  /**
   * Edits category, tags, and type (02-S02, research R5). The edit applies to the latest
   * version: a failed version condition re-reads and applies it once more; a second failure is
   * a 409 and a missing transaction a 404 (spec Edge Cases).
   */
  async update(userId: string, id: string, changes: TransactionChanges, by: "user"): Promise<UpdateResult> {
    void by;
    if ((changes as { categoryId?: unknown }).categoryId === null) throw new ValidationError("Check the highlighted fields.", { categoryId: MESSAGES.removed });
    await this.assertCatalog(userId, changes.categoryId, changes.tagIds);
    for (let attempt = 0; ; attempt++) {
      const current = await this.txns.get(userId, id);
      if (!current) throw new NotFoundError(MESSAGES.gone);
      if (changes.kind !== undefined && !isKindAllowed(current.direction, changes.kind)) {
        throw new ValidationError("Check the highlighted fields.", { kind: MESSAGES.kind[current.direction] });
      }
      const next = applyChanges(current, changes);
      // Transactions saved before 002 get their merchant key on their first edit (research R6).
      setMerchantKey(next);
      setIndexKeys(userId, next);
      try {
        await this.write(userId, current, next, [this.txns.updateItem(userId, next, current.version)]);
        // The remember question is offered when the category or type changed (FR-016).
        const corrected = next.categoryId !== current.categoryId || next.kind !== current.kind;
        return { transaction: next, offerRule: corrected && next.merchantKey ? { merchantKey: next.merchantKey } : null };
      } catch (e) {
        if (!isVersionFailure(e)) throw e;
        if (attempt >= 1) throw new ConflictError(MESSAGES.changed);
      }
    }
  }

  /**
   * Files the merchant's waiting transactions by a rule just saved (research R6, FR-018) and
   * returns how many left the "To categorize" list. Only the uncategorized index is read, so a
   * transaction that already has a category is never changed. Writes go in chunks of at most
   * 100 items (TXN# updates plus the chunk's netted rollup keys); a chunk whose version
   * condition fails is retried once from a fresh read.
   */
  async fileWaiting(userId: string, rule: Rule): Promise<number> {
    const waiting = (await this.txns.listUncategorized(userId)).filter((t) => (t.merchantKey ?? Normalizer.normalize(t.merchantRaw)) === rule.merchantKey);
    let filed = 0;
    let chunk: Transaction[] = [];
    const flush = async () => {
      if (chunk.length) filed += await this.fileChunk(userId, rule, chunk);
      chunk = [];
    };
    for (const t of waiting) {
      const candidate = [...chunk, t];
      const planned = candidate.map((c) => fileByRule(userId, c, rule)).filter((p): p is { old: Transaction; next: Transaction } => Boolean(p));
      const size = planned.length + RollupPlanner.plan(planned.map((p) => p.old), planned.map((p) => p.next)).length;
      if (size > MAX_WRITE_ITEMS && chunk.length) {
        await flush();
        chunk = [t];
      } else {
        chunk = candidate;
      }
    }
    await flush();
    return filed;
  }

  private async fileChunk(userId: string, rule: Rule, chunk: Transaction[]): Promise<number> {
    let current = chunk;
    for (let attempt = 0; ; attempt++) {
      const planned = current.map((t) => fileByRule(userId, t, rule)).filter((p): p is { old: Transaction; next: Transaction } => Boolean(p));
      if (planned.length === 0) return 0;
      try {
        await this.write(userId, planned.map((p) => p.old), planned.map((p) => p.next), planned.map((p) => this.txns.updateItem(userId, p.next, p.old.version)));
        return planned.filter((p) => p.old.uncatPK && !p.next.uncatPK).length;
      } catch (e) {
        if (attempt >= 1 || !isConditionFailure(e) || isTransactionConflict(e)) throw e;
        // Fresh read: drop the ones deleted or filed since (they no longer wait).
        const fresh = await Promise.all(current.map((t) => this.txns.get(userId, t.id)));
        current = fresh.filter((t): t is Transaction => Boolean(t && !t.categoryId));
      }
    }
  }

  /** Adds `delta` to an account's transactionCount in one write (research R6, import end). */
  async bumpAccount(userId: string, accountId: string, delta: number): Promise<void> {
    await this.store.transactWrite([this.ref.accountCountItem(userId, accountId, delta)]);
  }

  /**
   * Saves a parsed statement row or alert. `extraItems` are conditional writes that must
   * succeed with the transaction (the CSV row claim). A failed claim throws
   * AlreadyClaimedError (not an HTTP error); the account counter is updated by the caller.
   */
  async save(userId: string, parsed: ParsedTransaction, extraItems: TransactItem[] = []): Promise<Transaction> {
    const txn: Transaction = {
      id: this.newId(),
      accountId: parsed.accountId,
      localDate: parsed.localDate,
      ...(parsed.occurredAt ? { occurredAt: parsed.occurredAt } : {}),
      direction: parsed.direction,
      kind: parsed.kind,
      currency: parsed.currency,
      amountMinor: parsed.amountMinor,
      ...(parsed.merchantRaw ? { merchantRaw: parsed.merchantRaw } : {}),
      ...(parsed.statementRef ? { statementRef: parsed.statementRef } : {}),
      sources: [parsed.source],
      sourceRefs: parsed.source === "csv" ? { csv: parsed.sourceRef } : parsed.source === "gmail" ? { gmail: parsed.sourceRef } : {},
      declinedDuplicateIds: [],
      userSetFields: [],
      createdAt: this.clock.now().toISOString(),
      version: 1,
    };
    const items = [this.txns.putItem(userId, txn), ...extraItems];
    try {
      await this.store.transactWrite(items);
    } catch (e) {
      // The row claim (the last extra item) already exists: the row was imported before.
      if (isConditionFailure(e)) {
        const failed = failedConditionIndexes(e);
        if (failed.length === 0 || failed.some((i) => i >= 1)) throw new AlreadyClaimedError();
      }
      throw e;
    }
    return txn;
  }
}

/**
 * The sparse `uncategorized` index keys (research R2, FR-013): present exactly while the
 * transaction has no category and counts as spending or income.
 */
export function setIndexKeys(userId: string, t: Transaction): void {
  if (!t.categoryId && flow(t.kind) !== "excluded") {
    t.uncatPK = `USER#${userId}`;
    t.uncatSK = `${t.localDate}#${t.id}`;
  } else {
    delete t.uncatPK;
    delete t.uncatSK;
  }
}

/** `merchantKey` from the merchant text (research R4); absent when it normalizes to nothing. */
export function setMerchantKey(t: Transaction): void {
  const key = Normalizer.normalize(t.merchantRaw);
  if (key) t.merchantKey = key;
  else delete t.merchantKey;
}

/**
 * A waiting transaction filed by a rule (research R6): the rule's category with categorizedBy
 * "rule"; its tags unless the user set tags by hand; its kind unless the transaction has a
 * manual source or the user set its kind. Undefined when the rule changes nothing.
 */
function fileByRule(userId: string, t: Transaction, rule: Rule): { old: Transaction; next: Transaction } | undefined {
  if (t.categoryId) return undefined;
  const next: Transaction = { ...t, tagIds: t.tagIds ?? [], merchantKey: rule.merchantKey, version: t.version + 1 };
  let changed = false;
  if (rule.categoryId) {
    next.categoryId = rule.categoryId;
    next.categorizedBy = "rule";
    if (!t.userSetFields.includes("tagIds")) next.tagIds = [...rule.tagIds];
    changed = true;
  }
  if (rule.kind && !t.sources.includes("manual") && !t.userSetFields.includes("kind") && isKindAllowed(t.direction, rule.kind) && rule.kind !== t.kind) {
    next.kind = rule.kind;
    changed = true;
  }
  if (!changed) return undefined;
  setIndexKeys(userId, next);
  return { old: t, next };
}

/** The new version of a transaction after a user's edit; changed fields join userSetFields (FR-022). */
function applyChanges(current: Transaction, changes: TransactionChanges): Transaction {
  const next: Transaction = { ...current, tagIds: current.tagIds ?? [], version: current.version + 1 };
  const set = new Set(current.userSetFields);
  if (changes.categoryId !== undefined && changes.categoryId !== current.categoryId) {
    next.categoryId = changes.categoryId;
    next.categorizedBy = "user";
    set.add("categoryId");
  }
  if (changes.tagIds !== undefined && !sameList(changes.tagIds, current.tagIds ?? [])) {
    next.tagIds = [...new Set(changes.tagIds)];
    set.add("tagIds");
  }
  if (changes.kind !== undefined && changes.kind !== current.kind) {
    next.kind = changes.kind;
    set.add("kind");
  }
  next.userSetFields = [...set];
  return next;
}

function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

const MAX_TAGS = 20;

/**
 * Research R7 merged fields for category, tags, and type: what either side's user set by hand
 * wins; otherwise the side with a category (the kept side if both), the kept side's tags then
 * the other's up to 20, and 001's kind rule (already applied by the caller).
 */
function applyMergedFiling(merged: Transaction, keep: Transaction, drop: Transaction): void {
  const handCat = [keep, drop].find((t) => t.userSetFields.includes("categoryId") && t.categoryId);
  const catSide = handCat ?? (keep.categoryId ? keep : drop.categoryId ? drop : undefined);
  delete merged.categoryId;
  delete merged.categorizedBy;
  if (catSide?.categoryId) {
    merged.categoryId = catSide.categoryId;
    if (catSide.categorizedBy) merged.categorizedBy = catSide.categorizedBy;
  }
  const handTags = [keep, drop].find((t) => t.userSetFields.includes("tagIds"));
  merged.tagIds = (handTags ? [...(handTags.tagIds ?? [])] : [...new Set([...(keep.tagIds ?? []), ...(drop.tagIds ?? [])])]).slice(0, MAX_TAGS);
  const handKind = [keep, drop].find((t) => t.userSetFields.includes("kind"));
  if (handKind) merged.kind = handKind.kind;
}

function pickMerchant(keep: { merchantRaw?: string; userSetFields: string[] }, drop: { merchantRaw?: string; userSetFields: string[]; sources: string[] }): string | undefined {
  if (keep.userSetFields.includes("merchantRaw") && keep.merchantRaw) return keep.merchantRaw;
  if (drop.userSetFields.includes("merchantRaw") && drop.merchantRaw) return drop.merchantRaw;
  // Prefer an alert's merchant (not cut short) over a statement's; otherwise the longer value.
  const alert = drop.sources.includes("gmail") ? drop.merchantRaw : keep.merchantRaw;
  if (alert) return alert;
  const a = keep.merchantRaw ?? "";
  const b = drop.merchantRaw ?? "";
  return (a.length >= b.length ? a : b) || undefined;
}

function toCandidate(txn: { accountId: string; currency: string; amountMinor: number; localDate: string }): ParsedTransaction & { id?: string } {
  return {
    accountId: txn.accountId,
    localDate: txn.localDate,
    direction: "out",
    kind: "purchase",
    currency: txn.currency as ParsedTransaction["currency"],
    amountMinor: txn.amountMinor,
    merchantRaw: "",
    source: "manual",
    sourceRef: "",
  };
}
