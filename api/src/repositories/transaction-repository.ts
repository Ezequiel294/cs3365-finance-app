import type { Transaction } from "@shared/types";
import { strip, type DynamoStore, type TransactItem } from "./dynamo-store";
import { Keys } from "./keys";

/** What the transaction services need from the `Transactions` table. */
export interface TransactionStore {
  get(userId: string, id: string): Promise<Transaction | undefined>;
  listByDate(userId: string, from: string, to: string): Promise<Transaction[]>;
  latest(userId: string): Promise<Transaction | undefined>;
  findNear(userId: string, accountId: string, from: string, to: string): Promise<Transaction[]>;
  putItem(userId: string, txn: Transaction): TransactItem;
  updateItem(userId: string, txn: Transaction, expectedVersion: number): TransactItem;
  deleteItem(userId: string, txn: Transaction): TransactItem;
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

  async findNear(userId: string, accountId: string, from: string, to: string): Promise<Transaction[]> {
    return (await this.range(userId, from, to)).filter((t) => t.accountId === accountId);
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
