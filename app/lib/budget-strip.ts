import type { BudgetProgress, Currency } from "@shared/types";

// 004 research R7: the dashboard's Budgets section reads 003's progress and changes nothing.
export const MAX_BUDGETS = 4;
export const BUDGETS_CAPTION = "Each budget shows its current period.";
const NAMES: Record<Currency, string> = { CRC: "colones", USD: "dollars" };
const collator = new Intl.Collator("es");

export interface BudgetStripView {
  /** At most four running budgets in the currency shown, highest percent first. */
  budgets: BudgetProgress[];
  caption: string;
  /** No budgets at all, or none in the currency shown (S3.6). */
  empty?: { title: string; body?: string };
}

export function budgetStrip(progress: BudgetProgress[], currency: Currency): BudgetStripView {
  const budgets = progress
    .filter((p) => p.state === "running" && p.budget.currency === currency)
    .sort((a, b) => b.percent - a.percent || collator.compare(a.budget.name, b.budget.name))
    .slice(0, MAX_BUDGETS);
  if (progress.length === 0) return { budgets, caption: BUDGETS_CAPTION, empty: { title: "No budgets yet", body: "Set a limit for a category or a tag to see it here." } };
  if (budgets.length === 0) return { budgets, caption: BUDGETS_CAPTION, empty: { title: `No budgets in ${NAMES[currency]}` } };
  return { budgets, caption: BUDGETS_CAPTION };
}
