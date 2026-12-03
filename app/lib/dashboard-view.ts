import type { Currency, MonthTotal, SpendingSummary } from "@shared/types";

/** What the dashboard shows (004 data-model.md DashboardView, research R5). */
export interface DashboardView {
  currency: Currency;
  /** "Colones | Dollars": both currencies have data in the twelve months (FR-028a). */
  showSwitch: boolean;
  month: string;
  /** The month picker stops here (S1.3): the month of the first transaction. */
  earliestMonth: string | null;
  currentMonth: string;
  /** The month shown has data in the other currency (FR-028b). */
  otherCurrencyHasData: boolean;
  /** No spending and no income in any month (FR-007). */
  empty: boolean;
  /** A month older than the twelve: the six months ending with it, which the page still has to load (research R5). */
  extraRange: { from: string; to: string } | null;
}

export interface DashboardParams {
  month?: string | string[];
  currency?: string | string[];
  groupBy?: string | string[];
}

const CURRENCIES: Currency[] = ["CRC", "USD"];
const other = (c: Currency): Currency => (c === "CRC" ? "USD" : "CRC");
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const isMonth = (v: unknown): v is string => typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

/** The month `by` months after `month` (yyyy-mm). */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Today's month in Costa Rica, which decides every transaction's month (FR-031). */
export function costaRicaMonth(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica", year: "numeric", month: "2-digit" }).format(now).slice(0, 7);
}

/** The twelve months ending with the current month: what both pages load (research R5). */
export function dashboardRange(now: Date): { from: string; to: string } {
  const to = costaRicaMonth(now);
  return { from: shiftMonth(to, -11), to };
}

/** The row of one month and currency, or zeros (FR-028: one currency per figure). */
export function monthRow(months: MonthTotal[], month: string, currency: Currency): MonthTotal {
  return months.find((r) => r.month === month && r.currency === currency) ?? { month, currency, incomeMinor: 0, expenseMinor: 0, count: 0 };
}

const has = (rows: MonthTotal[], currency: Currency) => rows.some((r) => r.currency === currency && r.count > 0);

/**
 * The currency, month, switch, and notice of the dashboard (research R5): `summary` holds the
 * twelve months ending with the current month; `extra`, when the page loaded it, the months of
 * `extraRange`.
 */
export function dashboardView(summary: SpendingSummary, params: DashboardParams, now: Date, extra?: SpendingSummary): DashboardView {
  const currentMonth = costaRicaMonth(now);
  const twelve = summary.months;
  const from = shiftMonth(currentMonth, -11);
  const rows = [...twelve, ...(extra?.months ?? [])];
  const empty = !twelve.some((r) => r.count > 0) && !summary.latestEarlierMonth;
  const showSwitch = has(twelve, "CRC") && has(twelve, "USD");

  const urlCurrency = first(params.currency);
  const urlMonth = first(params.month);
  const earlier = summary.latestEarlierMonth;

  let currency: Currency;
  const withData = CURRENCIES.filter((c) => has(twelve, c));
  const earlierWithData = earlier ? CURRENCIES.filter((c) => monthRow(rows, earlier, c).count > 0) : [];
  const shared = new Set(summary.accountCurrencies);
  if (urlCurrency === "CRC" || urlCurrency === "USD") currency = urlCurrency;
  else if (withData.length === 1) currency = withData[0];
  else if (withData.length === 0 && earlierWithData.length === 1) currency = earlierWithData[0];
  else if (shared.size === 1) currency = [...shared][0];
  else currency = "CRC";

  let month: string;
  if (isMonth(urlMonth)) {
    month = urlMonth > currentMonth ? currentMonth : urlMonth;
    if (summary.firstMonth && month < summary.firstMonth) month = summary.firstMonth;
  } else {
    const inCurrency = twelve.filter((r) => r.currency === currency && r.count > 0).map((r) => r.month).sort();
    month = monthRow(twelve, currentMonth, currency).count > 0 ? currentMonth : inCurrency.length ? inCurrency[inCurrency.length - 1] : earlier ?? currentMonth;
  }

  const older = !empty && month < from;
  return {
    currency,
    showSwitch,
    month,
    earliestMonth: summary.firstMonth,
    currentMonth,
    otherCurrencyHasData: monthRow(rows, month, other(currency)).count > 0,
    empty,
    extraRange: older && !extra ? { from: shiftMonth(month, -5), to: month } : null,
  };
}
