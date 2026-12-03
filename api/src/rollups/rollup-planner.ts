import { flow } from "@shared/money";
import type { Currency, Transaction } from "@shared/types";
import { sortedTags, tagsetKey } from "./slice-key";

/**
 * One `ADD` on a month rollup item (002 data-model.md SpendingRollup): a category or tag, or
 * with no id the month total and the month's untagged spending (004 research R1, R2).
 */
export interface MonthDelta {
  month: string;
  dimension: "CAT" | "TAG" | "TOTAL" | "UNTAGGED";
  /** Absent for TOTAL and UNTAGGED. */
  dimensionId?: string;
  currency: Currency;
  expenseMinor: number;
  incomeMinor: number;
  count: number;
}

/** One `ADD` on a spending slice (003 data-model.md SpendingSlice, research R3). */
export interface SliceDelta {
  dimension: "SLICE";
  localDate: string;
  currency: Currency;
  categoryId?: string;
  tagIds: string[];
  tagsetKey: string;
  spentMinor: number;
  count: number;
}

/** One `ADD` on the user's count of transactions in a currency (005 research R7). */
export interface CurrencyDelta {
  dimension: "CURRENCY";
  currency: Currency;
  count: number;
}

export type RollupDelta = MonthDelta | SliceDelta | CurrencyDelta;

/** The item a delta adds to; each key appears once in a TransactWriteItems. */
export function deltaKey(d: RollupDelta): string {
  if (d.dimension === "CURRENCY") return `CURRENCY#${d.currency}`;
  return d.dimension === "SLICE" ? `SLICE#${d.localDate}#${d.currency}#${d.categoryId ?? "-"}#${d.tagsetKey}` : `${d.month}#${d.dimension}${d.dimensionId ? `#${d.dimensionId}` : ""}#${d.currency}`;
}

export function isMonthDelta(d: RollupDelta): d is MonthDelta {
  return d.dimension !== "SLICE" && d.dimension !== "CURRENCY";
}

type Side = Transaction | Transaction[] | undefined;
const list = (side: Side): Transaction[] => (side === undefined ? [] : Array.isArray(side) ? side : [side]);

const isZero = (d: RollupDelta) => (d.dimension === "CURRENCY" ? d.count === 0 : d.dimension === "SLICE" ? d.spentMinor === 0 && d.count === 0 : d.expenseMinor === 0 && d.incomeMinor === 0 && d.count === 0);

/**
 * The rollup deltas of a write (002 research R1, 003 research R3): the old versions'
 * contributions with a negative sign, the new ones' with a positive sign, summed per key, with
 * zero-net keys dropped so each item appears at most once in a TransactWriteItems. Each counted
 * transaction contributes to its category and tags of the month, to the month total, to the
 * month's untagged spending when it is spending without tags (004 research R1, R2), and to one
 * spending slice; no budget is involved. Every transaction, of every kind, also counts once in
 * its currency's `CURRENCY` item (005 research R7), a term apart from `contribution`.
 */
export const RollupPlanner = {
  plan(old: Side, next: Side): RollupDelta[] {
    const byKey = new Map<string, RollupDelta>();
    const add = (t: Transaction, sign: 1 | -1) => {
      for (const d of [...contribution(t), { dimension: "CURRENCY" as const, currency: t.currency, count: 1 }]) {
        const key = deltaKey(d);
        const sum = byKey.get(key) ?? (d.dimension === "CURRENCY" ? { ...d, count: 0 } : d.dimension === "SLICE" ? { ...d, spentMinor: 0, count: 0 } : { ...d, expenseMinor: 0, incomeMinor: 0, count: 0 });
        if (sum.dimension === "SLICE" && d.dimension === "SLICE") {
          sum.spentMinor += sign * d.spentMinor;
        } else if (isMonthDelta(sum) && isMonthDelta(d)) {
          sum.expenseMinor += sign * d.expenseMinor;
          sum.incomeMinor += sign * d.incomeMinor;
        }
        sum.count += sign * d.count;
        byKey.set(key, sum);
      }
    };
    for (const t of list(old)) add(t, -1);
    for (const t of list(next)) add(t, 1);
    return [...byKey.values()].filter((d) => !isZero(d));
  },
};

/** What one transaction adds to its category's and each tag's totals, its month total, and its slice; nothing for `excluded`. */
function contribution(t: Transaction): RollupDelta[] {
  const f = flow(t.kind);
  if (f === "excluded") return [];
  const expenseMinor = f === "expense" ? t.amountMinor : f === "refund" ? -t.amountMinor : 0;
  const incomeMinor = f === "income" ? t.amountMinor : 0;
  const base = { month: t.localDate.slice(0, 7), currency: t.currency, expenseMinor, incomeMinor, count: 1 };
  const out: RollupDelta[] = [];
  if (t.categoryId) out.push({ ...base, dimension: "CAT", dimensionId: t.categoryId });
  for (const tag of new Set(t.tagIds ?? [])) out.push({ ...base, dimension: "TAG", dimensionId: tag });
  out.push({ ...base, dimension: "TOTAL" });
  if ((f === "expense" || f === "refund") && !(t.tagIds ?? []).length) out.push({ ...base, dimension: "UNTAGGED" });
  if (f === "expense" || f === "refund") {
    const tags = sortedTags(t.tagIds);
    out.push({ dimension: "SLICE", localDate: t.localDate, currency: t.currency, ...(t.categoryId ? { categoryId: t.categoryId } : {}), tagIds: tags, tagsetKey: tagsetKey(tags), spentMinor: expenseMinor, count: 1 });
  }
  return out;
}
