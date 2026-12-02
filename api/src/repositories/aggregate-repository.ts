import type { SpendingSlice } from "@shared/types";
import type { RollupDelta } from "../rollups/rollup-planner";
import { strip, type DynamoStore, type TransactItem } from "./dynamo-store";
import { Keys } from "./keys";

/** What the transaction service needs from the `Aggregates` table. */
export interface AggregateStore {
  addItems(userId: string, deltas: RollupDelta[]): TransactItem[];
}

/** What the budget analytics read (003 research R6). */
export interface SliceStore {
  querySlices(userId: string, from: string, to: string): Promise<SpendingSlice[]>;
}

/** The category and tag rollups (002) and the spending slices (003 data-model.md SpendingSlice). */
export class AggregateRepository implements AggregateStore, SliceStore {
  constructor(private readonly table: string, private readonly store?: DynamoStore) {}

  /** One `ADD` update per key, written in the same TransactWriteItems as the transaction (research R1, R3). */
  addItems(userId: string, deltas: RollupDelta[]): TransactItem[] {
    return deltas.map((d) => {
      if (d.dimension === "SLICE") {
        const names: Record<string, string> = { "#s": "spentMinor", "#c": "count", "#ld": "localDate", "#cur": "currency", "#tags": "tagIds", "#tk": "tagsetKey" };
        const values: Record<string, unknown> = { ":s": d.spentMinor, ":c": d.count, ":ld": d.localDate, ":cur": d.currency, ":tags": d.tagIds, ":tk": d.tagsetKey };
        let set = "SET #ld = :ld, #cur = :cur, #tags = :tags, #tk = :tk";
        if (d.categoryId) {
          names["#cat"] = "categoryId";
          values[":cat"] = d.categoryId;
          set += ", #cat = :cat";
        }
        return {
          Update: {
            TableName: this.table,
            Key: { PK: Keys.user(userId), SK: Keys.slice(d.localDate, d.currency, d.categoryId, d.tagsetKey) },
            UpdateExpression: `ADD #s :s, #c :c ${set}`,
            ExpressionAttributeNames: names,
            ExpressionAttributeValues: values,
          },
        };
      }
      return {
        Update: {
          TableName: this.table,
          Key: { PK: Keys.user(userId), SK: Keys.month(d.month, d.dimension, d.dimensionId, d.currency) },
          UpdateExpression: "ADD #e :e, #i :i, #c :c SET #m = :m, #d = :d, #id = :id, #cur = :cur",
          ExpressionAttributeNames: { "#e": "expenseMinor", "#i": "incomeMinor", "#c": "count", "#m": "month", "#d": "dimension", "#id": "dimensionId", "#cur": "currency" },
          ExpressionAttributeValues: { ":e": d.expenseMinor, ":i": d.incomeMinor, ":c": d.count, ":m": d.month, ":d": d.dimension, ":id": d.dimensionId, ":cur": d.currency },
        },
      };
    });
  }

  /** The user's slices dated `from` to `to` (`SLICE#<from>` to `SLICE#<to>#~`), every page. */
  async querySlices(userId: string, from: string, to: string): Promise<SpendingSlice[]> {
    if (!this.store) throw new Error("AggregateRepository needs a store to read");
    const [a, b] = Keys.sliceRange(from, to);
    const items = await this.store.query(this.table, "PK = :pk AND SK BETWEEN :a AND :b", { values: { ":pk": Keys.user(userId), ":a": a, ":b": b }, all: true });
    return items.map((i) => strip<SpendingSlice>(i)!);
  }
}
