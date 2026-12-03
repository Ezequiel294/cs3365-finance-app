import type { Transaction } from "@shared/types";
import type { TransactionStore } from "../../src/repositories/transaction-repository";
import { ConflictError } from "../../src/errors";

/** In-memory stand-in for TransactionRepository. */
export class FakeTransactions implements TransactionStore {
  readonly items = new Map<string, Map<string, Transaction>>();

  private bag(userId: string) {
    let b = this.items.get(userId);
    if (!b) this.items.set(userId, (b = new Map()));
    return b;
  }

  seed(userId: string, ...txns: Transaction[]) {
    for (const t of txns) this.bag(userId).set(t.id, structuredClone(t));
  }

  async get(userId: string, id: string) {
    const t = this.bag(userId).get(id);
    return t ? structuredClone(t) : undefined;
  }

  async listByDate(userId: string, from: string, to: string) {
    return [...this.bag(userId).values()]
      .filter((t) => t.localDate >= from && t.localDate <= to)
      .sort((a, b) => (b.localDate + b.id).localeCompare(a.localDate + a.id))
      .map((t) => structuredClone(t));
  }

  /** Like TransactionRepository.firstLocalDate: the earliest TXN# key's date (004 research R5). */
  async firstLocalDate(userId: string) {
    const all = [...this.bag(userId).values()].map((t) => t.localDate).sort();
    return all[0];
  }

  async latest(userId: string) {
    const all = [...this.bag(userId).values()].sort((a, b) => (b.localDate + b.id).localeCompare(a.localDate + a.id));
    return all[0] ? structuredClone(all[0]) : undefined;
  }

  async findNear(userId: string, accountId: string, from: string, to: string) {
    return (await this.listByDate(userId, from, to)).filter((t) => t.accountId === accountId);
  }

  async listReview(userId: string) {
    return [...this.bag(userId).values()].filter((t) => t.reviewSK).map((t) => structuredClone(t));
  }

  /** The sparse `uncategorized` index: items with uncatPK, newest first by uncatSK. */
  async listUncategorized(userId: string) {
    return [...this.bag(userId).values()]
      .filter((t) => t.uncatPK === `USER#${userId}`)
      .sort((a, b) => (b.uncatSK ?? "").localeCompare(a.uncatSK ?? ""))
      .map((t) => structuredClone(t));
  }

  async dismissDuplicate(userId: string, id: string, version: number) {
    const t = this.bag(userId).get(id);
    if (!t) return;
    const partnerId = t.possibleDuplicateOf;
    delete t.possibleDuplicateOf; delete t.reviewPK; delete t.reviewSK;
    t.declinedDuplicateIds = [...t.declinedDuplicateIds, partnerId].filter(Boolean) as string[];
    if (partnerId) {
      const p = this.bag(userId).get(partnerId);
      if (p) { delete p.possibleDuplicateOf; delete p.reviewPK; delete p.reviewSK; p.declinedDuplicateIds = [...p.declinedDuplicateIds, id]; }
    }
    void version;
  }

  putItem(userId: string, txn: Transaction) {
    return { kind: "put" as const, userId, txn };
  }

  updateItem(userId: string, txn: Transaction, expectedVersion: number) {
    return { kind: "update" as const, userId, txn, expectedVersion };
  }

  deleteItem(userId: string, txn: Transaction) {
    return { kind: "delete" as const, userId, txn };
  }

  /** Applies the fake transact items, enforcing version conditions. */
  apply(items: unknown[]) {
    for (const item of items as Array<{ kind: string; userId: string; txn: Transaction; expectedVersion?: number }>) {
      if (!item || !("kind" in item)) continue;
      const bag = this.bag(item.userId);
      if (item.kind === "delete") {
        const current = bag.get(item.txn.id);
        if (!current || current.version !== item.txn.version) throw new ConflictError();
        bag.delete(item.txn.id);
      } else if (item.kind === "update") {
        const current = bag.get(item.txn.id);
        if (current && current.version !== item.expectedVersion) throw new ConflictError();
        bag.set(item.txn.id, structuredClone(item.txn));
      } else if (item.kind === "put") {
        bag.set(item.txn.id, structuredClone(item.txn));
      }
    }
  }
}

export function transaction(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: "txn-1",
    accountId: "acc-1",
    localDate: "2026-12-01",
    direction: "out",
    kind: "purchase",
    currency: "CRC",
    amountMinor: 500000,
    sources: ["manual"],
    sourceRefs: {},
    declinedDuplicateIds: [],
    userSetFields: [],
    createdAt: "2026-12-01T18:00:00.000Z",
    version: 1,
    ...overrides,
  };
}
