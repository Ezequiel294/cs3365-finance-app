import { flow } from "@shared/money";
import type { Currency, Transaction } from "@shared/types";

/** One `ADD` on a category or tag rollup item (data-model.md SpendingRollup). */
export interface RollupDelta {
  month: string;
  dimension: "CAT" | "TAG";
  dimensionId: string;
  currency: Currency;
  expenseMinor: number;
  incomeMinor: number;
  count: number;
}

type Side = Transaction | Transaction[] | undefined;
const list = (side: Side): Transaction[] => (side === undefined ? [] : Array.isArray(side) ? side : [side]);

/**
 * The rollup deltas of a write (research R1): the old versions' contributions with a negative
 * sign, the new ones' with a positive sign, summed per key, with zero-net keys dropped so each
 * rollup item appears at most once in a TransactWriteItems.
 */
export const RollupPlanner = {
  plan(old: Side, next: Side): RollupDelta[] {
    const byKey = new Map<string, RollupDelta>();
    const add = (t: Transaction, sign: 1 | -1) => {
      for (const d of contribution(t)) {
        const key = `${d.month}#${d.dimension}#${d.dimensionId}#${d.currency}`;
        const sum = byKey.get(key) ?? { ...d, expenseMinor: 0, incomeMinor: 0, count: 0 };
        sum.expenseMinor += sign * d.expenseMinor;
        sum.incomeMinor += sign * d.incomeMinor;
        sum.count += sign * d.count;
        byKey.set(key, sum);
      }
    };
    for (const t of list(old)) add(t, -1);
    for (const t of list(next)) add(t, 1);
    return [...byKey.values()].filter((d) => d.expenseMinor !== 0 || d.incomeMinor !== 0 || d.count !== 0);
  },
};

/** What one transaction adds to its category's and each tag's totals; nothing for `excluded`. */
function contribution(t: Transaction): RollupDelta[] {
  const f = flow(t.kind);
  if (f === "excluded") return [];
  const expenseMinor = f === "expense" ? t.amountMinor : f === "refund" ? -t.amountMinor : 0;
  const incomeMinor = f === "income" ? t.amountMinor : 0;
  const base = { month: t.localDate.slice(0, 7), currency: t.currency, expenseMinor, incomeMinor, count: 1 };
  const out: RollupDelta[] = [];
  if (t.categoryId) out.push({ ...base, dimension: "CAT", dimensionId: t.categoryId });
  for (const tag of new Set(t.tagIds ?? [])) out.push({ ...base, dimension: "TAG", dimensionId: tag });
  return out;
}
