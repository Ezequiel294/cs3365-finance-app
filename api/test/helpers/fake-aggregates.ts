import type { Currency, SpendingSlice } from "@shared/types";
import type { MonthRollup } from "../../src/repositories/aggregate-repository";
import type { RollupDelta } from "../../src/rollups/rollup-planner";
import type { StoredFxRate } from "../../src/repositories/aggregate-repository";

const monthKey = (userId: string, month: string, dimension: string, id: string | undefined, currency: string) => `${userId}|MONTH#${month}#${dimension}${id ? `#${id}` : ""}#${currency}`;

/** In-memory stand-in for AggregateRepository: `ADD` items keyed like the real SK. */
export class FakeAggregates {
  readonly totals = new Map<string, { expenseMinor: number; incomeMinor: number; count: number }>();
  /** Spending slices by `${userId}|SLICE#…` (003 research R3). */
  readonly slices = new Map<string, SpendingSlice & { userId: string }>();
  /** The date ranges querySlices was asked for. */
  readonly queries: { userId: string; from: string; to: string }[] = [];

  /** Per-user transaction counts by `${userId}|CURRENCY#<currency>` (005 research R7). */
  readonly currencies = new Map<string, number>();
  /** The global `FX#USD-CRC` / `LATEST` item (005 research R2); undefined when absent. */
  fx: StoredFxRate | undefined;
  /** Every write of the FX item, to check it is the global one only (005 FR-018). */
  readonly fxWrites: { key: string; op: string }[] = [];

  addItems(userId: string, deltas: RollupDelta[]) {
    return deltas.map((delta) => ({ kind: "add" as const, userId, delta }));
  }

  apply(items: unknown[]) {
    for (const item of items as Array<{ kind?: string; userId: string; delta: RollupDelta }>) {
      if (item?.kind !== "add") continue;
      const d = item.delta;
      if (d.dimension === "CURRENCY") {
        const key = `${item.userId}|CURRENCY#${d.currency}`;
        this.currencies.set(key, (this.currencies.get(key) ?? 0) + d.count);
        continue;
      }
      if (d.dimension === "SLICE") {
        const key = `${item.userId}|SLICE#${d.localDate}#${d.currency}#${d.categoryId ?? "-"}#${d.tagsetKey}`;
        const s = this.slices.get(key) ?? { userId: item.userId, localDate: d.localDate, currency: d.currency, ...(d.categoryId ? { categoryId: d.categoryId } : {}), tagIds: [...d.tagIds], tagsetKey: d.tagsetKey, spentMinor: 0, count: 0 };
        s.spentMinor += d.spentMinor;
        s.count += d.count;
        this.slices.set(key, s);
        continue;
      }
      const key = monthKey(item.userId, d.month, d.dimension, d.dimensionId, d.currency);
      const t = this.totals.get(key) ?? { expenseMinor: 0, incomeMinor: 0, count: 0 };
      t.expenseMinor += d.expenseMinor;
      t.incomeMinor += d.incomeMinor;
      t.count += d.count;
      this.totals.set(key, t);
    }
  }

  /** The total for one rollup item, or zeros. */
  get(userId: string, month: string, dimension: "CAT" | "TAG", id: string, currency: string) {
    return this.totals.get(monthKey(userId, month, dimension, id, currency)) ?? { expenseMinor: 0, incomeMinor: 0, count: 0 };
  }

  /** A month's `TOTAL` or `UNTAGGED` item (004 research R1, R2), or zeros. */
  month(userId: string, month: string, dimension: "TOTAL" | "UNTAGGED", currency: string) {
    return this.totals.get(monthKey(userId, month, dimension, undefined, currency)) ?? { expenseMinor: 0, incomeMinor: 0, count: 0 };
  }

  /** Every non-zero item of one dimension for a user, keyed `<month>#<dimension>[#<id>]#<currency>`. */
  monthItems(userId: string, dimension: string): Map<string, { expenseMinor: number; incomeMinor: number; count: number }> {
    const out = new Map<string, { expenseMinor: number; incomeMinor: number; count: number }>();
    for (const [key, t] of this.totals) {
      const [u, sk] = key.split("|");
      if (u !== userId || sk.split("#")[2] !== dimension) continue;
      if (t.expenseMinor === 0 && t.incomeMinor === 0 && t.count === 0) continue;
      out.set(sk.slice("MONTH#".length), { ...t });
    }
    return out;
  }

  /** Puts one month item as the backfill would (004 tests of SpendingAnalyticsService). */
  seedMonth(userId: string, r: MonthRollup) {
    this.totals.set(monthKey(userId, r.month, r.dimension, r.dimensionId, r.currency), { expenseMinor: r.expenseMinor, incomeMinor: r.incomeMinor, count: r.count });
  }

