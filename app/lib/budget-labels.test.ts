import { describe, expect, it } from "vitest";
import type { Account, Budget, BudgetProgress } from "@shared/types";
import { budgetFigures, burndownTitle, headerSubtitle, paceSentence, periodLine, preselectedCurrency } from "./budget-labels";

const budget = (over: Partial<Budget> = {}): Budget => ({ id: "b1", name: "University", currency: "USD", limitMinor: 30000, period: "MONTHLY", categoryIds: [], tagIds: ["uni"], createdAt: "2026-12-01T18:00:00.000Z", version: 1, ...over });
const progress = (spentMinor: number, b = budget(), over: Partial<BudgetProgress> = {}): BudgetProgress => ({
  budget: b, spentMinor, limitMinor: b.limitMinor, remainingMinor: b.limitMinor - spentMinor, overByMinor: Math.max(0, spentMinor - b.limitMinor),
  state: "running", percent: Math.round((spentMinor * 100) / b.limitMinor), expectedMinor: 0, pace: "on", paceByMinor: 0, daysLeft: 10, periodStart: "2026-12-01", periodEnd: "2026-12-31", ...over,
});

describe("budget figures (S1.3, S1.11)", () => {
  it("reads spent of limit and what is left, in the budget's currency", () => {
    expect(budgetFigures(progress(28600))).toBe("$286 of $300 · 95% · $14 left");
  });

  it("reads the amount over when spending passed the limit", () => {
    const b = budget({ currency: "CRC", limitMinor: 4500000 });
    expect(budgetFigures(progress(6800000, b))).toBe("₡68,000 of ₡45,000 · 151% · ₡23,000 over");
  });

  it("keeps cents when an amount is not a whole number of dollars", () => {
    expect(budgetFigures(progress(28650))).toBe("$286.50 of $300 · 96% · $13.50 left");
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

describe("pace, period, and burn-down wording (S2.1–S2.4)", () => {
  it("says on pace, or the amount ahead or under an even pace", () => {
    expect(paceSentence(progress(16000, budget(), { pace: "on", paceByMinor: 1000 }))).toBe("On pace");
    expect(paceSentence(progress(17000, budget(), { pace: "ahead", paceByMinor: 2000 }))).toBe("$20 ahead of an even pace");
    expect(paceSentence(progress(5000, budget({ currency: "CRC", limitMinor: 4500000 }), { pace: "under", paceByMinor: 1250000 }))).toBe("₡12,500 under an even pace");
  });

  it("gives the period line with the days left", () => {
    expect(periodLine(progress(0, budget(), { daysLeft: 16 }))).toBe("Monthly · 16 days left");
    expect(periodLine(progress(0, budget(), { daysLeft: 1 }))).toBe("Monthly · 1 day left");
    expect(periodLine(progress(0, budget(), { daysLeft: 0 }))).toBe("Monthly · last day");
  });

  it("titles the burn-down chart", () => {
    expect(burndownTitle("Eating out")).toBe("Eating out: spending against an even pace");
  });
});

describe("period lines of every period (S3.7, S3.8)", () => {
  const at = (b: Partial<Budget>, over: Partial<BudgetProgress>) => periodLine(progress(0, budget(b), over));
  it("weekly, quarterly, and yearly", () => {
    expect(at({ period: "WEEKLY" }, { periodEnd: "2026-12-06", daysLeft: 4 })).toBe("Weekly · ends Sunday · 4 days left");
    expect(at({ period: "WEEKLY" }, { periodEnd: "2026-12-06", daysLeft: 0 })).toBe("Weekly · ends Sunday · last day");
    expect(at({ period: "QUARTERLY" }, { daysLeft: 29 })).toBe("Quarterly · 29 days left");
    expect(at({ period: "YEARLY" }, { daysLeft: 29 })).toBe("Yearly · 29 days left");
  });
  it("custom ranges: running, upcoming, and ended", () => {
    const c = { period: "CUSTOM" as const, startDate: "2026-08-01", endDate: "2026-12-15" };
    expect(at(c, { state: "running", daysLeft: 13 })).toBe("Aug 1 – Dec 15 · 13 days left");
    expect(at(c, { state: "upcoming", daysLeft: 137 })).toBe("Starts Aug 1");
    expect(at(c, { state: "ended", daysLeft: 0 })).toBe("Ended Dec 15 · final figures");
  });
});
