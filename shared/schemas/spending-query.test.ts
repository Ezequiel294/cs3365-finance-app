import { describe, expect, it } from "vitest";
import { fieldErrors } from "./errors";
import { SpendingQuery } from "./spending-query";

// 004 T013: the query of GET /api/analytics/spending (contracts/api.md "Spending").
const errorsOf = (input: unknown) => {
  const r = SpendingQuery.safeParse(input);
  return r.success ? {} : fieldErrors(r.error);
};

describe("SpendingQuery, range shape (contracts/api.md 'Spending')", () => {
  it("accepts from and to as yyyy-mm, from ≤ to, at most 12 months", () => {
    expect(SpendingQuery.parse({ from: "2026-01", to: "2026-12" })).toEqual({ from: "2026-01", to: "2026-12" });
    expect(SpendingQuery.parse({ from: "2026-12", to: "2026-12" })).toEqual({ from: "2026-12", to: "2026-12" });
    expect(SpendingQuery.parse({ from: "2025-11", to: "2026-10" })).toEqual({ from: "2025-11", to: "2026-10" });
  });

  it("refuses a bad format with fields.from and fields.to", () => {
    expect(errorsOf({ from: "2026-1", to: "2026-12" }).from).toBe("Enter the first month as yyyy-mm.");
    expect(errorsOf({ from: "2026-01", to: "2026-13" }).to).toBe("Enter the last month as yyyy-mm.");
    expect(errorsOf({ from: "2026-00", to: "x" })).toMatchObject({ from: expect.any(String), to: expect.any(String) });
  });

  it("refuses from after to, and more than 12 months", () => {
    expect(errorsOf({ from: "2026-12", to: "2026-01" }).to).toBe("The last month must be on or after the first.");
    expect(errorsOf({ from: "2025-12", to: "2026-12" }).from).toBe("Choose at most 12 months.");
  });

  it("refuses a query with neither shape, or with extra parameters", () => {
    expect(SpendingQuery.safeParse({}).success).toBe(false);
    expect(SpendingQuery.safeParse({ from: "2026-01" }).success).toBe(false);
    expect(SpendingQuery.safeParse({ from: "2026-01", to: "2026-12", month: "2026-12" }).success).toBe(false);
  });
});

// 004 T029: the month shape (contracts/api.md "Spending").
describe("SpendingQuery, month shape", () => {
  it("accepts month, currency, and groupBy=category", () => {
    expect(SpendingQuery.parse({ month: "2026-10", currency: "CRC", groupBy: "category" })).toEqual({ month: "2026-10", currency: "CRC", groupBy: "category" });
  });

  it("refuses a missing or bad month, currency, or groupBy with its field", () => {
    expect(errorsOf({ currency: "CRC", groupBy: "category" }).month).toBe("Choose a month as yyyy-mm.");
    expect(errorsOf({ month: "2026-10", currency: "EUR", groupBy: "category" }).currency).toBe("Choose colones or dollars.");
    expect(errorsOf({ month: "2026-10", currency: "CRC" }).groupBy).toBe("Group by category or tag.");
    expect(errorsOf({ month: "2026-10", currency: "CRC", groupBy: "merchant" }).groupBy).toBe("Group by category or tag.");
  });

  it("refuses a month shape with range parameters", () => {
    expect(SpendingQuery.safeParse({ month: "2026-10", currency: "CRC", groupBy: "category", to: "2026-12" }).success).toBe(false);
  });
});

// 004 T042: groupBy=tag.
describe("SpendingQuery, groupBy=tag", () => {
  it("accepts groupBy=tag", () => {
    expect(SpendingQuery.parse({ month: "2026-10", currency: "USD", groupBy: "tag" })).toEqual({ month: "2026-10", currency: "USD", groupBy: "tag" });
  });
});
