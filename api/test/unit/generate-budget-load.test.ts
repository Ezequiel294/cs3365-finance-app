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

// 004 T061: --month dates every purchase across one month, in both currencies, across
// categories and tags, one worker per currency (research R10).
import { loadMonthPurchase, MONTH_WORKERS } from "../../scripts/generate-budget-load";

describe("generate-budget-load --month (004 research R10)", () => {
  it("dates every purchase in the month, one currency per worker, with the worker's own categories and tags", () => {
    expect(MONTH_WORKERS).toEqual(["CRC", "USD"]);
    const categories = new Map<string, string>();
    const tags = new Map<string, string>();
    const dates = new Set<string>();
    for (let n = 0; n < 5000; n++) {
      const w = n % 2;
      const p = loadMonthPurchase(n, w, "2026-12", 31);
      expect(p.localDate >= "2026-12-01" && p.localDate <= "2026-12-31").toBe(true);
      expect(p.currency).toBe(MONTH_WORKERS[w]);
      expect(Number.isInteger(p.amountMinor) && p.amountMinor > 0).toBe(true);
      expect(categories.get(p.categoryId) ?? p.currency).toBe(p.currency);
      categories.set(p.categoryId, p.currency);
      for (const t of p.tagIndexes) {
        expect(tags.get(`${w}:${t}`) ?? p.currency).toBe(p.currency);
        tags.set(`${w}:${t}`, p.currency);
      }
      dates.add(p.localDate);
    }
    expect(dates.size).toBe(31);
    // Each worker spreads its own purchases over all its categories and tags.
    for (const currency of MONTH_WORKERS) {
      expect([...categories.values()].filter((c) => c === currency).length).toBeGreaterThanOrEqual(7);
      expect([...tags.values()].filter((c) => c === currency).length).toBe(3);
    }
  });
});
