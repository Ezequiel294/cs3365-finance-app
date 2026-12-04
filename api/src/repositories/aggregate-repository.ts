import type { Currency, Holding, InvestmentMonth, SpendingSlice, StoredPrice } from "@shared/types";
import type { RollupDelta } from "../rollups/rollup-planner";
import { isConditionFailure, strip, type DynamoStore, type TransactItem } from "./dynamo-store";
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

/** What FxService needs (005 research R2). */
export interface FxStore {
  getFxLatest(): Promise<StoredFxRate | undefined>;
  /** Puts the item unless the stored rateDate is newer; false when it was newer. */
  putFxLatest(item: StoredFxRate): Promise<boolean>;
  markFxFailure(at: string): Promise<void>;
}

/** The `FX#USD-CRC` / `LATEST` item as stored (005 data-model.md Latest exchange rate). */
export interface StoredFxRate {
  rateText?: string;
  rateDate?: string;
  source?: "BCCR buy rate";
  checkedOn?: string;
  obtainedAt?: string;
  failedAt?: string;
}

/** What SettingsService needs (005 research R6, R7). */
export interface CurrencyCountStore {
  getCurrencyCounts(userId: string): Promise<{ currency: Currency; count: number }[]>;
}

/** What InvestmentService and ValuationService need (007 research R3, R4). */
export interface HoldingStore {
  getHolding(userId: string, brokerId: string, ticker: string): Promise<Holding | undefined>;
  getHoldings(userId: string): Promise<Holding[]>;
  getCash(userId: string): Promise<{ brokerId: string; balanceCents: number }[]>;
  getCashBalance(userId: string, brokerId: string): Promise<number>;
  getInvestmentMonths(userId: string, months: string[]): Promise<InvestmentMonth[]>;
  holdingItem(userId: string, holding: Holding, expectedVersion: number | null): TransactItem;
  deleteHoldingItem(userId: string, brokerId: string, ticker: string, expectedVersion: number): TransactItem;
  cashDelta(userId: string, brokerId: string, cents: number): TransactItem;
  investMonthDelta(userId: string, delta: InvestmentMonth): TransactItem;
}

/** What PriceClient needs (007 research R7). */
export interface PriceStore {
  getPrice(ticker: string): Promise<StoredPrice | undefined>;
  getPrices(tickers: string[]): Promise<StoredPrice[]>;
  putPrice(price: StoredPrice): Promise<void>;
  claimPriceRefresh(ticker: string, now: string): Promise<boolean>;
  markPriceFailure(ticker: string, code: NonNullable<StoredPrice["lastError"]>, at: string): Promise<void>;
}

/** A refresh claim older than this is taken over (research R7). */
const CLAIM_MS = 20_000;

const PRICE_TTL_SECONDS = 30 * 86_400;
const VERSION = { "#v": "version" };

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
export class AggregateRepository implements AggregateStore, SliceStore, MonthStore, FxStore, CurrencyCountStore, HoldingStore, PriceStore {
  constructor(private readonly table: string, private readonly store?: DynamoStore) {}

