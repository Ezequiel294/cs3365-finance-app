import { flow } from "@shared/money";
import type { Currency, Transaction } from "@shared/types";

export interface CurrencySummary {
  currency: Currency;
  count: number;
  spentMinor: number;
  inMinor: number;
}

/** Spent and money in per currency; currencies are never added together (constitution VI). */
export function summarize(transactions: Transaction[]): CurrencySummary[] {
  const byCurrency = new Map<Currency, CurrencySummary>();
  for (const t of transactions) {
    const s = byCurrency.get(t.currency) ?? { currency: t.currency, count: 0, spentMinor: 0, inMinor: 0 };
    s.count += 1;
    const f = flow(t.kind);
    if (f === "expense") s.spentMinor += t.amountMinor;
    else if (f === "refund") s.spentMinor -= t.amountMinor;
    else if (f === "income") s.inMinor += t.amountMinor;
    byCurrency.set(t.currency, s);
  }
  return [...byCurrency.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}
