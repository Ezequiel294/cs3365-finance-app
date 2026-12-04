import type { InvestmentTransaction } from "@shared/types";
import { strip, type DynamoStore, type TransactItem } from "./dynamo-store";
import { Keys } from "./keys";

/** What InvestmentService needs from the `InvestmentTransactions` table (007 research R1). */
export interface InvestmentTxStore {
  listTrades(userId: string, brokerId: string, ticker: string): Promise<InvestmentTransaction[]>;
  listAll(userId: string): Promise<InvestmentTransaction[]>;
  get(userId: string, id: string): Promise<InvestmentTransaction | undefined>;
  putItem(userId: string, tx: InvestmentTransaction): TransactItem;
  updateItem(userId: string, tx: InvestmentTransaction, expectedVersion: number): TransactItem;
  deleteItem(userId: string, tx: InvestmentTransaction, expectedVersion: number): TransactItem;
  moveItems(userId: string, before: InvestmentTransaction, after: InvestmentTransaction, expectedVersion: number): TransactItem[];
}

const VERSION = { "#v": "version" };

/**
 * `PK = USER#<sub>`, `SK = INV#<localDate>#<id>`, with no secondary index: a holding's trades
 * and one transaction are read with strongly consistent queries of the user's `INV#` items,
 * so a trade committed a moment earlier is always among them (research R1, R3).
 */
export class InvestmentTxRepository implements InvestmentTxStore {
  constructor(private readonly store: DynamoStore, private readonly table: string) {}

  private key(userId: string, tx: Pick<InvestmentTransaction, "localDate" | "id">) {
    return { PK: Keys.user(userId), SK: Keys.inv(tx.localDate, tx.id) };
  }

  private async queryInv(userId: string, options: { filter?: string; names?: Record<string, string>; values?: Record<string, unknown>; newestFirst?: boolean; consistent?: boolean }) {
    const items = await this.store.query(this.table, "PK = :pk AND begins_with(SK, :sk)", {
      values: { ":pk": Keys.user(userId), ":sk": Keys.invPrefix, ...(options.values ?? {}) },
      names: options.names,
      filter: options.filter,
      scanForward: options.newestFirst ? false : undefined,
      consistent: options.consistent,
      all: true,
    });
    return items.map((i) => strip<InvestmentTransaction>(i)!);
  }

  /** The holding's trades, from a consistent query filtered to the broker and ticker (R1). */
  async listTrades(userId: string, brokerId: string, ticker: string): Promise<InvestmentTransaction[]> {
    return this.queryInv(userId, { filter: "#b = :b AND #t = :t", names: { "#b": "brokerId", "#t": "ticker" }, values: { ":b": brokerId, ":t": ticker }, consistent: true });
  }

  /** Every investment transaction of the user, newest first (by date, then id); consistent, so the list shows a write at once (SC-009). */
  async listAll(userId: string): Promise<InvestmentTransaction[]> {
    return this.queryInv(userId, { newestFirst: true, consistent: true });
  }

  /** One transaction by id: the sort key holds its date, so a consistent query filtered on id. */
  async get(userId: string, id: string): Promise<InvestmentTransaction | undefined> {
    return (await this.queryInv(userId, { filter: "#id = :id", names: { "#id": "id" }, values: { ":id": id }, consistent: true }))[0];
  }

  putItem(userId: string, tx: InvestmentTransaction): TransactItem {
    return { Put: { TableName: this.table, Item: { ...this.key(userId, tx), ...tx }, ConditionExpression: "attribute_not_exists(SK)" } };
  }

  /** The whole item at the same key, if it still has the version the user read. */
  updateItem(userId: string, tx: InvestmentTransaction, expectedVersion: number): TransactItem {
    return { Put: { TableName: this.table, Item: { ...this.key(userId, tx), ...tx }, ConditionExpression: "#v = :expected", ExpressionAttributeNames: VERSION, ExpressionAttributeValues: { ":expected": expectedVersion } } };
  }

  deleteItem(userId: string, tx: InvestmentTransaction, expectedVersion: number): TransactItem {
    return { Delete: { TableName: this.table, Key: this.key(userId, tx), ConditionExpression: "#v = :expected", ExpressionAttributeNames: VERSION, ExpressionAttributeValues: { ":expected": expectedVersion } } };
  }

  /** A corrected date changes the sort key: delete the old item and put the new one (R1). */
  moveItems(userId: string, before: InvestmentTransaction, after: InvestmentTransaction, expectedVersion: number): TransactItem[] {
    return [this.deleteItem(userId, before, expectedVersion), this.putItem(userId, after)];
  }
}