  /** One `ADD` update per key, written in the same TransactWriteItems as the transaction (research R1, R3). */
  addItems(userId: string, deltas: RollupDelta[]): TransactItem[] {
    return deltas.map((d) => {
      if (d.dimension === "CURRENCY") {
        return {
          Update: {
            TableName: this.table,
            Key: { PK: Keys.user(userId), SK: Keys.currencyCount(d.currency) },
            UpdateExpression: "ADD #c :c SET #cur = :cur",
            ExpressionAttributeNames: { "#c": "count", "#cur": "currency" },
            ExpressionAttributeValues: { ":c": d.count, ":cur": d.currency },
          },
        };
      }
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

  /** The user's two `CURRENCY#` items that exist, in one BatchGetItem (005 research R7). */
  async getCurrencyCounts(userId: string): Promise<{ currency: Currency; count: number }[]> {
    const items = await this.reader().batchGet(this.table, CURRENCIES.map((c) => ({ PK: Keys.user(userId), SK: Keys.currencyCount(c) })));
    return CURRENCIES.flatMap((c) => {
      const item = items.find((i) => i.SK === Keys.currencyCount(c));
      return item ? [{ currency: c, count: Number(item.count ?? 0) }] : [];
    });
  }

  /** The global `FX#USD-CRC` / `LATEST` item (005 research R2). */
  async getFxLatest(): Promise<StoredFxRate | undefined> {
    return strip<StoredFxRate>(await this.reader().get(this.table, Keys.fxLatest()));
  }

  /** Puts the rate, replacing a failure mark, unless the stored rateDate is newer (research R2). */
  async putFxLatest(item: StoredFxRate): Promise<boolean> {
    try {
      await this.reader().put(this.table, { ...Keys.fxLatest(), ...item }, { expression: "attribute_not_exists(#d) OR #d <= :d", names: { "#d": "rateDate" }, values: { ":d": item.rateDate } });
      return true;
    } catch (e) {
      if (isConditionFailure(e)) return false;
      throw e;
    }
  }

  /** Sets `failedAt` on the item, keeping its rate (research R2). */
  async markFxFailure(at: string): Promise<void> {
    await this.reader().update(this.table, Keys.fxLatest(), "SET #f = :f", { names: { "#f": "failedAt" }, values: { ":f": at } });
  }

  /** The user's slices dated `from` to `to` (`SLICE#<from>` to `SLICE#<to>#~`), every page. */
  async querySlices(userId: string, from: string, to: string): Promise<SpendingSlice[]> {
    if (!this.store) throw new Error("AggregateRepository needs a store to read");
    const [a, b] = Keys.sliceRange(from, to);
    const items = await this.store.query(this.table, "PK = :pk AND SK BETWEEN :a AND :b", { values: { ":pk": Keys.user(userId), ":a": a, ":b": b }, all: true });
    return items.map((i) => strip<SpendingSlice>(i)!);
  }

  /** One holding, read consistently: its version guards the replay's write (research R3). */
  async getHolding(userId: string, brokerId: string, ticker: string): Promise<Holding | undefined> {
    return strip<Holding>(await this.reader().get(this.table, { PK: Keys.user(userId), SK: Keys.holding(brokerId, ticker) }, { consistent: true }));
  }

  /** Consistent, as are `getCash` and `getInvestmentMonths`: the next view shows a write (FR-040, SC-009). */
  async getHoldings(userId: string): Promise<Holding[]> {
    const items = await this.reader().query(this.table, "PK = :pk AND begins_with(SK, :sk)", { values: { ":pk": Keys.user(userId), ":sk": Keys.holdingPrefix }, all: true, consistent: true });
    return items.map((i) => strip<Holding>(i)!);
  }

  async getCash(userId: string): Promise<{ brokerId: string; balanceCents: number }[]> {
    const items = await this.reader().query(this.table, "PK = :pk AND begins_with(SK, :sk)", { values: { ":pk": Keys.user(userId), ":sk": Keys.cashPrefix }, all: true, consistent: true });
    return items.map((i) => ({ brokerId: String(i.brokerId), balanceCents: Number(i.balanceCents ?? 0) }));
  }

  /** The replayed holding as a whole Put, if the stored one still has `expectedVersion` (null: none yet). */
  holdingItem(userId: string, holding: Holding, expectedVersion: number | null): TransactItem {
    const Item = { PK: Keys.user(userId), SK: Keys.holding(holding.brokerId, holding.ticker), ...holding };
    if (expectedVersion === null) return { Put: { TableName: this.table, Item, ConditionExpression: "attribute_not_exists(SK)" } };
    return { Put: { TableName: this.table, Item, ConditionExpression: "#v = :expected", ExpressionAttributeNames: VERSION, ExpressionAttributeValues: { ":expected": expectedVersion } } };
  }

  /** The holding whose last trade was removed (research R9). */
  deleteHoldingItem(userId: string, brokerId: string, ticker: string, expectedVersion: number): TransactItem {
    return { Delete: { TableName: this.table, Key: { PK: Keys.user(userId), SK: Keys.holding(brokerId, ticker) }, ConditionExpression: "#v = :expected", ExpressionAttributeNames: VERSION, ExpressionAttributeValues: { ":expected": expectedVersion } } };
  }

  cashDelta(userId: string, brokerId: string, cents: number): TransactItem {
    return {
      Update: {
        TableName: this.table,
        Key: { PK: Keys.user(userId), SK: Keys.cash(brokerId) },
        UpdateExpression: "ADD #bal :d SET #b = :b",
        ExpressionAttributeNames: { "#bal": "balanceCents", "#b": "brokerId" },
        ExpressionAttributeValues: { ":d": cents, ":b": brokerId },
      },
    };
  }

  /** The five sums of `MONTH#<yyyy-mm>#INV` as ADD deltas (research R4). */
  investMonthDelta(userId: string, delta: InvestmentMonth): TransactItem {
    return {
      Update: {
        TableName: this.table,
        Key: { PK: Keys.user(userId), SK: Keys.investMonth(delta.month) },
        UpdateExpression: "ADD #dep :dep, #wd :wd, #buy :buy, #sold :sold, #com :com SET #m = :m",
        ExpressionAttributeNames: { "#dep": "depositedCents", "#wd": "withdrawnCents", "#buy": "boughtCents", "#sold": "soldCents", "#com": "commissionsCents", "#m": "month" },
        ExpressionAttributeValues: { ":dep": delta.depositedCents, ":wd": delta.withdrawnCents, ":buy": delta.boughtCents, ":sold": delta.soldCents, ":com": delta.commissionsCents, ":m": delta.month },
      },
    };
  }

  /** The global `PRICE#<ticker>` / `LATEST` item (research R7). */
  async getPrice(ticker: string): Promise<StoredPrice | undefined> {
    return strip<StoredPrice>(await this.reader().get(this.table, Keys.price(ticker)));
  }

  /** Puts the whole price item, with `ttl` 30 days after it was retrieved (or attempted). */
  async putPrice(price: StoredPrice): Promise<void> {
    const at = Date.parse(price.retrievedAt ?? price.lastAttemptAt ?? new Date().toISOString());
    await this.reader().put(this.table, { ...Keys.price(price.ticker), ...price, ttl: Math.floor(at / 1000) + PRICE_TTL_SECONDS });
  }

  /** The `PRICE#` items of these tickers in one BatchGetItem (at most 100, research R7). */
  async getPrices(tickers: string[]): Promise<StoredPrice[]> {
    if (!tickers.length) return [];
    const items = await this.reader().batchGet(this.table, [...new Set(tickers)].map((t) => Keys.price(t)));
    return items.map((i) => strip<StoredPrice>(i)!);
  }

  /**
   * Claims the refresh of one price: sets `lastAttemptAt` unless another request set it less
   * than 20 seconds ago. False when the claim is lost, so that request uses the stored price.
   */
  async claimPriceRefresh(ticker: string, now: string): Promise<boolean> {
    const cutoff = new Date(Date.parse(now) - CLAIM_MS).toISOString();
    try {
      await this.reader().update(this.table, Keys.price(ticker), "SET #a = :now, #t = :ticker", { names: { "#a": "lastAttemptAt", "#t": "ticker" }, values: { ":now": now, ":cutoff": cutoff, ":ticker": ticker } }, "attribute_not_exists(#a) OR #a < :cutoff");
      return true;
    } catch (e) {
      if (isConditionFailure(e)) return false;
      throw e;
    }
  }

  /** A failed refresh: only `lastError`, `lastAttemptAt`, and a `ttl` 30 days ahead; the price stays. */
  async markPriceFailure(ticker: string, code: NonNullable<StoredPrice["lastError"]>, at: string): Promise<void> {
    await this.reader().update(this.table, Keys.price(ticker), "SET #e = :e, #a = :a, #ttl = :ttl, #t = :ticker", {
      names: { "#e": "lastError", "#a": "lastAttemptAt", "#ttl": "ttl", "#t": "ticker" },
      values: { ":e": code, ":a": at, ":ttl": Math.floor(Date.parse(at) / 1000) + PRICE_TTL_SECONDS, ":ticker": ticker },
    });
  }

  /** One broker's cash, read consistently right after a write (the deposit toast, FR-030). */
  async getCashBalance(userId: string, brokerId: string): Promise<number> {
    const item = await this.reader().get(this.table, { PK: Keys.user(userId), SK: Keys.cash(brokerId) }, { consistent: true });
    return Number(item?.balanceCents ?? 0);
  }

  /** The `MONTH#<yyyy-mm>#INV` items of these months that exist, in one BatchGetItem (at most 100). */
  async getInvestmentMonths(userId: string, months: string[]): Promise<InvestmentMonth[]> {
    if (!months.length) return [];
    const items = await this.reader().batchGet(this.table, months.map((m) => ({ PK: Keys.user(userId), SK: Keys.investMonth(m) })), { consistent: true });
    const n = (v: unknown) => Number(v ?? 0);
    return items
      .map((i) => ({ month: String(i.month), depositedCents: n(i.depositedCents), withdrawnCents: n(i.withdrawnCents), boughtCents: n(i.boughtCents), soldCents: n(i.soldCents), commissionsCents: n(i.commissionsCents) }))
      .sort((a, b) => a.month.localeCompare(b.month));
  }
}
