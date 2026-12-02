import type { Account, Currency, MonthTotal, SpendingSummary } from "@shared/types";
import type { MonthRollup, MonthStore } from "../repositories/aggregate-repository";

export interface SpendingAnalyticsDeps {
  aggregates: MonthStore;
  transactions: { firstLocalDate?(userId: string): Promise<string | undefined> };
  reference: { listAccounts(userId: string): Promise<Account[]> };
}

const CURRENCIES: Currency[] = ["CRC", "USD"];

/** Every month from `from` to `to`, both yyyy-mm and included. */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let [y, m] = from.split("-").map(Number);
  for (let guard = 0; guard < 1200; guard++) {
    const month = `${y}-${String(m).padStart(2, "0")}`;
    if (month > to) break;
    out.push(month);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

const zero = (month: string, currency: Currency): MonthTotal => ({ month, currency, incomeMinor: 0, expenseMinor: 0, count: 0 });
const point = (r: MonthRollup): MonthTotal => ({ month: r.month, currency: r.currency, incomeMinor: r.incomeMinor, expenseMinor: r.expenseMinor, count: r.count });

/**
 * The dashboard's and "Money in and out"'s figures (class diagram §8, 004 research R1–R6),
 * read from stored month items only; every read is under the caller's partition (FR-030).
 * Rows come back unordered: the pages rank and fold them (app/lib/breakdown.ts).
 */
export class SpendingAnalyticsService {
  constructor(private readonly deps: SpendingAnalyticsDeps) {}

  /** Both currencies of every month in the range, zero-filled, with the opening-month inputs (research R5). */
  async summary(userId: string, from: string, to: string): Promise<SpendingSummary> {
    const months = monthsBetween(from, to);
    const [items, first, accounts] = await Promise.all([
      this.deps.aggregates.getMonths(userId, months),
      this.deps.transactions.firstLocalDate ? this.deps.transactions.firstLocalDate(userId) : Promise.resolve(undefined),
      this.deps.reference.listAccounts(userId),
    ]);
    const byKey = new Map(items.map((r) => [`${r.month}#${r.currency}`, point(r)]));
    const rows = months.flatMap((m) => CURRENCIES.map((c) => byKey.get(`${m}#${c}`) ?? zero(m, c)));
    const hasData = rows.some((r) => r.count > 0);
    return {
      months: rows,
      firstMonth: first ? first.slice(0, 7) : null,
      accountCurrencies: [...new Set(accounts.map((a) => a.currency))],
      latestEarlierMonth: hasData ? null : await this.deps.aggregates.latestMonthBefore(userId, from),
    };
  }
}
