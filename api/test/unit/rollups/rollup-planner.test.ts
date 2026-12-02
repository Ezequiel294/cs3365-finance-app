import { describe, expect, it } from "vitest";
import { isMonthDelta, RollupPlanner as Planner } from "../../../src/rollups/rollup-planner";

// 003 adds spending slices and 004 the month total to the same plan; these 002 tests check the
// category and tag deltas.
const RollupPlanner = { plan: (...args: Parameters<typeof Planner.plan>) => Planner.plan(...args).filter(isMonthDelta).filter((d) => d.dimension === "CAT" || d.dimension === "TAG") };
import { transaction } from "../../helpers/fake-transactions";

const base = transaction({ localDate: "2026-11-10", amountMinor: 1400000, currency: "CRC" });
const key = (d: { dimension: string; dimensionId?: string; month: string; currency: string }) => `${d.month}#${d.dimension}#${d.dimensionId}#${d.currency}`;

describe("RollupPlanner.plan (research R1; FR-010, FR-011, FR-026)", () => {
  it("adds an expense to expenseMinor with one CAT key and one TAG key per tag, per month and currency", () => {
    const deltas = RollupPlanner.plan(undefined, { ...base, categoryId: "groceries", tagIds: ["uni", "home"] });
    expect(deltas.map(key).sort()).toEqual(["2026-11#CAT#groceries#CRC", "2026-11#TAG#home#CRC", "2026-11#TAG#uni#CRC"]);
    for (const d of deltas) expect(d).toMatchObject({ expenseMinor: 1400000, incomeMinor: 0, count: 1 });
  });

  it("subtracts a refund from expenseMinor and adds income to incomeMinor", () => {
    const [refund] = RollupPlanner.plan(undefined, { ...base, direction: "in", kind: "refund", categoryId: "groceries", tagIds: [] });
    expect(refund).toMatchObject({ expenseMinor: -1400000, incomeMinor: 0, count: 1 });
    const [income] = RollupPlanner.plan(undefined, { ...base, direction: "in", kind: "income", categoryId: "income-interest", tagIds: [] });
    expect(income).toMatchObject({ expenseMinor: 0, incomeMinor: 1400000, count: 1 });
  });

  it("writes nothing for an excluded flow", () => {
    expect(RollupPlanner.plan(undefined, { ...base, kind: "transfer", categoryId: "other", tagIds: ["uni"] })).toEqual([]);
    expect(RollupPlanner.plan(undefined, { ...base, kind: "card_payment", categoryId: "other", tagIds: [] })).toEqual([]);
  });

  it("writes no CAT key without a category, but the tags still count", () => {
    const deltas = RollupPlanner.plan(undefined, { ...base, tagIds: ["uni"] });
    expect(deltas.map(key)).toEqual(["2026-11#TAG#uni#CRC"]);
  });

  it("keeps the transaction's own currency (USD stays USD)", () => {
    const [d] = RollupPlanner.plan(undefined, { ...base, currency: "USD", amountMinor: 2740, categoryId: "groceries", tagIds: [] });
    expect(d).toMatchObject({ currency: "USD", expenseMinor: 2740 });
  });

  it("moves the amount when the category changes (S2.3)", () => {
    const old = { ...base, categoryId: "groceries", tagIds: ["uni", "hobby"] };
    const deltas = RollupPlanner.plan(old, { ...old, categoryId: "eating-out", tagIds: ["uni"] });
    const byKey = Object.fromEntries(deltas.map((d) => [key(d), d]));
    expect(byKey["2026-11#CAT#groceries#CRC"]).toMatchObject({ expenseMinor: -1400000, count: -1 });
    expect(byKey["2026-11#CAT#eating-out#CRC"]).toMatchObject({ expenseMinor: 1400000, count: 1 });
    expect(byKey["2026-11#TAG#hobby#CRC"]).toMatchObject({ expenseMinor: -1400000, count: -1 });
    // University is unchanged: its key nets to zero and is dropped.
    expect(byKey["2026-11#TAG#uni#CRC"]).toBeUndefined();
    expect(deltas).toHaveLength(3);
  });

  it("removes the contribution when the kind changes into excluded, and adds it back out of it", () => {
    const counted = { ...base, categoryId: "groceries", tagIds: [] };
    const into = RollupPlanner.plan(counted, { ...counted, kind: "transfer" });
    expect(into).toEqual([expect.objectContaining({ dimensionId: "groceries", expenseMinor: -1400000, count: -1 })]);
    const outOf = RollupPlanner.plan({ ...counted, kind: "transfer" }, counted);
    expect(outOf).toEqual([expect.objectContaining({ dimensionId: "groceries", expenseMinor: 1400000, count: 1 })]);
  });

  it("nets a tag change with the category unchanged to one delta per key", () => {
    const old = { ...base, categoryId: "groceries", tagIds: ["uni"] };
    const deltas = RollupPlanner.plan(old, { ...old, tagIds: ["uni", "home"] });
    expect(deltas.map(key)).toEqual(["2026-11#TAG#home#CRC"]);
  });

  it("nets a merge of two sides with the same keys to one delta per key", () => {
    const a = { ...base, id: "a", categoryId: "groceries", tagIds: ["uni"] };
    const b = { ...base, id: "b", categoryId: "groceries", tagIds: ["uni"] };
    const deltas = RollupPlanner.plan([a, b], a);
    const keys = deltas.map(key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(deltas.find((d) => d.dimension === "CAT")).toMatchObject({ expenseMinor: -1400000, count: -1 });
  });

  it("subtracts everything on delete", () => {
    const deltas = RollupPlanner.plan({ ...base, categoryId: "groceries", tagIds: ["uni"] }, undefined);
    expect(deltas.every((d) => d.expenseMinor === -1400000 && d.count === -1)).toBe(true);
    expect(deltas).toHaveLength(2);
  });
});
