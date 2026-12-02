import { flow } from "@shared/money";
import type { Transaction } from "@shared/types";
import type { FakeAggregates } from "./fake-aggregates";

type Sums = Map<string, { expenseMinor: number; incomeMinor: number; count: number }>;

/**
 * SC-003 (004 research R1, R2): what each month's `TOTAL` and `UNTAGGED` items must hold for
 * these transactions, keyed like FakeAggregates.monthItems, zero items left out.
 */
export function expectedMonthItems(txns: Transaction[], dimension: "TOTAL" | "UNTAGGED"): Sums {
  const out: Sums = new Map();
  for (const t of txns) {
    const f = flow(t.kind);
    if (f === "excluded") continue;
    if (dimension === "UNTAGGED" && (f === "income" || (t.tagIds ?? []).length > 0)) continue;
    const key = `${t.localDate.slice(0, 7)}#${dimension}#${t.currency}`;
    const s = out.get(key) ?? { expenseMinor: 0, incomeMinor: 0, count: 0 };
    if (f === "expense") s.expenseMinor += t.amountMinor;
    if (f === "refund") s.expenseMinor -= t.amountMinor;
    if (f === "income") s.incomeMinor += t.amountMinor;
    s.count += 1;
    out.set(key, s);
  }
  for (const [k, s] of out) if (s.expenseMinor === 0 && s.incomeMinor === 0 && s.count === 0) out.delete(k);
  return out;
}

/** Both sides of the SC-003 check for one user, ready for `toEqual`. */
export function monthInvariant(txns: Transaction[], aggs: FakeAggregates, userId: string, dimension: "TOTAL" | "UNTAGGED" = "TOTAL") {
  const sort = (m: Sums) => Object.fromEntries([...m.entries()].sort(([a], [b]) => a.localeCompare(b)));
  return { actual: sort(aggs.monthItems(userId, dimension)), expected: sort(expectedMonthItems(txns, dimension)) };
}
