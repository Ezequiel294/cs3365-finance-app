import type { Currency, SpendingSlice } from "@shared/types";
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

/** One month rollup item as stored (002 and 004 data-model.md SpendingRollup). */
export interface MonthRollup {
  month: string;
  dimension: "CAT" | "TAG" | "TOTAL" | "UNTAGGED";
  /** The category or tag; absent for TOTAL and UNTAGGED. */
  dimensionId?: string;
  currency: Currency;
  incomeMinor: number;
  expenseMinor: number;
  count: number;
}

/** What the spending analytics read (004 research R1, R2, R5). */
export interface MonthStore {
  getMonths(userId: string, months: string[]): Promise<MonthRollup[]>;
  getMonth(userId: string, month: string, dimension: MonthRollup["dimension"]): Promise<MonthRollup[]>;
  latestMonthBefore(userId: string, month: string): Promise<string | null>;
}

const CURRENCIES: Currency[] = ["CRC", "USD"];

function rollup(item: Record<string, unknown>): MonthRollup {
  const r = strip<MonthRollup>(item)!;
  return {
    month: r.month,
    dimension: r.dimension,
    ...(r.dimensionId ? { dimensionId: r.dimensionId } : {}),
    currency: r.currency,
    incomeMinor: Number(r.incomeMinor ?? 0),
    expenseMinor: Number(r.expenseMinor ?? 0),
    count: Number(r.count ?? 0),
  };
}

/** The month rollups (002, 004) and the spending slices (003 data-model.md SpendingSlice). */
export class AggregateRepository implements AggregateStore, SliceStore, MonthStore {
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
      const names: Record<string, string> = { "#e": "expenseMinor", "#i": "incomeMinor", "#c": "count", "#m": "month", "#d": "dimension", "#cur": "currency" };
      const values: Record<string, unknown> = { ":e": d.expenseMinor, ":i": d.incomeMinor, ":c": d.count, ":m": d.month, ":d": d.dimension, ":cur": d.currency };
      let set = "SET #m = :m, #d = :d, #cur = :cur";
      if (d.dimensionId) {
        names["#id"] = "dimensionId";
        values[":id"] = d.dimensionId;
        set += ", #id = :id";
      }
      return {
        Update: {
          TableName: this.table,
          Key: { PK: Keys.user(userId), SK: Keys.month(d.month, d.dimension, d.dimensionId, d.currency) },
          UpdateExpression: `ADD #e :e, #i :i, #c :c ${set}`,
          ExpressionAttributeNames: names,
          ExpressionAttributeValues: values,
        },
      };
    });
  }

  private reader(): DynamoStore {
    if (!this.store) throw new Error("AggregateRepository needs a store to read");
    return this.store;
  }

  /** The `TOTAL` items of both currencies for these months, in one BatchGetItem (004 research R5); at most 50 months. */
  async getMonths(userId: string, months: string[]): Promise<MonthRollup[]> {
    if (!months.length) return [];
    const keys = months.flatMap((m) => CURRENCIES.map((c) => ({ PK: Keys.user(userId), SK: Keys.month(m, "TOTAL", undefined, c) })));
    const items = await this.reader().batchGet(this.table, keys);
    const order = new Map(keys.map((k, i) => [k.SK, i]));
    return items.sort((a, b) => (order.get(String(a.SK)) ?? 0) - (order.get(String(b.SK)) ?? 0)).map(rollup);
  }

  /** One month's items of one dimension, both currencies: `begins_with MONTH#<month>#<dimension>` (004 research R2). */
  async getMonth(userId: string, month: string, dimension: MonthRollup["dimension"]): Promise<MonthRollup[]> {
    const items = await this.reader().query(this.table, "PK = :pk AND begins_with(SK, :sk)", { values: { ":pk": Keys.user(userId), ":sk": `${Keys.monthPrefix}${month}#${dimension}#` }, all: true });
    return items.map(rollup).filter((r) => r.dimension === dimension);
  }

  /**
   * The latest month before `month` whose `TOTAL` item has count > 0 (004 research R5): a
   * descending query of the `MONTH#` keys below `MONTH#<month>`, page by page, stopping at the
   * first such item; null when there is none.
   */
  async latestMonthBefore(userId: string, month: string): Promise<string | null> {
    const pages = this.reader().queryPages(this.table, "PK = :pk AND SK BETWEEN :lo AND :hi", { values: { ":pk": Keys.user(userId), ":lo": Keys.monthPrefix, ":hi": `${Keys.monthPrefix}${month}` }, scanForward: false });
    for await (const page of pages) {
      const hit = page.find((i) => i.dimension === "TOTAL" && Number(i.count ?? 0) > 0 && String(i.month) < month);
      if (hit) return String(hit.month);
    }
    return null;
  }

  /** The user's slices dated `from` to `to` (`SLICE#<from>` to `SLICE#<to>#~`), every page. */
  async querySlices(userId: string, from: string, to: string): Promise<SpendingSlice[]> {
    if (!this.store) throw new Error("AggregateRepository needs a store to read");
    const [a, b] = Keys.sliceRange(from, to);
    const items = await this.store.query(this.table, "PK = :pk AND SK BETWEEN :a AND :b", { values: { ":pk": Keys.user(userId), ":a": a, ":b": b }, all: true });
    return items.map((i) => strip<SpendingSlice>(i)!);
  }
}
