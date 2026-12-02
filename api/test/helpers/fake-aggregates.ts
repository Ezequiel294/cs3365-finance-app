import type { SpendingSlice } from "@shared/types";
import type { RollupDelta } from "../../src/rollups/rollup-planner";

/** In-memory stand-in for AggregateRepository: `ADD` items keyed like the real SK. */
export class FakeAggregates {
  readonly totals = new Map<string, { expenseMinor: number; incomeMinor: number; count: number }>();
  /** Spending slices by `${userId}|SLICE#…` (003 research R3). */
  readonly slices = new Map<string, SpendingSlice & { userId: string }>();
  /** The date ranges querySlices was asked for. */
  readonly queries: { userId: string; from: string; to: string }[] = [];

  addItems(userId: string, deltas: RollupDelta[]) {
    return deltas.map((delta) => ({ kind: "add" as const, userId, delta }));
  }

  apply(items: unknown[]) {
    for (const item of items as Array<{ kind?: string; userId: string; delta: RollupDelta }>) {
      if (item?.kind !== "add") continue;
      const d = item.delta;
      if (d.dimension === "SLICE") {
        const key = `${item.userId}|SLICE#${d.localDate}#${d.currency}#${d.categoryId ?? "-"}#${d.tagsetKey}`;
        const s = this.slices.get(key) ?? { userId: item.userId, localDate: d.localDate, currency: d.currency, ...(d.categoryId ? { categoryId: d.categoryId } : {}), tagIds: [...d.tagIds], tagsetKey: d.tagsetKey, spentMinor: 0, count: 0 };
        s.spentMinor += d.spentMinor;
        s.count += d.count;
        this.slices.set(key, s);
        continue;
      }
      const key = `${item.userId}|MONTH#${d.month}#${d.dimension}#${d.dimensionId}#${d.currency}`;
      const t = this.totals.get(key) ?? { expenseMinor: 0, incomeMinor: 0, count: 0 };
      t.expenseMinor += d.expenseMinor;
      t.incomeMinor += d.incomeMinor;
      t.count += d.count;
      this.totals.set(key, t);
    }
  }

  /** The total for one rollup item, or zeros. */
  get(userId: string, month: string, dimension: "CAT" | "TAG", id: string, currency: string) {
    return this.totals.get(`${userId}|MONTH#${month}#${dimension}#${id}#${currency}`) ?? { expenseMinor: 0, incomeMinor: 0, count: 0 };
  }

  /** Like AggregateRepository.querySlices: the user's slices dated from `from` to `to`. */
  async querySlices(userId: string, from: string, to: string): Promise<SpendingSlice[]> {
    this.queries.push({ userId, from, to });
    return [...this.slices.values()]
      .filter((s) => s.userId === userId && s.localDate >= from && s.localDate <= to)
      .map(({ userId: _u, ...s }) => structuredClone(s));
  }

  seedSlice(userId: string, slice: SpendingSlice) {
    this.slices.set(`${userId}|SLICE#${slice.localDate}#${slice.currency}#${slice.categoryId ?? "-"}#${slice.tagsetKey ?? slice.tagIds.join(",")}`, { userId, ...structuredClone(slice) });
  }
}

/** A DynamoDB TransactionCanceledException with one reason per item. */
export function cancelled(...codes: string[]) {
  return Object.assign(new Error("Transaction cancelled"), { name: "TransactionCanceledException", CancellationReasons: codes.map((Code) => ({ Code })) });
}
