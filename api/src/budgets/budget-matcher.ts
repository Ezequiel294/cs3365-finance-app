import type { Budget, SpendingSlice } from "@shared/types";

/**
 * Whether a spending slice counts toward a budget (003 research R2): same currency, its
 * category in the budget's list (or the list empty), and at least one shared tag (or no tag
 * condition). A slice holds one day of one category and tag set, so a transaction counts at
 * most once per budget. The period is a date range applied to the slices read.
 */
export const BudgetMatcher = {
  matches(slice: SpendingSlice, budget: Pick<Budget, "currency" | "categoryIds" | "tagIds">): boolean {
    if (slice.currency !== budget.currency) return false;
    if (budget.categoryIds.length > 0 && (slice.categoryId === undefined || !budget.categoryIds.includes(slice.categoryId))) return false;
    if (budget.tagIds.length > 0 && !slice.tagIds.some((t) => budget.tagIds.includes(t))) return false;
    return true;
  },
};
