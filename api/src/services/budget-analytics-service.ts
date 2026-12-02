import { PeriodCalculator } from "@shared/periods";
import type { Budget, BudgetOverview, BudgetProgress, SpendingSlice } from "@shared/types";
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
    const progress = windows.map((w) => this.figures(w, slices));
    progress.sort((a, b) => Number(b.overByMinor > 0) - Number(a.overByMinor > 0) || a.budget.name.localeCompare(b.budget.name, "es"));
    const over = progress.filter((p) => p.spentMinor > p.limitMinor).length;
    return { budgets: progress, onTrack: progress.length - over, over };
  }

  private async readSlices(userId: string, windows: { start: string; end: string }[]): Promise<SpendingSlice[]> {
    const pages = await Promise.all(mergeRanges(windows).map((r) => this.deps.slices.querySlices(userId, r.start, r.end)));
    return pages.flat();
  }

  private figures(w: Window, slices: SpendingSlice[]): BudgetProgress {
    const spentMinor = slices.filter((s) => s.localDate >= w.start && s.localDate <= w.end && BudgetMatcher.matches(s, w.budget)).reduce((n, s) => n + s.spentMinor, 0);
    const limitMinor = w.budget.limitMinor;
    return { budget: w.budget, spentMinor, limitMinor, remainingMinor: limitMinor - spentMinor, overByMinor: Math.max(0, spentMinor - limitMinor) };
  }
}
