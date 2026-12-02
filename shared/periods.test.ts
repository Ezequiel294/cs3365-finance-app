import { describe, expect, it } from "vitest";
import { PeriodCalculator } from "./periods";

const monthly = { period: "MONTHLY" as const };

describe("PeriodCalculator MONTHLY (research R5)", () => {
  it.each([
    ["2026-11-01", "2026-11-01", "2026-11-30", 30],
    ["2026-11-15", "2026-11-01", "2026-11-30", 30],
    ["2026-11-30", "2026-11-01", "2026-11-30", 30],
    ["2026-12-31", "2026-12-01", "2026-12-31", 31],
    ["2026-02-01", "2026-02-01", "2026-02-28", 28],
    ["2026-02-28", "2026-02-01", "2026-02-28", 28],
    ["2028-02-29", "2028-02-01", "2028-02-29", 29],
    ["2028-02-10", "2028-02-01", "2028-02-29", 29],
  ])("%s is in %s to %s (%i days)", (date, start, end, days) => {
    expect(PeriodCalculator.periodStart(date, monthly)).toBe(start);
    expect(PeriodCalculator.periodEnd(date, monthly)).toBe(end);
    expect(PeriodCalculator.daysInPeriod(date, monthly)).toBe(days);
  });
});

describe("PeriodCalculator daysLeft and elapsedDays (research R5)", () => {
  it.each([
    ["2026-11-01", 1, 29],
    ["2026-11-15", 15, 15],
    ["2026-11-30", 30, 0],
    ["2026-12-31", 31, 0],
  ])("on %s: elapsed %i, left %i", (today, elapsed, left) => {
    expect(PeriodCalculator.elapsedDays(today, monthly)).toBe(elapsed);
    expect(PeriodCalculator.daysLeft(today, monthly)).toBe(left);
  });
});
