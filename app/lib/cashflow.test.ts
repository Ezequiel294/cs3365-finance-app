import type { Currency, MonthTotal, SpendingSummary } from "@shared/types";
import { describe, expect, it } from "vitest";
import { cashflowView, lastSix } from "./cashflow";

// 004 T053: "Money in and out" and the dashboard's "Last 6 months" (research R8; S4.1–S4.8).
const NOW = new Date("2026-10-20T18:00:00Z"); // 20 Oct 2026 in Costa Rica
const MONTHS = Array.from({ length: 12 }, (_, i) => { const d = new Date(Date.UTC(2025, 10 + i, 1)); return d.toISOString().slice(0, 7); }); // 2025-11 … 2026-10

function summary(data: Record<string, [number, number]>, currency: Currency = "USD"): SpendingSummary {
  const months: MonthTotal[] = MONTHS.flatMap((month) => (["CRC", "USD"] as const).map((c) => {
    const hit = c === currency ? data[month] : undefined;
    return { month, currency: c, incomeMinor: hit?.[0] ?? 0, expenseMinor: hit?.[1] ?? 0, count: hit ? 1 : 0 };
  }));
  return { months, firstMonth: Object.keys(data).sort()[0] ?? null, accountCurrencies: [currency], latestEarlierMonth: null };
}

describe("cashflowView (research R8)", () => {
  // The independent test: $2,400 in August, nothing in September, $1,900 in October, spending each month.
  const s = summary({ "2026-08": [240000, 180000], "2026-09": [0, 150000], "2026-10": [190000, 170000] });

  it("shows the months from the first with data to the current month (S4.1, S4.5)", () => {
    const v = cashflowView(s, "USD", NOW);
    expect(v.months.map((m) => m.month)).toEqual(["2026-08", "2026-09", "2026-10"]);
    expect(v.months[1]).toMatchObject({ incomeMinor: 0, expenseMinor: 150000 });
  });

  it("gives the three totals and the range caption (S4.4)", () => {
    const v = cashflowView(s, "USD", NOW);
    expect(v.totals).toEqual({ moneyIn: "$4,300.00", spent: "$5,000.00", leftOver: "−$700.00", leftOverMinor: -70000 });
    expect(v.range).toBe("Aug 2026 – Oct 2026");
  });

  it("lists the table newest first (S4.4)", () => {
    expect(cashflowView(s, "USD", NOW).table.map((r) => r.month)).toEqual(["2026-10", "2026-09", "2026-08"]);
  });

  it("keeps months after the first one as zeros, up to the current month (S4.3)", () => {
    const v = cashflowView(summary({ "2026-06": [100, 100] }), "USD", NOW);
    expect(v.months.map((m) => [m.month, m.count])).toEqual([["2026-06", 1], ["2026-07", 0], ["2026-08", 0], ["2026-09", 0], ["2026-10", 0]]);
  });

  it("draws no chart under three months and says how many there are (S4.6, FR-023)", () => {
    const v = cashflowView(summary({ "2026-09": [100, 50] }), "USD", NOW);
    expect(v.showChart).toBe(false);
    expect(v.trendMessage).toBe("Trends appear after three months of data. You have 2 so far.");
    expect(cashflowView(s, "USD", NOW).showChart).toBe(true);
    expect(cashflowView(s, "USD", NOW).trendMessage).toBeUndefined();
  });

  it("is empty with no data in the currency (S4.8)", () => {
    expect(cashflowView(summary({}), "USD", NOW).empty).toBe(true);
    expect(cashflowView(s, "CRC", NOW).empty).toBe(true);
  });
});

describe("lastSix (S4.7, FR-022)", () => {
  it("takes the six months ending with the dashboard's month, without months before the first data", () => {
    const s = summary({ "2026-03": [1, 1], "2026-08": [5, 5] });
    expect(lastSix(s.months, "2026-10", "USD").months.map((m) => m.month)).toEqual(["2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10"]);
    expect(lastSix(s.months, "2026-05", "USD").months.map((m) => m.month)).toEqual(["2026-03", "2026-04", "2026-05"]);
  });

  it("says 'Trends appear…' with fewer than three months", () => {
    const s = summary({ "2026-09": [1, 1] });
    expect(lastSix(s.months, "2026-10", "USD")).toMatchObject({ showChart: false, trendMessage: "Trends appear after three months of data. You have 2 so far." });
  });
});
