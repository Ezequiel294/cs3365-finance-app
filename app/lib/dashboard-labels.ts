import { formatMoney } from "@shared/money";
import type { Currency, MonthTotal } from "@shared/types";

// 004 wording (class diagram §2d Dashboard, research R9). Months are written "Oct 2026" (FR-027a).
const NAMES: Record<Currency, string> = { CRC: "colones", USD: "dollars" };
const ADJECTIVE: Record<Currency, string> = { CRC: "colones", USD: "dollar" };

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

export interface TileValues {
  spent: string;
  moneyIn: string;
  /** Signed: "+₡70,000" or "−₡80,000" (S1.5). */
  leftOver: string;
  leftOverMinor: number;
  toReview: string;
  toReviewCaption?: string;
}

/** Spent, Money in, Left over, and To review for one month in one currency (FR-004, FR-005). */
export function tiles(row: MonthTotal, reviewCount: number): TileValues {
  const leftOverMinor = row.incomeMinor - row.expenseMinor;
  return {
    spent: formatMoney(row.expenseMinor, row.currency),
    moneyIn: formatMoney(row.incomeMinor, row.currency),
    leftOver: formatMoney(leftOverMinor, row.currency, { signed: true }),
    leftOverMinor,
    toReview: String(reviewCount),
    ...(reviewCount === 0 ? { toReviewCaption: "All caught up" } : {}),
  };
}

/** The footnote of both pages (S1.11, S4.9). */
export function footnote(currency: Currency): string {
  return `All amounts in ${NAMES[currency]}. Transfers between your own accounts and card payments are not counted.`;
}

/** The other-currency notice (S1.14, FR-028b); `shown` is the currency on the page. */
export function otherCurrencyNotice(shown: Currency, month: string): string {
  const other: Currency = shown === "CRC" ? "USD" : "CRC";
  return `You also have ${ADJECTIVE[other]} transactions in ${monthLabel(month)}.`;
}

/** "Colones", "Dollars" for the switch. */
export const CURRENCY_LABELS: Record<Currency, string> = { CRC: "Colones", USD: "Dollars" };
