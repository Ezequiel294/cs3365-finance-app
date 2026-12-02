import { describe, expect, it } from "vitest";
import { createApp } from "../../src/handlers/api";
import { AppLogger } from "../../src/logger";
import { BudgetAnalyticsService } from "../../src/services/budget-analytics-service";
import { tagsetKey } from "../../src/rollups/slice-key";
import { httpEvent, lambdaContext, parseBody } from "../helpers/events";
import { FakeAggregates } from "../helpers/fake-aggregates";
import { budget, FakeReference } from "../helpers/fake-reference";
import { TestFactory } from "../helpers/test-factory";

const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });

async function call(options: Parameters<typeof httpEvent>[0], ref: FakeReference, aggs: FakeAggregates) {
  const app = createApp(new TestFactory({ budgetAnalyticsService: new BudgetAnalyticsService({ budgets: ref, slices: aggs }) }), silent);
  const result = await app.resolve(httpEvent(options), lambdaContext);
  return { status: result.statusCode, body: parseBody(result) as any };
}

describe("GET /api/analytics/budgets (contracts/api.md 'Progress')", () => {
  it("200 {budgets, onTrack, over} for today's Costa Rica date, only the caller's data", async () => {
    const ref = new FakeReference();
    const aggs = new FakeAggregates();
    const b = budget({ id: "uni", name: "University", tagIds: ["uni"], limitMinor: 1000000 });
    ref.seedBudgets("user-1", b);
    ref.seedBudgets("user-2", budget({ id: "x" }));
    aggs.seedSlice("user-1", { localDate: "2026-12-01", currency: "CRC", tagIds: ["uni"], tagsetKey: tagsetKey(["uni"]), spentMinor: 1400000, count: 1 });
    aggs.seedSlice("user-1", { localDate: "2026-11-30", currency: "CRC", tagIds: ["uni"], tagsetKey: tagsetKey(["uni"]), spentMinor: 5, count: 1 });
    const { status, body } = await call({ path: "/api/analytics/budgets" }, ref, aggs);
    expect(status).toBe(200);
    expect(body.onTrack).toBe(0);
    expect(body.over).toBe(1);
    expect(body.budgets).toHaveLength(1);
    expect(body.budgets[0]).toMatchObject({ budget: { id: "uni", name: "University" }, spentMinor: 1400000, limitMinor: 1000000, remainingMinor: -400000, overByMinor: 400000 });
    expect(body.budgets[0].budget.nameKey).toBeUndefined();
  });

  it("401 without a signed-in user", async () => {
    const { status } = await call({ path: "/api/analytics/budgets", sub: null }, new FakeReference(), new FakeAggregates());
    expect(status).toBe(401);
  });
});
