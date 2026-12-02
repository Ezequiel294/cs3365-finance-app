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

describe("PeriodCalculator WEEKLY, QUARTERLY, YEARLY, CUSTOM (research R5; S3.4, S3.6–S3.8)", () => {
  const weekly = { period: "WEEKLY" as const };
  it("a Monday start puts Monday 30 November and Wednesday 2 December 2026 in one week (S3.4)", () => {
    for (const d of ["2026-11-30", "2026-12-02", "2026-12-06"]) {
      expect(PeriodCalculator.periodStart(d, weekly, "MONDAY")).toBe("2026-11-30");
      expect(PeriodCalculator.periodEnd(d, weekly, "MONDAY")).toBe("2026-12-06");
    }
    expect(PeriodCalculator.daysInPeriod("2026-12-02", weekly, "MONDAY")).toBe(7);
  });

  it("a Sunday start gives 29 November to 5 December", () => {
    expect(PeriodCalculator.periodStart("2026-12-02", weekly, "SUNDAY")).toBe("2026-11-29");
    expect(PeriodCalculator.periodEnd("2026-12-02", weekly, "SUNDAY")).toBe("2026-12-05");
  });

  it("a week across a year end is one week, and Monday is the default", () => {
    expect(PeriodCalculator.periodStart("2027-01-01", weekly)).toBe("2026-12-28");
    expect(PeriodCalculator.periodEnd("2026-12-30", weekly)).toBe("2027-01-03");
  });

  it("uses calendar quarters and years (S3.6)", () => {
    const q = { period: "QUARTERLY" as const };
    expect([PeriodCalculator.periodStart("2026-11-15", q), PeriodCalculator.periodEnd("2026-11-15", q)]).toEqual(["2026-10-01", "2026-12-31"]);
    expect([PeriodCalculator.periodStart("2026-02-01", q), PeriodCalculator.periodEnd("2026-02-01", q)]).toEqual(["2026-01-01", "2026-03-31"]);
    expect(PeriodCalculator.daysInPeriod("2026-05-05", q)).toBe(91);
    const y = { period: "YEARLY" as const };
    expect([PeriodCalculator.periodStart("2026-11-15", y), PeriodCalculator.periodEnd("2026-11-15", y)]).toEqual(["2026-01-01", "2026-12-31"]);
    expect(PeriodCalculator.daysInPeriod("2028-06-01", y)).toBe(366);
  });

  it("a custom range is upcoming, running, or ended, with its elapsed days (S3.7, S3.8)", () => {
    const c = { period: "CUSTOM" as const, startDate: "2026-08-01", endDate: "2026-12-15" };
    expect(PeriodCalculator.periodStart("2026-11-15", c)).toBe("2026-08-01");
    expect(PeriodCalculator.periodEnd("2026-01-01", c)).toBe("2026-12-15");
    expect(PeriodCalculator.daysInPeriod("2026-11-15", c)).toBe(137);
    expect(PeriodCalculator.state("2026-07-31", c)).toBe("upcoming");
    expect(PeriodCalculator.elapsedDays("2026-07-31", c)).toBe(0);
    expect(PeriodCalculator.state("2026-08-01", c)).toBe("running");
    expect(PeriodCalculator.state("2026-12-15", c)).toBe("running");
    expect(PeriodCalculator.elapsedDays("2026-08-10", c)).toBe(10);
    expect(PeriodCalculator.daysLeft("2026-12-10", c)).toBe(5);
    expect(PeriodCalculator.state("2026-12-16", c)).toBe("ended");
    expect(PeriodCalculator.elapsedDays("2026-12-16", c)).toBe(137);
    expect(PeriodCalculator.daysLeft("2026-12-16", c)).toBe(0);
    expect(PeriodCalculator.state("2026-12-16", { period: "MONTHLY" })).toBe("running");
  });
});
