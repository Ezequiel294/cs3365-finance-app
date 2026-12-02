import type { RollupDelta } from "../rollups/rollup-planner";
import type { TransactItem } from "./dynamo-store";
import { Keys } from "./keys";

/** What the transaction service needs from the `Aggregates` table. */
export interface AggregateStore {
  addItems(userId: string, deltas: RollupDelta[]): TransactItem[];
}

/** The category and tag rollups (data-model.md SpendingRollup). Read methods arrive with 03 and 04. */
export class AggregateRepository implements AggregateStore {
  constructor(private readonly table: string) {}

  /** One `ADD` update per key, written in the same TransactWriteItems as the transaction (research R1). */
  addItems(userId: string, deltas: RollupDelta[]): TransactItem[] {
    return deltas.map((d) => ({
      Update: {
        TableName: this.table,
        Key: { PK: Keys.user(userId), SK: Keys.month(d.month, d.dimension, d.dimensionId, d.currency) },
        UpdateExpression: "ADD #e :e, #i :i, #c :c SET #m = :m, #d = :d, #id = :id, #cur = :cur",
        ExpressionAttributeNames: { "#e": "expenseMinor", "#i": "incomeMinor", "#c": "count", "#m": "month", "#d": "dimension", "#id": "dimensionId", "#cur": "currency" },
        ExpressionAttributeValues: { ":e": d.expenseMinor, ":i": d.incomeMinor, ":c": d.count, ":m": d.month, ":d": d.dimension, ":id": d.dimensionId, ":cur": d.currency },
      },
    }));
  }
}
