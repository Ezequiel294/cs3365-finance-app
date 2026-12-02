import { formatMoney } from "@shared/money";
import type { Currency, MonthTotal, SpendingSummary } from "@shared/types";
import { monthLabel } from "./dashboard-labels";
import { costaRicaMonth, monthRow, shiftMonth } from "./dashboard-view";

// 004 research R8: the months shown, their totals, and the under-three-months state.
export const MIN_POINTS = 3;

export interface MonthSeries {
  months: MonthTotal[];
  showChart: boolean;
  /** "Trends appear after three months of data. You have {n} so far." (FR-023). */
  trendMessage?: string;
}

export interface CashflowView extends MonthSeries {
  empty: boolean;
  totals: { moneyIn: string; spent: string; leftOver: string; leftOverMinor: number };
  /** "Aug 2026 – Oct 2026". */
  range: string;
  /** Newest first. */
  table: MonthTotal[];
}

const trend = (n: number) => (n < MIN_POINTS ? { showChart: false, trendMessage: `Trends appear after three months of data. You have ${n} so far.` } : { showChart: true });

/** Every month from `from` to `to` in one currency, zeros where no row has data. */
function series(rows: MonthTotal[], from: string, to: string, currency: Currency): MonthTotal[] {
  const out: MonthTotal[] = [];
  for (let m = from; m <= to; m = shiftMonth(m, 1)) out.push(monthRow(rows, m, currency));
  return out;
}

const firstWithData = (rows: MonthTotal[], currency: Currency) => rows.filter((r) => r.currency === currency && r.count > 0).map((r) => r.month).sort()[0];

/** "Money in and out" for the twelve months ending with the current month (S4.1–S4.8). */
export function cashflowView(summary: SpendingSummary, currency: Currency, now: Date): CashflowView {
  const current = costaRicaMonth(now);
  const first = firstWithData(summary.months, currency);
  const months = first ? series(summary.months, first, current, currency) : [];
  const income = months.reduce((s, m) => s + m.incomeMinor, 0);
  const spent = months.reduce((s, m) => s + m.expenseMinor, 0);
  return {
    months,
    ...trend(months.length),
    empty: months.length === 0,
    totals: { moneyIn: formatMoney(income, currency), spent: formatMoney(spent, currency), leftOver: formatMoney(income - spent, currency, { signed: true }), leftOverMinor: income - spent },
    range: months.length ? `${monthLabel(months[0].month)} – ${monthLabel(months[months.length - 1].month)}` : "",
    table: [...months].reverse(),
  };
}

/** The dashboard's "Last 6 months": the six ending with its month, none before the first data (S4.7). */
export function lastSix(rows: MonthTotal[], month: string, currency: Currency): MonthSeries {
  const first = firstWithData(rows, currency);
  const start = shiftMonth(month, -5);
  const from = first && first > start ? first : start;
  const months = first && first <= month ? series(rows, from, month, currency) : [];
  return { months, ...trend(months.length) };
}
