import { formatMoney } from "@shared/money";
import { roundDiv } from "@shared/periods";
import type { CategoryBreakdown, CategoryShare, TagBreakdown, TagTotal } from "@shared/types";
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
  /** Tag view: "{amount} of {month}'s spending has no tag." (S3.2). */
  untagged?: string;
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
    // A row below zero has no share: a negative share is not a share of what was spent (T064).
    ...(r.shareBps !== undefined && r.expenseMinor > 0 ? { share: percent(r.shareBps) } : {}),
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

export const TAG_NOTE = "A purchase with two tags counts in both, so tags can add up to more than the total.";

/**
 * The tag view (S3.1–S3.4, FR-014, FR-015, research R6): tags ranked by amount with no share,
 * six rows then "{n} more tags" with no amount (their amounts overlap), tags below zero after
 * them, a limit marker where the API gave one, and the untagged line. `spentMinor` is the
 * month's Spent in the same currency.
 */
export function tagView(b: TagBreakdown, spentMinor: number): BreakdownView {
  const month = monthLabel(b.month);
  if (spentMinor <= 0) return { headline: `Nothing spent in ${month}.`, rows: [], after: [], empty: true };
  const toRow = (t: TagTotal): BreakdownRow => ({
    key: t.tagId,
    label: t.name,
    valueMinor: t.expenseMinor,
    amount: formatMoney(t.expenseMinor, b.currency),
    muted: false,
    noBar: t.expenseMinor < 0,
    ...(t.limitMinor !== undefined ? { markerMinor: t.limitMinor, markerLabel: `Limit ${formatMoney(t.limitMinor, b.currency, { dropZeroCents: true })}` } : {}),
  });
  const ranked = b.rows.filter((t) => t.expenseMinor > 0).map(toRow).sort(byValueThenName);
  const below = b.rows.filter((t) => t.expenseMinor < 0).map(toRow).sort(byValueThenName);
  const rest = ranked.slice(MAX_ROWS);
  return {
    headline: TAG_NOTE,
    rows: ranked.slice(0, MAX_ROWS),
    ...(rest.length ? { tail: { label: `${rest.length} more tags`, rows: rest } } : {}),
    after: below,
    empty: false,
    ...(b.untaggedMinor !== 0 ? { untagged: `${formatMoney(b.untaggedMinor, b.currency)} of ${month}'s spending has no tag.` } : {}),
  };
}