  private rollups(userId: string): MonthRollup[] {
    return [...this.totals.entries()].flatMap(([key, t]) => {
      const [u, sk] = key.split("|");
      if (u !== userId) return [];
      const parts = sk.split("#");
      const [, month, dimension] = parts;
      const currency = parts[parts.length - 1] as Currency;
      const dimensionId = parts.length === 5 ? parts[3] : undefined;
      return [{ month, dimension: dimension as MonthRollup["dimension"], ...(dimensionId ? { dimensionId } : {}), currency, ...t }];
    });
  }

  /** The reads were asked for; tests check no other partition is touched (FR-030). */
  readonly reads: { userId: string; op: string }[] = [];

  /** Like AggregateRepository.getMonths: the `TOTAL` items of both currencies for these months. */
  async getMonths(userId: string, months: string[]): Promise<MonthRollup[]> {
    this.reads.push({ userId, op: "getMonths" });
    return this.rollups(userId).filter((r) => r.dimension === "TOTAL" && months.includes(r.month));
  }

  /** Like AggregateRepository.getMonth: a month's items of one dimension, both currencies. */
  async getMonth(userId: string, month: string, dimension: MonthRollup["dimension"]): Promise<MonthRollup[]> {
    this.reads.push({ userId, op: `getMonth:${dimension}` });
    return this.rollups(userId).filter((r) => r.dimension === dimension && r.month === month);
  }

  /** Like AggregateRepository.latestMonthBefore: the latest earlier month whose TOTAL has count > 0. */
  async latestMonthBefore(userId: string, month: string): Promise<string | null> {
    this.reads.push({ userId, op: "latestMonthBefore" });
    const months = this.rollups(userId).filter((r) => r.dimension === "TOTAL" && r.count > 0 && r.month < month).map((r) => r.month).sort();
    return months.length ? months[months.length - 1] : null;
  }

  /** Like AggregateRepository.querySlices: the user's slices dated from `from` to `to`. */
  async querySlices(userId: string, from: string, to: string): Promise<SpendingSlice[]> {
    this.queries.push({ userId, from, to });
    return [...this.slices.values()]
      .filter((s) => s.userId === userId && s.localDate >= from && s.localDate <= to)
      .map(({ userId: _u, ...s }) => structuredClone(s));
  }

  /** A user's `CURRENCY#` count, or 0 (005 research R7). */
  currencyCount(userId: string, currency: Currency): number {
    return this.currencies.get(`${userId}|CURRENCY#${currency}`) ?? 0;
  }

  /** Like AggregateRepository.getCurrencyCounts: the user's two CURRENCY# items that exist. */
  async getCurrencyCounts(userId: string): Promise<{ currency: Currency; count: number }[]> {
    this.reads.push({ userId, op: "getCurrencyCounts" });
    return (["CRC", "USD"] as Currency[]).filter((c) => this.currencies.has(`${userId}|CURRENCY#${c}`)).map((c) => ({ currency: c, count: this.currencyCount(userId, c) }));
  }

  /** Like AggregateRepository.getFxLatest. */
  async getFxLatest(): Promise<StoredFxRate | undefined> {
    return this.fx ? structuredClone(this.fx) : undefined;
  }

  /** Like AggregateRepository.putFxLatest: refused (false) when the stored rateDate is newer. */
  async putFxLatest(item: StoredFxRate): Promise<boolean> {
    this.fxWrites.push({ key: "FX#USD-CRC|LATEST", op: "put" });
    if (this.fx?.rateDate && item.rateDate && this.fx.rateDate > item.rateDate) return false;
    this.fx = structuredClone(item);
    return true;
  }

  /** Like AggregateRepository.markFxFailure: sets failedAt, keeping the rest. */
  async markFxFailure(at: string): Promise<void> {
    this.fxWrites.push({ key: "FX#USD-CRC|LATEST", op: "failedAt" });
    this.fx = { ...(this.fx ?? {}), failedAt: at };
  }

  seedSlice(userId: string, slice: SpendingSlice) {
    this.slices.set(`${userId}|SLICE#${slice.localDate}#${slice.currency}#${slice.categoryId ?? "-"}#${slice.tagsetKey ?? slice.tagIds.join(",")}`, { userId, ...structuredClone(slice) });
  }
}

/** A DynamoDB TransactionCanceledException with one reason per item. */
export function cancelled(...codes: string[]) {
  return Object.assign(new Error("Transaction cancelled"), { name: "TransactionCanceledException", CancellationReasons: codes.map((Code) => ({ Code })) });
}
