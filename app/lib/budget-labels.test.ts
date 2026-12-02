import { describe, expect, it } from "vitest";
import type { Account, Budget, BudgetProgress } from "@shared/types";
import { budgetFigures, headerSubtitle, preselectedCurrency } from "./budget-labels";

const budget = (over: Partial<Budget> = {}): Budget => ({ id: "b1", name: "University", currency: "USD", limitMinor: 30000, period: "MONTHLY", categoryIds: [], tagIds: ["uni"], createdAt: "2026-12-01T18:00:00.000Z", version: 1, ...over });
const progress = (spentMinor: number, b = budget()): BudgetProgress => ({ budget: b, spentMinor, limitMinor: b.limitMinor, remainingMinor: b.limitMinor - spentMinor, overByMinor: Math.max(0, spentMinor - b.limitMinor) });

describe("budget figures (S1.3, S1.11)", () => {
  it("reads spent of limit and what is left, in the budget's currency", () => {
    expect(budgetFigures(progress(28600))).toBe("$286 of $300 · $14 left");
  });

  it("reads the amount over when spending passed the limit", () => {
    const b = budget({ currency: "CRC", limitMinor: 4500000 });
    expect(budgetFigures(progress(6800000, b))).toBe("₡68,000 of ₡45,000 · ₡23,000 over");
  });

  it("keeps cents when an amount is not a whole number of dollars", () => {
    expect(budgetFigures(progress(28650))).toBe("$286.50 of $300 · $13.50 left");
  });
});

describe("header subtitle", () => {
  it("counts budgets on track and over", () => {
    expect(headerSubtitle(3, 1)).toBe("3 on track, 1 over");
    expect(headerSubtitle(0, 0)).toBe("0 on track, 0 over");
  });
});

describe("preselectedCurrency (S1.14, FR-010)", () => {
  const acc = (currency: "CRC" | "USD") => ({ currency }) as Account;
  it("returns the one currency every account shares", () => {
    expect(preselectedCurrency([acc("CRC"), acc("CRC")])).toBe("CRC");
    expect(preselectedCurrency([acc("USD")])).toBe("USD");
  });
  it("returns nothing for mixed currencies or no accounts", () => {
    expect(preselectedCurrency([acc("CRC"), acc("USD")])).toBeUndefined();
    expect(preselectedCurrency([])).toBeUndefined();
  });
});
