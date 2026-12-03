import type { Transaction } from "@shared/types";
import { NotFoundError } from "../errors";
import { strip, type DynamoStore, type TransactItem } from "./dynamo-store";
import { Keys } from "./keys";

/** What the transaction services need from the `Transactions` table. */
export interface TransactionStore {
  get(userId: string, id: string): Promise<Transaction | undefined>;
  listByDate(userId: string, from: string, to: string): Promise<Transaction[]>;
  latest(userId: string): Promise<Transaction | undefined>;
  firstLocalDate?(userId: string): Promise<string | undefined>;
  findNear(userId: string, accountId: string, from: string, to: string): Promise<Transaction[]>;
  putItem(userId: string, txn: Transaction): TransactItem;
  updateItem(userId: string, txn: Transaction, expectedVersion: number): TransactItem;
  deleteItem(userId: string, txn: Transaction): TransactItem;
  listReview(userId: string): Promise<Transaction[]>;
  listUncategorized(userId: string): Promise<Transaction[]>;
  dismissDuplicate(userId: string, id: string, version: number): Promise<void>;
  merge?(userId: string, keepId: string, dropId: string, versions: { keep: number; drop: number }): Promise<unknown>;
}

/**
 * Items are keyed `TXN#<localDate>#<id>`, so a date range is a `begins_with`/`between` on the
 * sort key. `id` alone cannot address an item (the date is in the key), so repositories that
 * take an id look it up through the caller's known `localDate`.
 */
export class TransactionRepository implements TransactionStore {
  constructor(private readonly store: DynamoStore, private readonly table: string) {}

  private key(userId: string, txn: Pick<Transaction, "localDate" | "id">) {
    return { PK: Keys.user(userId), SK: Keys.txn(txn.localDate, txn.id) };
  }

  private async range(userId: string, from: string, to: string): Promise<Transaction[]> {
    const items = await this.store.query(this.table, "PK = :pk AND SK BETWEEN :from AND :to", {
      values: { ":pk": Keys.user(userId), ":from": `TXN#${from}`, ":to": `TXN#${to}\uffff` },
      scanForward: false,
      all: true,
    });
    return items.map((i) => strip<Transaction>(i)!);
  }

  async get(userId: string, id: string): Promise<Transaction | undefined> {
    const items = await this.store.query(this.table, "PK = :pk AND begins_with(SK, :sk)", {
      values: { ":pk": Keys.user(userId), ":sk": Keys.txnPrefix },
      all: true,
    });
    const match = items.find((i) => i.id === id);
    return strip<Transaction>(match);
  }

  listByDate(userId: string, from: string, to: string): Promise<Transaction[]> {
    return this.range(userId, from, to);
  }

  async latest(userId: string): Promise<Transaction | undefined> {
    const items = await this.store.query(this.table, "PK = :pk AND begins_with(SK, :sk)", {
      values: { ":pk": Keys.user(userId), ":sk": Keys.txnPrefix },
      scanForward: false,
      limit: 1,
    });
    return strip<Transaction>(items[0]);
  }

  /** The localDate of the earliest `TXN#` key, any kind (004 research R5); undefined with none. */
  async firstLocalDate(userId: string): Promise<string | undefined> {
    const items = await this.store.query(this.table, "PK = :pk AND begins_with(SK, :sk)", {
      values: { ":pk": Keys.user(userId), ":sk": Keys.txnPrefix },
      scanForward: true,
      limit: 1,
    });
    return items[0] ? String(items[0].localDate ?? String(items[0].SK).split("#")[1]) : undefined;
  }

  async findNear(userId: string, accountId: string, from: string, to: string): Promise<Transaction[]> {
    return (await this.range(userId, from, to)).filter((t) => t.accountId === accountId);
  }

  /** Transactions waiting in the review inbox as possible duplicates (sparse review GSI). */
  async listReview(userId: string): Promise<Transaction[]> {
    const items = await this.store.query(this.table, "reviewPK = :pk AND begins_with(reviewSK, :sk)", {
      indexName: "review",
      values: { ":pk": Keys.user(userId), ":sk": "DUPLICATE#" },
      all: true,
    });
    return items.map((i) => strip<Transaction>(i)!);
  }

  /** The "To categorize" list: the sparse `uncategorized` index, newest first (research R2). */
  async listUncategorized(userId: string): Promise<Transaction[]> {
    const items = await this.store.query(this.table, "uncatPK = :pk", {
      indexName: "uncategorized",
      values: { ":pk": Keys.user(userId) },
      scanForward: false,
      all: true,
    });
    return items.map((i) => strip<Transaction>(i)!);
  }

  /** Declines a pair: clears the review flags on both and records the declined ids (R4). */
  async dismissDuplicate(userId: string, id: string, version: number): Promise<void> {
    const txn = await this.get(userId, id);
    if (!txn) throw new NotFoundError("That transaction no longer exists.");
    const partnerId = txn.possibleDuplicateOf;
    const cleared: Transaction = { ...txn, version: version + 1, declinedDuplicateIds: [...new Set([...txn.declinedDuplicateIds, partnerId].filter(Boolean) as string[])] };
    delete cleared.possibleDuplicateOf;
    delete cleared.reviewPK;
    delete cleared.reviewSK;
    const items = [this.updateItem(userId, cleared, version)];
    if (partnerId) {
      const partner = await this.get(userId, partnerId);
      if (partner) {
        const pc: Transaction = { ...partner, version: partner.version + 1, declinedDuplicateIds: [...new Set([...partner.declinedDuplicateIds, id])] };
        delete pc.possibleDuplicateOf;
        delete pc.reviewPK;
        delete pc.reviewSK;
        items.push(this.updateItem(userId, pc, partner.version));
      }
    }
    await this.store.transactWrite(items);
  }

  putItem(userId: string, txn: Transaction): TransactItem {
    return {
      Put: {
        TableName: this.table,
        Item: { ...this.key(userId, txn), ...txn },
        ConditionExpression: "attribute_not_exists(SK)",
      },
    };
  }

  updateItem(userId: string, txn: Transaction, expectedVersion: number): TransactItem {
    return {
      Put: {
        TableName: this.table,
        Item: { ...this.key(userId, txn), ...txn },
        ConditionExpression: "attribute_exists(SK) AND #v = :expected",
        ExpressionAttributeNames: { "#v": "version" },
        ExpressionAttributeValues: { ":expected": expectedVersion },
      },
    };
  }

  deleteItem(userId: string, txn: Transaction): TransactItem {
    return {
      Delete: {
        TableName: this.table,
        Key: this.key(userId, txn),
        ConditionExpression: "#v = :expected",
        ExpressionAttributeNames: { "#v": "version" },
        ExpressionAttributeValues: { ":expected": txn.version },
      },
    };
  }
}
