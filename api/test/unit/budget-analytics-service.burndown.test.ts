import { describe, expect, it } from "vitest";
import { NotFoundError } from "../../src/errors";
import { tagsetKey } from "../../src/rollups/slice-key";
import { BudgetAnalyticsService } from "../../src/services/budget-analytics-service";
import { FakeAggregates } from "../helpers/fake-aggregates";
import { budget, FakeReference } from "../helpers/fake-reference";

const USER = "user-1";
const s = (localDate: string, spentMinor: number, tagIds: string[] = ["eat"]) => ({ localDate, currency: "CRC" as const, tagIds, tagsetKey: tagsetKey(tagIds), spentMinor, count: 1 });

describe("BudgetAnalyticsService.burndown (S2.5, FR-016; research R7)", () => {
  it("gives every date of the period, cumulative spent up to today, the even pace, and the limit", async () => {
    const ref = new FakeReference();
    const aggs = new FakeAggregates();
    ref.seedBudgets(USER, budget({ id: "eat", tagIds: ["eat"], limitMinor: 3000000 }));
    aggs.seedSlice(USER, s("2026-11-01", 100000));
    aggs.seedSlice(USER, s("2026-11-03", 200000));
    aggs.seedSlice(USER, s("2026-11-03", 50000, ["eat", "uni"]));
    aggs.seedSlice(USER, s("2026-11-04", 999, ["other"]));
    aggs.seedSlice(USER, s("2026-10-31", 777));
    const service = new BudgetAnalyticsService({ budgets: ref, slices: aggs });
    const series = await service.burndown(USER, "eat", "2026-11-04");
    expect(series.dates).toHaveLength(30);
    expect(series.dates[0]).toBe("2026-11-01");
    expect(series.dates[29]).toBe("2026-11-30");
    expect(series.cumulativeSpentMinor).toEqual([100000, 100000, 350000, 350000]);
    expect(series.paceMinor).toHaveLength(30);
    expect(series.paceMinor[0]).toBe(100000);
    expect(series.paceMinor[29]).toBe(3000000);
    expect(series.limitMinor).toBe(3000000);
    const { budgets } = await service.progress(USER, "2026-11-04");
    expect(series.cumulativeSpentMinor.at(-1)).toBe(budgets[0].spentMinor);
  });

  it("answers a missing or another user's budget with NotFoundError", async () => {
    const ref = new FakeReference();
    ref.seedBudgets("user-2", budget({ id: "theirs" }));
    const service = new BudgetAnalyticsService({ budgets: ref, slices: new FakeAggregates() });
    await expect(service.burndown(USER, "theirs", "2026-11-04")).rejects.toBeInstanceOf(NotFoundError);
  });
});
