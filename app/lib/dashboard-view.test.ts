import type { Currency, MonthTotal, SpendingSummary } from "@shared/types";
import { describe, expect, it } from "vitest";
import { costaRicaMonth, dashboardRange, dashboardView, monthRow } from "./dashboard-view";

// 004 T014: which currency and month the dashboard opens on (research R5).
const NOW = new Date("2026-12-15T18:00:00Z"); // 15 Dec 2026 in Costa Rica
const MONTHS = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}`);

function summary(data: Array<[string, Currency, number?, number?]>, extra: Partial<SpendingSummary> = {}, months = MONTHS): SpendingSummary {
  const rows: MonthTotal[] = months.flatMap((month) =>
    (["CRC", "USD"] as const).map((currency) => {
      const hit = data.find(([m, c]) => m === month && c === currency);
      return { month, currency, incomeMinor: hit?.[3] ?? 0, expenseMinor: hit?.[2] ?? (hit ? 100 : 0), count: hit ? 1 : 0 };
    }),
  );
  return { months: rows, firstMonth: data.length ? [...data].map(([m]) => m).sort()[0] : null, accountCurrencies: ["CRC"], latestEarlierMonth: null, ...extra };
}

describe("dashboardRange and costaRicaMonth (FR-031)", () => {
  it("loads the twelve months ending with the current month", () => {
    expect(dashboardRange(NOW)).toEqual({ from: "2026-01", to: "2026-12" });
  });

  it("decides the current month by Costa Rica's date: 00:30 UTC on 1 December 2026 is still November", () => {
    expect(costaRicaMonth(new Date("2026-12-01T00:30:00Z"))).toBe("2026-11");
    expect(dashboardRange(new Date("2026-12-01T00:30:00Z"))).toEqual({ from: "2025-12", to: "2026-11" });
  });
});

describe("dashboardView currency (S1.12, S1.13, FR-028a, Clarification 1)", () => {
  it("takes a valid currency from the URL", () => {
    expect(dashboardView(summary([["2026-12", "CRC"]]), { currency: "USD" }, NOW).currency).toBe("USD");
  });

  it("ignores an invalid currency", () => {
    expect(dashboardView(summary([["2026-12", "CRC"]]), { currency: "EUR" }, NOW).currency).toBe("CRC");
  });

  it("opens on the only currency with data in the twelve months, even when the accounts are in the other (S1.12)", () => {
    const v = dashboardView(summary([["2026-11", "USD"]], { accountCurrencies: ["CRC"] }), {}, NOW);
    expect(v.currency).toBe("USD");
    expect(v.showSwitch).toBe(false);
  });

  it("with both currencies, opens on the accounts' shared currency, else colones, with the switch (S1.13)", () => {
    const both: Array<[string, Currency]> = [["2026-12", "CRC"], ["2026-10", "USD"]];
    const usdOnly = dashboardView(summary(both, { accountCurrencies: ["USD", "USD"] }), {}, NOW);
    expect(usdOnly).toMatchObject({ currency: "USD", showSwitch: true });
    const mixed = dashboardView(summary(both, { accountCurrencies: ["CRC", "USD"] }), {}, NOW);
    expect(mixed).toMatchObject({ currency: "CRC", showSwitch: true });
  });

  it("falls back to colones with no account and no data", () => {
    expect(dashboardView(summary([], { accountCurrencies: [] }), {}, NOW).currency).toBe("CRC");
  });
});

describe("dashboardView month (S1.1–S1.3, FR-002, FR-003, Clarification 2)", () => {
  it("opens on the current month when its row has count > 0 (S1.1)", () => {
    expect(dashboardView(summary([["2026-12", "CRC"], ["2026-09", "CRC"]]), {}, NOW).month).toBe("2026-12");
  });

  it("otherwise on the latest of the twelve that has (S1.2)", () => {
    expect(dashboardView(summary([["2026-09", "CRC"], ["2026-03", "CRC"]]), {}, NOW).month).toBe("2026-09");
  });

  it("clamps a URL month before firstMonth or after the current month, and ignores an invalid one (S1.3)", () => {
    const s = summary([["2026-05", "CRC"], ["2026-12", "CRC"]]);
    expect(dashboardView(s, { month: "2026-02" }, NOW).month).toBe("2026-05");
    expect(dashboardView(s, { month: "2027-03" }, NOW).month).toBe("2026-12");
    expect(dashboardView(s, { month: "2026-13" }, NOW).month).toBe("2026-12");
    expect(dashboardView(s, { month: "2026-07" }, NOW)).toMatchObject({ month: "2026-07", earliestMonth: "2026-05", currentMonth: "2026-12" });
  });

  it("says when the other currency has data in the month shown (S1.14, FR-028b)", () => {
    const s = summary([["2026-12", "CRC"], ["2026-12", "USD"], ["2026-11", "CRC"]]);
    expect(dashboardView(s, {}, NOW).otherCurrencyHasData).toBe(true);
    expect(dashboardView(s, { month: "2026-11" }, NOW).otherCurrencyHasData).toBe(false);
  });

  it("opens on latestEarlierMonth when none of the twelve has data, and asks for that month's totals (FR-002, research R5)", () => {
    const s = summary([], { firstMonth: "2024-02", latestEarlierMonth: "2025-03" });
    const v = dashboardView(s, {}, NOW);
    expect(v).toMatchObject({ empty: false, month: "2025-03" });
    // T058: the six months ending with it, for its tiles, notice, and "Last 6 months".
    expect(v.extraRange).toEqual({ from: "2024-10", to: "2025-03" });
    const extra = summary([["2025-03", "USD"]], {}, ["2025-03"]);
    const withExtra = dashboardView(s, {}, NOW, extra);
    expect(withExtra).toMatchObject({ month: "2025-03", currency: "USD", empty: false });
  });

  it("a chosen month older than the twelve asks for the six months ending with it (T058)", () => {
    const s = summary([["2026-12", "CRC"]], { firstMonth: "2024-01" });
    expect(dashboardView(s, { month: "2025-06" }, NOW).extraRange).toEqual({ from: "2025-01", to: "2025-06" });
    expect(dashboardView(s, { month: "2026-06" }, NOW).extraRange).toBeNull();
  });

  it("is empty when no month has spending or income, also for a user whose only transactions are transfers (S1.8, FR-007)", () => {
    expect(dashboardView(summary([], { firstMonth: null }), {}, NOW).empty).toBe(true);
    expect(dashboardView(summary([], { firstMonth: "2026-04" }), { month: "2026-05" }, NOW).empty).toBe(true);
  });

  it("keeps every figure in the one currency shown (FR-028, SC-007)", () => {
    const s = summary([["2026-12", "CRC", 18000000], ["2026-12", "USD", 4000]]);
    const v = dashboardView(s, {}, NOW);
    expect(monthRow(s.months, v.month, v.currency)).toMatchObject({ currency: "CRC", expenseMinor: 18000000 });
    expect(monthRow(s.months, "2026-01", "USD")).toEqual({ month: "2026-01", currency: "USD", incomeMinor: 0, expenseMinor: 0, count: 0 });
  });
});
