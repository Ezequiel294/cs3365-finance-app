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

export interface TransactionServiceDeps {
  reference: AccountCounter;
  transactions: TransactionStore;
  store: TransactionWriteStore;
  clock: Clock;
  newId?: () => string;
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
  }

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

    await this.store.transactWrite([
      this.txns.putItem(userId, txn),
      this.ref.accountCountItem(userId, input.accountId, 1),
    ]);
    return txn;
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
    if (txn.possibleDuplicateOf) {
      const partner = await this.txns.get(userId, txn.possibleDuplicateOf);
      if (partner && partner.possibleDuplicateOf === id) {
        const cleared = { ...partner, version: partner.version + 1 };
        delete cleared.possibleDuplicateOf;
        delete cleared.reviewPK;
        delete cleared.reviewSK;
        items.push(this.txns.updateItem(userId, cleared, partner.version));
      }
    }
    try {
      await this.store.transactWrite(items);
    } catch (e) {
      if (isConditionFailure(e)) throw new ConflictError("This transaction changed since you opened it. Reload and try again.");
      throw e;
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
