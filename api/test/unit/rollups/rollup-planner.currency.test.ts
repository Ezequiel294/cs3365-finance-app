import type { TransactionKind } from "@shared/types";
import { describe, expect, it } from "vitest";
import { deltaKey, RollupPlanner, type RollupDelta } from "../../../src/rollups/rollup-planner";
import { transaction } from "../../helpers/fake-transactions";

// 005 T018: the per-user count of transactions per currency (research R7; data-model.md
// Currency count CurrencyCount.currency, CurrencyCount.count).
const counts = (deltas: RollupDelta[]) => deltas.filter((d) => d.dimension === "CURRENCY");
const base = transaction({ localDate: "2026-11-10", amountMinor: 1400000, currency: "CRC", tagIds: [] });
const KINDS: TransactionKind[] = ["purchase", "sinpe_sent", "payment_sent", "refund", "income", "sinpe_received", "transfer", "card_payment"];

describe("RollupPlanner.plan CURRENCY delta (research R7)", () => {
  it.each(KINDS)("adds +1 to CURRENCY#<currency> for a new %s, excluded kinds included", (kind) => {
    expect(counts(RollupPlanner.plan(undefined, { ...base, kind, currency: "USD" }))).toEqual([{ dimension: "CURRENCY", currency: "USD", count: 1 }]);
  });

  it("adds −1 for a deleted transaction", () => {
    expect(counts(RollupPlanner.plan({ ...base, kind: "transfer" }, undefined))).toEqual([{ dimension: "CURRENCY", currency: "CRC", count: -1 }]);
  });

  it("nets to no CURRENCY delta for an edit of category, tags, or type", () => {
    expect(counts(RollupPlanner.plan(base, { ...base, categoryId: "groceries" }))).toEqual([]);
    expect(counts(RollupPlanner.plan(base, { ...base, tagIds: ["uni"] }))).toEqual([]);
    expect(counts(RollupPlanner.plan(base, { ...base, kind: "transfer" }))).toEqual([]);
  });

  it("nets −1 for a merge of two transactions into one", () => {
    const keep = { ...base, id: "keep" };
    const drop = { ...base, id: "drop", sources: ["csv" as const] };
    expect(counts(RollupPlanner.plan([keep, drop], { ...keep, version: 2 }))).toEqual([{ dimension: "CURRENCY", currency: "CRC", count: -1 }]);
  });

  it("nets 0 for an import row merged into an existing transaction", () => {
    const existing = { ...base, id: "e" };
    expect(counts(RollupPlanner.plan(existing, { ...existing, sources: ["manual", "csv"], version: 2 }))).toEqual([]);
  });

  it("keeps the currencies apart in one write", () => {
    const deltas = counts(RollupPlanner.plan(undefined, [{ ...base, id: "a" }, { ...base, id: "b", currency: "USD" }, { ...base, id: "c", currency: "USD" }]));
    expect(deltas).toEqual([{ dimension: "CURRENCY", currency: "CRC", count: 1 }, { dimension: "CURRENCY", currency: "USD", count: 2 }]);
  });

  it("has its own key, CURRENCY#<currency>, apart from every month item", () => {
    const keys = RollupPlanner.plan(undefined, { ...base, categoryId: "groceries" }).map(deltaKey);
    expect(keys).toContain("CURRENCY#CRC");
    expect(new Set(keys).size).toBe(keys.length);
  });
});
