import type { FxRate } from "@shared/types";
import { describe, expect, it } from "vitest";
import { combinedEstimate, costaRicaToday, estimateLine, needsRate, rateLine, showsCombinedSetting } from "./combined-estimate";
import type { CurrencySummary } from "./transaction-summary";

// 005 T022: the combined estimate's variants and wording (research R5, R9; data-model.md
// "Derived records" CombinedEstimate).
const TODAY = "2026-12-02";
const rate = (rateText = "510.95", rateDate = TODAY): FxRate => ({ rateText, rateDate, source: "BCCR buy rate", obtainedAt: "2026-12-02T14:00:00.000Z" });
const october: CurrencySummary[] = [
  { currency: "CRC", count: 30, spentMinor: 5230000, inMinor: 0 },
  { currency: "USD", count: 12, spentMinor: 331491, inMinor: 201867 },
];
const line = (summary: CurrencySummary[], r: FxRate | null, cur: "CRC" | "USD" = "CRC", today = TODAY) => {
  const e = combinedEstimate(summary, r, cur, today);
  return e ? estimateLine(e) : null;
};

describe("combinedEstimate: when there is one (S2.8, FR-005 as clarified)", () => {
  it("gives none for one currency", () => {
    expect(combinedEstimate([october[0]], rate(), "CRC", TODAY)).toBeNull();
    expect(needsRate([october[1]])).toBe(false);
  });

  it("gives none when the second currency's spent and money in are both zero (transfers or card payments only)", () => {
    const summary: CurrencySummary[] = [october[0], { currency: "USD", count: 2, spentMinor: 0, inMinor: 0 }];
    expect(needsRate(summary)).toBe(false);
    expect(combinedEstimate(summary, rate(), "CRC", TODAY)).toBeNull();
  });

  it("needs the rate when each currency has a figure other than zero, even only spending in one and money in in the other", () => {
    expect(needsRate(october)).toBe(true);
    expect(needsRate([{ currency: "CRC", count: 1, spentMinor: 100, inMinor: 0 }, { currency: "USD", count: 1, spentMinor: 0, inMinor: 500 }])).toBe(true);
    expect(needsRate([{ currency: "CRC", count: 1, spentMinor: -500, inMinor: 0 }, { currency: "USD", count: 1, spentMinor: 100, inMinor: 0 }])).toBe(true);
  });
});

describe("estimateLine (S1.6, S2.1, S2.3, S2.4, FR-004, FR-007, FR-009)", () => {
  it("the October example in colones", () => {
    expect(line(october, rate())).toBe("In colones, both currencies together: Spent ≈ ₡1,746,053 · In ≈ ₡1,031,439. Estimate at ₡510.95 per dollar, BCCR buy rate of Dec 2, 2026.");
    expect(combinedEstimate(october, rate(), "CRC", TODAY)).toEqual({ kind: "estimate", currency: "CRC", spentMinor: 174605300, inMinor: 103143900, rateText: "510.95", rateDate: TODAY, ageDays: 0 });
  });

  it("the October example in dollars", () => {
    expect(line(october, rate(), "USD")).toBe("In dollars, both currencies together: Spent ≈ $3,417.27 · In ≈ $2,018.67. Estimate at ₡510.95 per dollar, BCCR buy rate of Dec 2, 2026.");
  });

  it("adds a figure below zero as it is", () => {
    const summary: CurrencySummary[] = [{ currency: "CRC", count: 2, spentMinor: -1000000, inMinor: 0 }, { currency: "USD", count: 1, spentMinor: 4000, inMinor: 0 }];
    expect(combinedEstimate(summary, rate("500"), "CRC", TODAY)).toMatchObject({ spentMinor: 1000000, inMinor: 0 });
  });

  it("writes the rate with two decimals", () => {
    expect(line(october, rate("503.1"))).toContain("Estimate at ₡503.10 per dollar");
    expect(line(october, rate("440.51"))).toContain("Estimate at ₡440.51 per dollar");
  });
});

