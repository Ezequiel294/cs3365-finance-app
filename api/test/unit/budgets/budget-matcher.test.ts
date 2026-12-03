import { describe, expect, it } from "vitest";
import type { SpendingSlice } from "@shared/types";
import { BudgetMatcher } from "../../../src/budgets/budget-matcher";
import { budget } from "../../helpers/fake-reference";

const slice = (over: Partial<SpendingSlice> = {}): SpendingSlice => ({ localDate: "2026-12-01", currency: "CRC", tagIds: [], spentMinor: 100, count: 1, ...over });

describe("BudgetMatcher.matches (003 research R2; FR-002, FR-010)", () => {
  it("matches any category when the budget names none, including uncategorized spending (S1.6)", () => {
    expect(BudgetMatcher.matches(slice(), budget())).toBe(true);
    expect(BudgetMatcher.matches(slice({ categoryId: "groceries" }), budget())).toBe(true);
  });

  it("needs the category in the list and at least one shared tag (S1.5)", () => {
    const b = budget({ categoryIds: ["groceries"], tagIds: ["uni"] });
    expect(BudgetMatcher.matches(slice({ categoryId: "groceries", tagIds: ["hobby", "uni"] }), b)).toBe(true);
    expect(BudgetMatcher.matches(slice({ categoryId: "groceries", tagIds: ["hobby"] }), b)).toBe(false);
    expect(BudgetMatcher.matches(slice({ categoryId: "eating-out", tagIds: ["uni"] }), b)).toBe(false);
    expect(BudgetMatcher.matches(slice({ tagIds: ["uni"] }), b)).toBe(false);
  });

  it("a slice with two of the budget's tags is one match, counted once", () => {
    const b = budget({ tagIds: ["uni", "hobby"] });
    const s = slice({ tagIds: ["hobby", "uni"], spentMinor: 800 });
    expect(BudgetMatcher.matches(s, b)).toBe(true);
    expect([s].filter((x) => BudgetMatcher.matches(x, b)).reduce((n, x) => n + x.spentMinor, 0)).toBe(800);
  });

  it("matches only the budget's currency, never converting (S1.13)", () => {
    const b = budget({ currency: "CRC", tagIds: ["uni"] });
    expect(BudgetMatcher.matches(slice({ currency: "USD", tagIds: ["uni"] }), b)).toBe(false);
    expect(BudgetMatcher.matches(slice({ currency: "USD", tagIds: ["uni"] }), budget({ currency: "USD", tagIds: ["uni"] }))).toBe(true);
  });

  it("counts a colones purchase in no dollar budget, even one with no category or tag condition (005 S1.5)", () => {
    expect(BudgetMatcher.matches(slice({ currency: "CRC" }), budget({ currency: "USD", categoryIds: [], tagIds: [] }))).toBe(false);
    expect(BudgetMatcher.matches(slice({ currency: "USD" }), budget({ currency: "CRC", categoryIds: [], tagIds: [] }))).toBe(false);
  });
});
