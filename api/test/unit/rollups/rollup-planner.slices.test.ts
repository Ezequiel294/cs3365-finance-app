import { describe, expect, it } from "vitest";
import { RollupPlanner, type SliceDelta } from "../../../src/rollups/rollup-planner";
import { tagsetKey } from "../../../src/rollups/slice-key";
import { transaction } from "../../helpers/fake-transactions";

const base = transaction({ localDate: "2026-11-10", amountMinor: 1400000, currency: "CRC" });
const slices = (deltas: ReturnType<typeof RollupPlanner.plan>) => deltas.filter((d): d is SliceDelta => d.dimension === "SLICE");

describe("RollupPlanner slice deltas (003 research R3; FR-003, FR-004, FR-028)", () => {
  it("adds an expense to one slice keyed by date, currency, category, and tag set", () => {
    const [s, ...rest] = slices(RollupPlanner.plan(undefined, { ...base, categoryId: "groceries", tagIds: ["uni", "home"] }));
    expect(rest).toEqual([]);
    expect(s).toEqual({ dimension: "SLICE", localDate: "2026-11-10", currency: "CRC", categoryId: "groceries", tagIds: ["home", "uni"], tagsetKey: tagsetKey(["uni", "home"]), spentMinor: 1400000, count: 1 });
  });

  it("uses - for no category, keeps the currency, and - as the key of no tags", () => {
    const [s] = slices(RollupPlanner.plan(undefined, { ...base, currency: "USD", amountMinor: 2740, tagIds: [] }));
    expect(s).toMatchObject({ currency: "USD", tagIds: [], tagsetKey: "-", spentMinor: 2740 });
    expect(s.categoryId).toBeUndefined();
  });

  it("subtracts a refund, and writes no slice for income or excluded flows", () => {
    const [refund] = slices(RollupPlanner.plan(undefined, { ...base, direction: "in", kind: "refund", categoryId: "groceries" }));
    expect(refund).toMatchObject({ spentMinor: -1400000, count: 1 });
    expect(slices(RollupPlanner.plan(undefined, { ...base, direction: "in", kind: "income", categoryId: "income-interest" }))).toEqual([]);
    expect(slices(RollupPlanner.plan(undefined, { ...base, kind: "transfer", tagIds: ["uni"] }))).toEqual([]);
    expect(slices(RollupPlanner.plan(undefined, { ...base, kind: "card_payment" }))).toEqual([]);
  });

  it("gives the same tag set key for the same tags in any order, and a 16-character key", () => {
    expect(tagsetKey(["b", "a", "c"])).toBe(tagsetKey(["c", "b", "a"]));
    expect(tagsetKey(["a"])).not.toBe(tagsetKey(["b"]));
    expect(tagsetKey(["a"])).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(tagsetKey([])).toBe("-");
  });

  it("moves the amount from the old slice to the new one on a tag or category change", () => {
    const old = { ...base, categoryId: "groceries", tagIds: ["uni"] };
    const s = slices(RollupPlanner.plan(old, { ...old, categoryId: "eating-out", tagIds: ["uni", "hobby"] }));
    expect(s).toHaveLength(2);
    expect(s.find((d) => d.categoryId === "groceries")).toMatchObject({ tagIds: ["uni"], spentMinor: -1400000, count: -1 });
    expect(s.find((d) => d.categoryId === "eating-out")).toMatchObject({ tagIds: ["hobby", "uni"], spentMinor: 1400000, count: 1 });
  });

  it("writes no slice delta when the slice is unchanged (a kind change between two expense kinds)", () => {
    const old = { ...base, categoryId: "groceries", tagIds: ["uni"] };
    expect(slices(RollupPlanner.plan(old, { ...old, kind: "sinpe_sent" }))).toEqual([]);
    expect(RollupPlanner.plan(old, { ...old, kind: "sinpe_sent" })).toEqual([]);
  });

  it("nets slice deltas with the category and tag deltas in one list, keys unique", () => {
    const a = { ...base, id: "a", categoryId: "groceries", tagIds: ["uni"] };
    const b = { ...base, id: "b", categoryId: "groceries", tagIds: ["uni"], amountMinor: 600000 };
    const deltas = RollupPlanner.plan(undefined, [a, b]);
    // 004 adds the month total to the same list, and 005 the currency count.
    expect(deltas.map((d) => d.dimension).sort()).toEqual(["CAT", "CURRENCY", "SLICE", "TAG", "TOTAL"]);
    expect(slices(deltas)[0]).toMatchObject({ spentMinor: 2000000, count: 2 });
    for (const d of deltas) {
      for (const v of Object.values(d)) if (typeof v === "number") expect(Number.isInteger(v)).toBe(true);
    }
  });
});
