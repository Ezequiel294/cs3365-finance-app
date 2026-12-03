import type { BudgetProgress } from "@shared/types";
import { describe, expect, it } from "vitest";
import { budgetStrip } from "./budget-strip";

// 004 T044: the dashboard's Budgets section (research R7; S3.5–S3.7, FR-016, FR-017).
function p(name: string, percent: number, over: Partial<BudgetProgress> & { currency?: "CRC" | "USD" } = {}): BudgetProgress {
  const { currency = "CRC", ...rest } = over;
  return {
    budget: { id: name.toLowerCase(), name, currency, limitMinor: 100, period: "MONTHLY", categoryIds: [], tagIds: [], createdAt: "2026-12-01T00:00:00Z", version: 1 },
    state: "running", periodStart: "2026-12-01", periodEnd: "2026-12-31", daysLeft: 10,
    spentMinor: percent, limitMinor: 100, remainingMinor: 100 - percent, overByMinor: Math.max(0, percent - 100), percent,
    expectedMinor: 50, pace: "on", paceByMinor: 0, ...rest,
  };
}

describe("budgetStrip (research R7)", () => {
  it("keeps running budgets in the currency shown, highest percent first, ties by name, at most four (S3.5)", () => {
    const s = budgetStrip([p("A", 10), p("Bee", 151), p("Cat", 95), p("Alpha", 95), p("Dog", 40), p("Usd", 300, { currency: "USD" })], "CRC");
    expect(s.budgets.map((b) => b.budget.name)).toEqual(["Bee", "Alpha", "Cat", "Dog"]);
    expect(s.caption).toBe("Each budget shows its current period.");
    expect(s.empty).toBeUndefined();
  });

  it("leaves out ended and upcoming ranges (spec Assumptions)", () => {
    const s = budgetStrip([p("Ended", 140, { state: "ended" }), p("Soon", 0, { state: "upcoming" }), p("Now", 20)], "CRC");
    expect(s.budgets.map((b) => b.budget.name)).toEqual(["Now"]);
  });

  it("says 'No budgets yet' with none, and 'No budgets in dollars' with budgets only in colones (S3.6)", () => {
    expect(budgetStrip([], "CRC").empty).toEqual({ title: "No budgets yet", body: "Set a limit for a category or a tag to see it here." });
    expect(budgetStrip([p("A", 10)], "USD").empty).toEqual({ title: "No budgets in dollars" });
    expect(budgetStrip([p("U", 10, { currency: "USD" })], "CRC").empty).toEqual({ title: "No budgets in colones" });
  });
});
