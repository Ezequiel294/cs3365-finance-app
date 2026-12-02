import { describe, expect, it } from "vitest";
import { NewBudget } from "@shared/schemas/budget";
import { loadBudgets, loadPurchase } from "../../scripts/generate-budget-load";

describe("generate-budget-load (research R12)", () => {
  it("makes 20 valid budgets across every period", () => {
    const budgets = loadBudgets(20, "2026-12-02");
    expect(budgets).toHaveLength(20);
    for (const b of budgets) expect(NewBudget.safeParse(b).success).toBe(true);
    expect(new Set(budgets.map((b) => b.period))).toEqual(new Set(["WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY", "CUSTOM"]));
  });

  it("dates every purchase in the current month and never gives two workers the same category", () => {
    const seen = new Map<string, number>();
    for (let n = 0; n < 5000; n++) {
      const w = n % 8;
      const p = loadPurchase(n, w, "2026-12", 31);
      expect(p.localDate >= "2026-12-01" && p.localDate <= "2026-12-31").toBe(true);
      expect(seen.get(p.categoryId) ?? w).toBe(w);
      seen.set(p.categoryId, w);
    }
  });
});
