import { formatMoney } from "@shared/money";
import type { Account, BudgetProgress, Currency } from "@shared/types";

/** A budget amount: whole units when the amount is whole ("$300"), else with cents. */
export function budgetAmount(minor: number, currency: Currency): string {
  return formatMoney(minor, currency, { dropZeroCents: true });
}

/** "{spent} of {limit} · {percent}% · {remaining} left", or "… · {overBy} over" (class diagram 2d). */
export function budgetFigures(p: BudgetProgress): string {
  const c = p.budget.currency;
  const tail = p.overByMinor > 0 ? `${budgetAmount(p.overByMinor, c)} over` : `${budgetAmount(p.remainingMinor, c)} left`;
  return `${budgetAmount(p.spentMinor, c)} of ${budgetAmount(p.limitMinor, c)} · ${p.percent}% · ${tail}`;
}

/** The pace sentence under the meter (Clarification 3, FR-015). */
export function paceSentence(p: BudgetProgress): string {
  if (p.pace === "on") return "On pace";
  return `${budgetAmount(p.paceByMinor, p.budget.currency)} ${p.pace === "ahead" ? "ahead of" : "under"} an even pace`;
}

const PERIOD_NAMES = { WEEKLY: "Weekly", MONTHLY: "Monthly", QUARTERLY: "Quarterly", YEARLY: "Yearly", CUSTOM: "Custom" } as const;

function utc(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** "Aug 1" (class diagram 2d dates). */
export function shortDate(iso: string): string {
  return utc(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** The period line (class diagram 2d, research R10). */
export function periodLine(p: BudgetProgress): string {
  const b = p.budget;
  const left = p.daysLeft === 0 ? "last day" : p.daysLeft === 1 ? "1 day left" : `${p.daysLeft} days left`;
  if (b.period === "WEEKLY") return `Weekly · ends ${utc(p.periodEnd).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })} · ${left}`;
  if (b.period === "CUSTOM") {
    if (p.state === "upcoming") return `Starts ${shortDate(b.startDate!)}`;
    if (p.state === "ended") return `Ended ${shortDate(b.endDate!)} · final figures`;
    return `${shortDate(b.startDate!)} – ${shortDate(b.endDate!)} · ${left}`;
  }
  return `${PERIOD_NAMES[b.period]} · ${left}`;
}

/** The details chart's title. */
export function burndownTitle(name: string): string {
  return `${name}: spending against an even pace`;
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
