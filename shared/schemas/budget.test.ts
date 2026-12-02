import { describe, expect, it } from "vitest";
import { BudgetChanges, NewBudget } from "./budget";
import { fieldErrors } from "./errors";

const valid = { name: "University", currency: "USD", limitMinor: 30000, period: "MONTHLY", categoryIds: [], tagIds: ["uni"] };
const errorsOf = (schema: typeof NewBudget | typeof BudgetChanges, input: unknown) => {
  const r = schema.safeParse(input);
  return r.success ? {} : fieldErrors(r.error);
};

describe("NewBudget (data-model.md Budget; S1.9, FR-028)", () => {
  it("accepts a monthly budget and trims the name", () => {
    const r = NewBudget.parse({ ...valid, name: "  University  " });
    expect(r).toEqual({ ...valid, name: "University" });
  });

  it("refuses a name empty after trimming or longer than 40 characters", () => {
    expect(errorsOf(NewBudget, { ...valid, name: "   " }).name).toBe("Enter a name of 1 to 40 characters.");
    expect(errorsOf(NewBudget, { ...valid, name: "x".repeat(41) }).name).toBe("Enter a name of 1 to 40 characters.");
    expect(errorsOf(NewBudget, { ...valid, name: "x".repeat(40) }).name).toBeUndefined();
  });

  it("refuses a limit that is missing, zero, negative, or not a whole number of minor units", () => {
    for (const limitMinor of [undefined, 0, -100, 10.5, "300"]) {
      expect(errorsOf(NewBudget, { ...valid, limitMinor }).limitMinor).toBe("Enter a limit greater than zero.");
    }
    expect(errorsOf(NewBudget, { ...valid, limitMinor: 1 }).limitMinor).toBeUndefined();
  });

  it("needs CRC or USD as the currency", () => {
    expect(errorsOf(NewBudget, { ...valid, currency: "EUR" }).currency).toBe("Choose colones or dollars.");
    expect(errorsOf(NewBudget, { ...valid, currency: undefined }).currency).toBe("Choose colones or dollars.");
  });

  it("accepts MONTHLY as the period", () => {
    expect(errorsOf(NewBudget, { ...valid, period: "MONTHLY" }).period).toBeUndefined();
    expect(errorsOf(NewBudget, { ...valid, period: "FORTNIGHTLY" }).period).toBe("Choose a period.");
  });

  it("refuses a repeated category or tag id", () => {
    expect(errorsOf(NewBudget, { ...valid, categoryIds: ["groceries", "groceries"] }).categoryIds).toBe("Choose each category once.");
    expect(errorsOf(NewBudget, { ...valid, tagIds: ["uni", "uni"] }).tagIds).toBe("Choose each tag once.");
  });

  it("allows no category and no tag (all spending in the currency)", () => {
    expect(NewBudget.safeParse({ ...valid, tagIds: [] }).success).toBe(true);
  });
});

describe("BudgetChanges (S1.10, FR-006; contracts/api.md 'Budgets')", () => {
  it("accepts a change of name, limit, categories, or tags with a version", () => {
    expect(BudgetChanges.parse({ name: " Uni ", version: 2 })).toEqual({ name: "Uni", version: 2 });
    expect(BudgetChanges.safeParse({ limitMinor: 25000, version: 1 }).success).toBe(true);
    expect(BudgetChanges.safeParse({ categoryIds: ["education"], tagIds: [], version: 1 }).success).toBe(true);
  });

  it("needs a version", () => {
    expect(errorsOf(BudgetChanges, { name: "Uni" }).version).toBeDefined();
  });

  it("needs at least one change", () => {
    expect(BudgetChanges.safeParse({ version: 1 }).success).toBe(false);
  });

  it("refuses a currency key with its own message", () => {
    expect(errorsOf(BudgetChanges, { currency: "CRC", version: 1 }).currency).toBe("A budget's currency can't be changed.");
    expect(errorsOf(BudgetChanges, { name: "Uni", currency: "USD", version: 1 }).currency).toBe("A budget's currency can't be changed.");
  });

  it("refuses the same field rules as NewBudget", () => {
    expect(errorsOf(BudgetChanges, { limitMinor: 0, version: 1 }).limitMinor).toBe("Enter a limit greater than zero.");
    expect(errorsOf(BudgetChanges, { tagIds: ["a", "a"], version: 1 }).tagIds).toBe("Choose each tag once.");
  });
});

describe("NewBudget periods and custom dates (S3.1, S3.7)", () => {
  it("accepts every period", () => {
    for (const period of ["WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY"]) expect(NewBudget.safeParse({ ...valid, period }).success).toBe(true);
    expect(NewBudget.safeParse({ ...valid, period: "CUSTOM", startDate: "2026-08-01", endDate: "2026-12-15" }).success).toBe(true);
  });

  it("needs both dates exactly for CUSTOM", () => {
    expect(errorsOf(NewBudget, { ...valid, period: "CUSTOM" }).startDate).toBe("Enter a start date and an end date.");
    expect(errorsOf(NewBudget, { ...valid, period: "CUSTOM", startDate: "2026-08-01" }).endDate).toBe("Enter a start date and an end date.");
    expect(errorsOf(NewBudget, { ...valid, period: "MONTHLY", startDate: "2026-08-01", endDate: "2026-08-02" }).startDate).toBe("Dates are only for a custom range.");
    expect(errorsOf(NewBudget, { ...valid, period: "CUSTOM", startDate: "2026-02-30", endDate: "2026-03-01" }).startDate).toBe("Enter a start date and an end date.");
  });

  it("refuses an end date before the start date", () => {
    expect(errorsOf(NewBudget, { ...valid, period: "CUSTOM", startDate: "2026-12-15", endDate: "2026-08-01" }).endDate).toBe("The end date must be on or after the start date.");
    expect(NewBudget.safeParse({ ...valid, period: "CUSTOM", startDate: "2026-08-01", endDate: "2026-08-01" }).success).toBe(true);
  });

  it("BudgetChanges accepts a period with its dates, the rules applied in the service on the result", () => {
    expect(BudgetChanges.safeParse({ period: "WEEKLY", version: 1 }).success).toBe(true);
    expect(BudgetChanges.safeParse({ period: "CUSTOM", startDate: "2026-08-01", endDate: "2026-12-15", version: 1 }).success).toBe(true);
    expect(errorsOf(BudgetChanges, { period: "CUSTOM", startDate: "2026-12-15", endDate: "2026-08-01", version: 1 }).endDate).toBe("The end date must be on or after the start date.");
  });
});
