import { PeriodCalculator, roundDiv } from "@shared/periods";
import type { Budget, BudgetOverview, BudgetProgress, BurndownSeries, SpendingSlice } from "@shared/types";
import { NotFoundError } from "../errors";
import { BudgetMatcher } from "../budgets/budget-matcher";
import type { SliceStore } from "../repositories/aggregate-repository";

export interface BudgetAnalyticsDeps {
  budgets: { listBudgets(userId: string): Promise<Budget[]> };
  slices: SliceStore;
}

interface Window {
  budget: Budget;
  start: string;
  end: string;
}

/** Merges overlapping date ranges so each slice is read once. */
function mergeRanges(windows: { start: string; end: string }[]): { start: string; end: string }[] {
  const sorted = [...windows].sort((a, b) => a.start.localeCompare(b.start));
  const out: { start: string; end: string }[] = [];
  for (const w of sorted) {
    const last = out[out.length - 1];
    if (last && w.start <= last.end) {
      if (w.end > last.end) last.end = w.end;
    } else out.push({ ...w });
  }
  return out;
}

/**
 * The Budgets page's figures (003 research R6): each budget's current period, the slices of
 * those periods read once, and the matching ones summed per budget. Nothing is stored.
 */
export class BudgetAnalyticsService {
  constructor(private readonly deps: BudgetAnalyticsDeps) {}

  async progress(userId: string, today: string): Promise<BudgetOverview> {
    const budgets = await this.deps.budgets.listBudgets(userId);
    if (budgets.length === 0) return { budgets: [], onTrack: 0, over: 0 };
    const windows: Window[] = budgets.map((budget) => ({ budget, start: PeriodCalculator.periodStart(today, budget), end: PeriodCalculator.periodEnd(today, budget) }));
    const slices = await this.readSlices(userId, windows);
    const progress = windows.map((w) => this.figures(w, slices, today));
    // Highest percentage first, which puts every budget over its limit first (research R6).
    progress.sort((a, b) => b.percent - a.percent || a.budget.name.localeCompare(b.budget.name, "es"));
    const over = progress.filter((p) => p.spentMinor > p.limitMinor).length;
    return { budgets: progress, onTrack: progress.length - over, over };
  }

  private async readSlices(userId: string, windows: { start: string; end: string }[]): Promise<SpendingSlice[]> {
    const pages = await Promise.all(mergeRanges(windows).map((r) => this.deps.slices.querySlices(userId, r.start, r.end)));
    return pages.flat();
  }

  private figures(w: Window, slices: SpendingSlice[], today: string): BudgetProgress {
    const spentMinor = slices.filter((s) => s.localDate >= w.start && s.localDate <= w.end && BudgetMatcher.matches(s, w.budget)).reduce((n, s) => n + s.spentMinor, 0);
    const limitMinor = w.budget.limitMinor;
    const expectedMinor = roundDiv(limitMinor * PeriodCalculator.elapsedDays(today, w.budget), PeriodCalculator.daysInPeriod(today, w.budget));
    const gap = spentMinor - expectedMinor;
    // Clarification 3: within 5% of the limit either side of the even pace is "on pace".
    const pace = Math.abs(gap) <= roundDiv(limitMinor * 5, 100) ? "on" : gap > 0 ? "ahead" : "under";
    return {
      budget: w.budget,
      periodStart: w.start,
      periodEnd: w.end,
      daysLeft: PeriodCalculator.daysLeft(today, w.budget),
      spentMinor,
      limitMinor,
      remainingMinor: limitMinor - spentMinor,
      overByMinor: Math.max(0, spentMinor - limitMinor),
      percent: roundDiv(spentMinor * 100, limitMinor),
      expectedMinor,
      pace,
      paceByMinor: Math.abs(gap),
    };
  }

  /** The details chart (research R7): the period's matching slices summed per day. */
  async burndown(userId: string, budgetId: string, today: string): Promise<BurndownSeries> {
    const budget = (await this.deps.budgets.listBudgets(userId)).find((b) => b.id === budgetId);
    if (!budget) throw new NotFoundError("This budget no longer exists. Reload the page.");
    const start = PeriodCalculator.periodStart(today, budget);
    const end = PeriodCalculator.periodEnd(today, budget);
    const perDay = new Map<string, number>();
    for (const s of await this.deps.slices.querySlices(userId, start, end)) {
      if (BudgetMatcher.matches(s, budget)) perDay.set(s.localDate, (perDay.get(s.localDate) ?? 0) + s.spentMinor);
    }
    const dates = PeriodCalculator.dates(start, end);
    const days = dates.length;
    const cumulativeSpentMinor: number[] = [];
    let sum = 0;
    for (const d of dates) {
      if (d > today) break;
      sum += perDay.get(d) ?? 0;
      cumulativeSpentMinor.push(sum);
    }
    return { dates, cumulativeSpentMinor, paceMinor: dates.map((_, i) => roundDiv(budget.limitMinor * (i + 1), days)), limitMinor: budget.limitMinor };
  }
}
