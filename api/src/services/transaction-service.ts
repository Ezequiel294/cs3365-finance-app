import type { NewTransaction } from "@shared/schemas/transaction";
import type { Transaction } from "@shared/types";
import { ulid } from "ulid";
import type { Clock } from "../clock";
import { ConflictError, NotFoundError } from "../errors";
import { failedConditionIndexes, isConditionFailure } from "../repositories/dynamo-store";
import type { TransactItem } from "../repositories/dynamo-store";
import type { TransactionStore } from "../repositories/transaction-repository";
import type { ParsedTransaction } from "../ingest/types";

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

export interface TransactionServiceDeps {
  reference: AccountCounter;
  transactions: TransactionStore;
  store: TransactionWriteStore;
  clock: Clock;
  newId?: () => string;
  matcher?: DuplicateMatchLike;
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

  constructor(deps: TransactionServiceDeps) {
    this.ref = deps.reference;
    this.txns = deps.transactions;
    this.store = deps.store;
    this.clock = deps.clock;
    this.newId = deps.newId ?? ulid;
    this.matcher = deps.matcher;
  }

  private readonly matcher?: DuplicateMatchLike;

  /** Manual entry (01-S03, 01-S05): purchase for money out, income for money in. */
  async create(userId: string, input: NewTransaction): Promise<Transaction> {
    const accountExists = await this.ref.getAccount(userId, input.accountId);
    if (!accountExists) throw new NotFoundError("That account no longer exists.");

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
      userSetFields: input.merchantRaw ? ["merchantRaw"] : [],
      createdAt: this.clock.now().toISOString(),
      version: 1,
    };

    if (this.matcher) {
      const match = await this.matcher.findMatch(userId, { ...toCandidate(txn), id: txn.id });
      if (match.type === "near" && match.existing) {
        this.flagNear(txn, match.existing.id);
        txn.reviewPK = `USER#${userId}`;
      }
    }
    await this.store.transactWrite([
      this.txns.putItem(userId, txn),
      this.ref.accountCountItem(userId, input.accountId, 1),
    ]);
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
      kind: parsed.source === "csv" ? parsed.kind : existing.kind,
      version: existing.version + 1,
    };
    // R3 merged fields: a merchant set by hand stays; otherwise the alert's, which a BN
    // statement may have cut at 30 characters (FR-027).
    if (!existing.userSetFields.includes("merchantRaw") && parsed.source === "gmail" && parsed.merchantRaw) merged.merchantRaw = parsed.merchantRaw;
    await this.store.transactWrite([this.txns.updateItem(userId, merged, existing.version), ...extraItems]);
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
    };
  }

  private async saveBuilt(userId: string, txn: Transaction, extraItems: TransactItem[]): Promise<void> {
    if (txn.reviewSK) txn.reviewPK = `USER#${userId}`;
    const items = [this.txns.putItem(userId, txn), ...extraItems];
    try {
      await this.store.transactWrite(items);
    } catch (e) {
      if (isConditionFailure(e)) {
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
      await this.store.transactWrite(items);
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
    delete merged.possibleDuplicateOf;
    delete merged.reviewPK;
    delete merged.reviewSK;

    try {
      await this.store.transactWrite([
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
