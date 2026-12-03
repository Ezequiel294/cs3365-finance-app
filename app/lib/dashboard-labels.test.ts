import type { MonthTotal } from "@shared/types";
import { describe, expect, it } from "vitest";
import { footnote, monthLabel, otherCurrencyNotice, tiles } from "./dashboard-labels";
import { monthRow } from "./dashboard-view";

// 004 T015: the dashboard's tiles, footnote, and notice (research R9; class diagram 2d).
const row = (incomeMinor: number, expenseMinor: number, currency: "CRC" | "USD" = "CRC"): MonthTotal => ({ month: "2026-10", currency, incomeMinor, expenseMinor, count: 1 });

describe("tiles (S1.5, S1.6)", () => {
  it("₡250,000 in and ₡180,000 spent", () => {
    expect(tiles(row(25000000, 18000000), 3)).toEqual({ spent: "₡180,000", moneyIn: "₡250,000", leftOver: "+₡70,000", leftOverMinor: 7000000, toReview: "3" });
  });

  it("shows a negative Left over with a minus sign", () => {
    expect(tiles(row(10000000, 18000000), 1).leftOver).toBe("−₡80,000");
  });

  it("reads 0 and 'All caught up' with nothing to review", () => {
    expect(tiles(row(0, 0), 0)).toMatchObject({ toReview: "0", toReviewCaption: "All caught up" });
    expect(tiles(row(0, 0), 2).toReviewCaption).toBeUndefined();
  });

  it("keeps a $40 purchase out of every colones figure (S1.15, SC-007)", () => {
    const months: MonthTotal[] = [row(0, 18000000, "CRC"), row(0, 4000, "USD")];
    expect(tiles(monthRow(months, "2026-10", "CRC"), 0).spent).toBe("₡180,000");
    expect(tiles(monthRow(months, "2026-10", "USD"), 0).spent).toBe("$40.00");
  });

  it("keeps a colones purchase out of every dollar figure (005 S1.5)", () => {
    const months: MonthTotal[] = [row(25000000, 1400000, "CRC"), row(0, 0, "USD")];
    expect(tiles(monthRow(months, "2026-10", "USD"), 0)).toMatchObject({ spent: "$0.00", moneyIn: "$0.00" });
    expect(tiles(monthRow(months, "2026-10", "CRC"), 0)).toMatchObject({ spent: "₡14,000", moneyIn: "₡250,000" });
  });
});

describe("footnote, notice, and months (S1.11, S1.14, FR-027a)", () => {
  it("names the currency shown", () => {
    expect(footnote("CRC")).toBe("All amounts in colones. Transfers between your own accounts and card payments are not counted.");
    expect(footnote("USD")).toBe("All amounts in dollars. Transfers between your own accounts and card payments are not counted.");
  });

  it("names the other currency and the month", () => {
    expect(otherCurrencyNotice("CRC", "2026-10")).toBe("You also have dollar transactions in Oct 2026.");
    expect(otherCurrencyNotice("USD", "2026-10")).toBe("You also have colones transactions in Oct 2026.");
  });

  it("writes months as 'Oct 2026'", () => {
    expect(monthLabel("2026-10")).toBe("Oct 2026");
    expect(monthLabel("2027-01")).toBe("Jan 2027");
  });
});
