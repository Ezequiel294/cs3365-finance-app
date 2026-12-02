import { formatMoney } from "@shared/money";
import type { Account, BudgetProgress, Currency } from "@shared/types";

/** A budget amount: whole units when the amount is whole ("$300"), else with cents. */
export function budgetAmount(minor: number, currency: Currency): string {
  return formatMoney(minor, currency, { dropZeroCents: true });
}

/** "{spent} of {limit} · {remaining} left", or "… · {overBy} over" (class diagram 2d). */
export function budgetFigures(p: BudgetProgress): string {
  const c = p.budget.currency;
  const tail = p.overByMinor > 0 ? `${budgetAmount(p.overByMinor, c)} over` : `${budgetAmount(p.remainingMinor, c)} left`;
  return `${budgetAmount(p.spentMinor, c)} of ${budgetAmount(p.limitMinor, c)} · ${tail}`;
}

/** The Budgets header subtitle. */
export function headerSubtitle(onTrack: number, over: number): string {
  return `${onTrack} on track, ${over} over`;
}

/** The currency the budget form starts with: the one every account shares, else none (S1.14). */
export function preselectedCurrency(accounts: Pick<Account, "currency">[]): Currency | undefined {
  const set = new Set(accounts.map((a) => a.currency));
  return set.size === 1 ? [...set][0] : undefined;
}
