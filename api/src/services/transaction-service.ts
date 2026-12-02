import type { NewTransaction } from "@shared/schemas/transaction";
import type { Transaction } from "@shared/types";
import { ulid } from "ulid";
import type { Clock } from "../clock";
import { NotFoundError } from "../errors";
import type { TransactItem } from "../repositories/dynamo-store";
import type { TransactionStore } from "../repositories/transaction-repository";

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
}
