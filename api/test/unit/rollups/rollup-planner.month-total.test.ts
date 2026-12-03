import { describe, expect, it } from "vitest";
import { RollupPlanner, type RollupDelta } from "../../../src/rollups/rollup-planner";
import { transaction } from "../../helpers/fake-transactions";

// 004 T008: the month total of every counted transaction (research R1; FR-005, FR-029, FR-031).
const totals = (deltas: RollupDelta[]) => deltas.filter((d) => d.dimension === "TOTAL");
const base = transaction({ localDate: "2026-11-10", amountMinor: 1400000, currency: "CRC", tagIds: [] });

describe("RollupPlanner.plan month total (004 research R1)", () => {
  it("adds an expense to MONTH#<month>#TOTAL#<currency> expenseMinor and 1 to count", () => {
    const [d] = totals(RollupPlanner.plan(undefined, { ...base, categoryId: "groceries" }));
    expect(d).toEqual({ month: "2026-11", dimension: "TOTAL", currency: "CRC", expenseMinor: 1400000, incomeMinor: 0, count: 1 });
  });

  it("subtracts a refund and adds income to incomeMinor", () => {
    expect(totals(RollupPlanner.plan(undefined, { ...base, direction: "in", kind: "refund" }))[0]).toMatchObject({ expenseMinor: -1400000, incomeMinor: 0, count: 1 });
    expect(totals(RollupPlanner.plan(undefined, { ...base, direction: "in", kind: "sinpe_received" }))[0]).toMatchObject({ expenseMinor: 0, incomeMinor: 1400000, count: 1 });
  });

  it("writes none for an excluded flow (transfer, card payment)", () => {
    expect(totals(RollupPlanner.plan(undefined, { ...base, kind: "transfer" }))).toEqual([]);
    expect(totals(RollupPlanner.plan(undefined, { ...base, kind: "card_payment", categoryId: "other" }))).toEqual([]);
  });

  it("is written for an uncategorized transaction too, in the transaction's own currency", () => {
    const [d] = totals(RollupPlanner.plan(undefined, { ...base, currency: "USD", amountMinor: 4000 }));
    expect(d).toMatchObject({ month: "2026-11", currency: "USD", expenseMinor: 4000, count: 1 });
  });

  it("moves the amount between months when localDate changes month, by Costa Rica date (FR-031)", () => {
    const old = { ...base, localDate: "2026-10-31" };
    const next = { ...base, localDate: "2026-11-01" };
    const ds = totals(RollupPlanner.plan(old, next)).sort((a, b) => (a as { month: string }).month.localeCompare((b as { month: string }).month));
    expect(ds).toEqual([
      { month: "2026-10", dimension: "TOTAL", currency: "CRC", expenseMinor: -1400000, incomeMinor: 0, count: -1 },
      { month: "2026-11", dimension: "TOTAL", currency: "CRC", expenseMinor: 1400000, incomeMinor: 0, count: 1 },
    ]);
  });

  it("moves the amount between flows when the kind changes (purchase to income)", () => {
    const [d] = totals(RollupPlanner.plan(base, { ...base, direction: "in", kind: "income" }));
    expect(d).toMatchObject({ expenseMinor: -1400000, incomeMinor: 1400000, count: 0 });
  });

  it("writes no TOTAL delta for an edit of the category or tags only (netting)", () => {
    const next = { ...base, categoryId: "eating-out", tagIds: ["uni"] };
    const deltas = RollupPlanner.plan({ ...base, categoryId: "groceries" }, next);
    expect(totals(deltas)).toEqual([]);
    expect(deltas.length).toBeGreaterThan(0);
  });

  it("keeps every amount an integer of minor units", () => {
    for (const d of totals(RollupPlanner.plan(undefined, [{ ...base, amountMinor: 1 }, { ...base, id: "b", amountMinor: 2740, currency: "USD" }]))) {
      expect(Number.isInteger((d as { expenseMinor: number }).expenseMinor)).toBe(true);
      expect(Number.isInteger((d as { incomeMinor: number }).incomeMinor)).toBe(true);
    }
  });
});
