import type { RollupDelta } from "../../src/rollups/rollup-planner";

/** In-memory stand-in for AggregateRepository: `ADD` items keyed like the real SK. */
export class FakeAggregates {
  readonly totals = new Map<string, { expenseMinor: number; incomeMinor: number; count: number }>();

  addItems(userId: string, deltas: RollupDelta[]) {
    return deltas.map((delta) => ({ kind: "add" as const, userId, delta }));
  }

  apply(items: unknown[]) {
    for (const item of items as Array<{ kind?: string; userId: string; delta: RollupDelta }>) {
      if (item?.kind !== "add") continue;
      const d = item.delta;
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
}

/** A DynamoDB TransactionCanceledException with one reason per item. */
export function cancelled(...codes: string[]) {
  return Object.assign(new Error("Transaction cancelled"), { name: "TransactionCanceledException", CancellationReasons: codes.map((Code) => ({ Code })) });
}
