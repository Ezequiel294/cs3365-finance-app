import { formatMoney } from "@shared/money";
import { roundDiv } from "@shared/periods";
import type { CategoryBreakdown, CategoryShare } from "@shared/types";
import { monthLabel } from "./dashboard-labels";

// 004 research R4: the page orders and folds the API's unordered rows.
export const MAX_ROWS = 6;

/** One row of the BarList, ready to print. */
export interface BreakdownRow {
  key: string;
  label: string;
  valueMinor: number;
  amount: string;
  /** "34%"; absent for tags and when nothing was spent. */
  share?: string;
  muted: boolean;
  /** Below zero: its amount and no bar (spec Edge Cases). */
  noBar: boolean;
  markerMinor?: number;
  markerLabel?: string;
}

export interface BreakdownView {
  headline: string;
  /** "{share}% of {month} is not filed yet. Review {n} transactions" (S2.2). */
  notFiled?: string;
  /** The ranked rows shown, at most six. */
  rows: BreakdownRow[];
  /** The rest of the ranked rows in one line that opens them (S2.5). */
  tail?: { label: string; rows: BreakdownRow[] };
  /** Rows below zero, then the muted rows. */
  after: BreakdownRow[];
  /** Nothing spent: no rows at all (S1.9). */
  empty: boolean;
}

const collator = new Intl.Collator("es");
const percent = (bps: number | undefined) => (bps === undefined ? undefined : `${roundDiv(bps, 100)}%`);
const isCatchAll = (r: CategoryShare) => r.categoryId === null || r.categoryId === "other";

/** Largest first, ties by name (`es` collation). */
export function byValueThenName<T extends { valueMinor: number; label: string }>(a: T, b: T): number {
  return b.valueMinor - a.valueMinor || collator.compare(a.label, b.label);
}

/** The category view of "Where the money went" (S2.1–S2.7, FR-008 to FR-012). */
export function categoryView(b: CategoryBreakdown, reviewCount: number): BreakdownView {
  const month = monthLabel(b.month);
  if (b.spentMinor <= 0) return { headline: `Nothing spent in ${month}.`, rows: [], after: [], empty: true };
  const toRow = (r: CategoryShare): BreakdownRow => ({
    key: r.categoryId ?? "uncategorized",
    label: r.name,
    valueMinor: r.expenseMinor,
    amount: formatMoney(r.expenseMinor, b.currency),
    ...(r.shareBps !== undefined ? { share: percent(r.shareBps) } : {}),
    muted: isCatchAll(r),
    noBar: r.expenseMinor < 0,
  });
  const ranked = b.rows.filter((r) => !isCatchAll(r) && r.expenseMinor > 0).map(toRow).sort(byValueThenName);
  const below = b.rows.filter((r) => !isCatchAll(r) && r.expenseMinor < 0).map(toRow).sort(byValueThenName);
  const other = b.rows.filter((r) => r.categoryId === "other" && r.expenseMinor !== 0).map(toRow);
  const uncategorized = b.rows.find((r) => r.categoryId === null && r.expenseMinor !== 0);
  const shown = ranked.slice(0, MAX_ROWS);
  const rest = ranked.slice(MAX_ROWS);
  const top = ranked[0];
  const headline = top ? `${top.label} took ${top.share} of ${month}` : `No category stands out in ${month}: everything is in Other or not filed yet.`;
  return {
    headline,
    ...(uncategorized ? { notFiled: `${percent(uncategorized.shareBps)} of ${month} is not filed yet. Review ${reviewCount} transactions` } : {}),
    rows: shown,
    ...(rest.length ? { tail: { label: `${rest.length} smaller categories · ${formatMoney(rest.reduce((s, r) => s + r.valueMinor, 0), b.currency)}`, rows: rest } } : {}),
    after: [...below, ...other, ...(uncategorized ? [toRow(uncategorized)] : [])],
    empty: false,
  };
}