describe("the rate's age (S2.5, S2.6, S2.7, FR-011, FR-012)", () => {
  it("ends '(4 days old)' for a rate four days before today and '(1 day old)' for one day", () => {
    expect(line(october, rate("508.20", "2026-11-28"))).toMatch(/Estimate at ₡508\.20 per dollar, BCCR buy rate of Nov 28, 2026 \(4 days old\)\.$/);
    expect(line(october, rate("510.95", "2026-12-01"))).toMatch(/BCCR buy rate of Dec 1, 2026 \(1 day old\)\.$/);
  });

  it("still estimates at 7 days old, and says why not after that", () => {
    expect(combinedEstimate(october, rate("508.00", "2026-11-25"), "CRC", TODAY)).toMatchObject({ kind: "estimate", ageDays: 7 });
    expect(combinedEstimate(october, rate("508.00", "2026-11-24"), "CRC", TODAY)).toEqual({ kind: "stale", rateDate: "2026-11-24" });
    expect(line(october, rate("508.00", "2026-11-24"))).toBe("No combined estimate: the latest BCCR rate is from Nov 24, 2026, more than 7 days old.");
  });

  it("says the rate couldn't be loaded with none", () => {
    expect(combinedEstimate(october, null, "CRC", TODAY)).toEqual({ kind: "unavailable" });
    expect(line(october, null)).toBe("No combined estimate: the BCCR rate couldn't be loaded.");
  });

  it("recomputes at a newer rate without changing the summary (S2.9)", () => {
    const summary = structuredClone(october);
    const before = line(summary, rate("508.20", "2026-11-28"));
    const after = line(summary, rate("510.95", TODAY));
    expect(before).not.toBe(after);
    expect(after).toContain("₡1,746,053");
    expect(summary).toEqual(october);
  });
});

describe("Costa Rica's date decides today (research R5)", () => {
  it("is still Dec 2 at 00:30 UTC on Dec 3", () => {
    expect(costaRicaToday(new Date("2026-12-03T00:30:00Z"))).toBe("2026-12-02");
    expect(costaRicaToday(new Date("2026-12-03T06:00:00Z"))).toBe("2026-12-03");
  });
});

describe("Settings (S2.2, S2.10, FR-006, FR-013)", () => {
  it("shows 'Combined figures in' only when the user has both currencies", () => {
    expect(showsCombinedSetting({ currencies: ["CRC", "USD"] })).toBe(true);
    expect(showsCombinedSetting({ currencies: ["CRC"] })).toBe(false);
    expect(showsCombinedSetting({ currencies: ["USD"] })).toBe(false);
    expect(showsCombinedSetting({ currencies: [] })).toBe(false);
  });

  it("gives the rate line, with its age when older than today, or why there is none", () => {
    expect(rateLine(rate(), TODAY)).toBe("Latest rate: ₡510.95 per dollar, BCCR buy rate of Dec 2, 2026.");
    expect(rateLine(rate("508.20", "2026-11-28"), TODAY)).toBe("Latest rate: ₡508.20 per dollar, BCCR buy rate of Nov 28, 2026 (4 days old).");
    expect(rateLine(null, TODAY)).toBe("The BCCR rate couldn't be loaded.");
  });
});

// 005 T048: SC-006 as amended, the 1-pager's "Conversion performance".
describe("SC-006: converting and totalling 5,000 transactions in both currencies", () => {
  it("completes within 1 second, with the estimate of the per-currency sums", async () => {
    const { summarize } = await import("./transaction-summary");
    const rows = Array.from({ length: 5000 }, (_, i) => ({
      id: `t${i}`, accountId: "a", localDate: "2026-10-15", direction: i % 5 === 0 ? "in" : "out", kind: i % 5 === 0 ? "income" : i % 7 === 0 ? "transfer" : "purchase",
      currency: i % 2 ? "USD" : "CRC", amountMinor: 100 + (i % 997) * 37, sources: ["csv"], sourceRefs: {}, declinedDuplicateIds: [], userSetFields: [], createdAt: "x", version: 1,
    })) as never[];
    const t0 = performance.now();
    const summary = summarize(rows);
    const e = combinedEstimate(summary, rate("440.51000000"), "CRC", TODAY);
    const text = e ? estimateLine(e) : "";
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(1000);
    const crc = summary.find((s) => s.currency === "CRC")!;
    const usd = summary.find((s) => s.currency === "USD")!;
    expect(e).toMatchObject({ kind: "estimate", spentMinor: Math.round((crc.spentMinor + usd.spentMinor * 440.51) / 100) * 100 });
    expect(text.startsWith("In colones, both currencies together: Spent ≈ ₡")).toBe(true);
  });
});
