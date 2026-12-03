import { roundDiv } from "@shared/periods";
import type { Account, Budget, Category, CategoryBreakdown, CategoryShare, Currency, MonthTotal, SpendingSummary, Tag, TagBreakdown, TagTotal } from "@shared/types";
import type { MonthRollup, MonthStore } from "../repositories/aggregate-repository";

export interface SpendingAnalyticsDeps {
  aggregates: MonthStore;
  transactions: { firstLocalDate?(userId: string): Promise<string | undefined> };
  reference: {
    listAccounts(userId: string): Promise<Account[]>;
    listCategories(userId: string): Promise<Category[]>;
    listTags(userId: string): Promise<Tag[]>;
    listBudgets(userId: string): Promise<Budget[]>;
  };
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

  /**
   * One row per category with spending in the month and currency, plus the uncategorized row
   * (`categoryId: null`): the month total minus its categories (research R2, R4).
   */
  async byCategory(userId: string, month: string, currency: Currency): Promise<CategoryBreakdown> {
    const [cats, totals, names] = await Promise.all([
      this.deps.aggregates.getMonth(userId, month, "CAT"),
      this.deps.aggregates.getMonths(userId, [month]),
      this.deps.reference.listCategories(userId),
    ]);
    const nameOf = new Map(names.map((c) => [c.id, c.name]));
    const spentMinor = totals.find((t) => t.currency === currency)?.expenseMinor ?? 0;
    const share = (v: number) => (spentMinor > 0 ? { shareBps: roundDiv(v * 10000, spentMinor) } : {});
    const rows: CategoryShare[] = cats
      .filter((c) => c.currency === currency && c.expenseMinor !== 0 && c.dimensionId)
      .map((c) => ({ categoryId: c.dimensionId!, name: nameOf.get(c.dimensionId!) ?? c.dimensionId!, expenseMinor: c.expenseMinor, ...share(c.expenseMinor) }));
    const uncategorized = spentMinor - rows.reduce((s, r) => s + r.expenseMinor, 0);
    if (uncategorized !== 0) rows.push({ categoryId: null, name: "Uncategorized", expenseMinor: uncategorized, ...share(uncategorized) });
    return { month, currency, spentMinor, rows };
  }

  /**
   * One row per tag with spending in the month and currency (a two-tag purchase in both), the
   * untagged amount, and a tag's limit only when exactly one MONTHLY budget in the same
   * currency, with no categories, targets that tag alone (research R6, FR-015).
   */
  async byTag(userId: string, month: string, currency: Currency): Promise<TagBreakdown> {
    const [tags, untagged, names, budgets] = await Promise.all([
      this.deps.aggregates.getMonth(userId, month, "TAG"),
      this.deps.aggregates.getMonth(userId, month, "UNTAGGED"),
      this.deps.reference.listTags(userId),
      this.deps.reference.listBudgets(userId),
    ]);
    const nameOf = new Map(names.map((t) => [t.id, t.name]));
    const limitFor = (tagId: string): Pick<TagTotal, "limitMinor" | "budgetName"> => {
      const matching = budgets.filter((b) => b.period === "MONTHLY" && b.currency === currency && b.categoryIds.length === 0 && b.tagIds.length === 1 && b.tagIds[0] === tagId);
      return matching.length === 1 ? { limitMinor: matching[0].limitMinor, budgetName: matching[0].name } : {};
    };
    const rows: TagTotal[] = tags
      .filter((t) => t.currency === currency && t.expenseMinor !== 0 && t.dimensionId)
      .map((t) => ({ tagId: t.dimensionId!, name: nameOf.get(t.dimensionId!) ?? t.dimensionId!, expenseMinor: t.expenseMinor, ...limitFor(t.dimensionId!) }));
    return { month, currency, rows, untaggedMinor: untagged.find((u) => u.currency === currency)?.expenseMinor ?? 0 };
  }
}
