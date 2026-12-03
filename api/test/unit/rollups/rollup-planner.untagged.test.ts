import { describe, expect, it } from "vitest";
import { RollupPlanner, type RollupDelta } from "../../../src/rollups/rollup-planner";
import { transaction } from "../../helpers/fake-transactions";

// 004 T039: the month's spending without tags (research R2; data-model.md Month untagged spending).
const untagged = (deltas: RollupDelta[]) => deltas.filter((d) => d.dimension === "UNTAGGED");
const base = transaction({ localDate: "2026-10-10", amountMinor: 3000000, currency: "CRC", tagIds: [] });

describe("RollupPlanner.plan untagged spending (004 research R2)", () => {
  it("writes MONTH#<month>#UNTAGGED#<currency> for an expense or refund with no tags", () => {
    expect(untagged(RollupPlanner.plan(undefined, base))).toEqual([{ month: "2026-10", dimension: "UNTAGGED", currency: "CRC", expenseMinor: 3000000, incomeMinor: 0, count: 1 }]);
    expect(untagged(RollupPlanner.plan(undefined, { ...base, direction: "in", kind: "refund" }))[0]).toMatchObject({ expenseMinor: -3000000, count: 1 });
  });

  it("writes none for income, excluded flows, or tagged spending", () => {
    expect(untagged(RollupPlanner.plan(undefined, { ...base, direction: "in", kind: "income" }))).toEqual([]);
    expect(untagged(RollupPlanner.plan(undefined, { ...base, kind: "transfer" }))).toEqual([]);
    expect(untagged(RollupPlanner.plan(undefined, { ...base, tagIds: ["uni"] }))).toEqual([]);
  });

  it("moves the amount out when a first tag is added, and back when the last is removed", () => {
    expect(untagged(RollupPlanner.plan(base, { ...base, tagIds: ["uni"] }))).toEqual([{ month: "2026-10", dimension: "UNTAGGED", currency: "CRC", expenseMinor: -3000000, incomeMinor: 0, count: -1 }]);
    expect(untagged(RollupPlanner.plan({ ...base, tagIds: ["uni"] }, base))[0]).toMatchObject({ expenseMinor: 3000000, count: 1 });
  });

  it("nets with the other deltas: a category edit of untagged spending writes no UNTAGGED delta, nor a second tag", () => {
    expect(untagged(RollupPlanner.plan(base, { ...base, categoryId: "groceries" }))).toEqual([]);
    expect(untagged(RollupPlanner.plan({ ...base, tagIds: ["uni"] }, { ...base, tagIds: ["uni", "hobby"] }))).toEqual([]);
    const keys = RollupPlanner.plan(undefined, [base, { ...base, id: "b" }]).map((d) => d.dimension);
    expect(keys.filter((k) => k === "UNTAGGED")).toHaveLength(1);
  });
});
