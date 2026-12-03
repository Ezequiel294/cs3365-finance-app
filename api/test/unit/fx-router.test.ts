import { describe, expect, it } from "vitest";
import { FixedClock } from "../../src/clock";
import { createApp } from "../../src/handlers/api";
import { AppLogger } from "../../src/logger";
import { FxService } from "../../src/services/fx-service";
import { httpEvent, lambdaContext, parseBody } from "../helpers/events";
import { FakeAggregates } from "../helpers/fake-aggregates";
import { TestFactory } from "../helpers/test-factory";

// 005 T017: contracts/api.md "Exchange rate".
const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });

async function call(aggs: FakeAggregates, latest: () => Promise<{ rateText: string; rateDate: string } | null>, sub: string | null = "user-1") {
  const fx = new FxService({ store: aggs, provider: { latest }, clock: new FixedClock(new Date("2026-12-02T18:00:00Z")) });
  const app = createApp(new TestFactory({ fxService: fx }), silent);
  const result = await app.resolve(httpEvent({ path: "/api/fx/rate", sub }), lambdaContext);
  return { status: result.statusCode, body: parseBody(result) as any };
}

describe("GET /api/fx/rate (contracts/api.md 'Exchange rate')", () => {
  it("answers 200 {rate} with the stored rate", async () => {
    const aggs = new FakeAggregates();
    aggs.fx = { rateText: "510.95", rateDate: "2026-12-02", source: "BCCR buy rate", checkedOn: "2026-12-02", obtainedAt: "2026-12-02T14:00:00.000Z" };
    expect(await call(aggs, async () => { throw new Error("not called"); })).toEqual({ status: 200, body: { rate: { rateText: "510.95", rateDate: "2026-12-02", source: "BCCR buy rate", obtainedAt: "2026-12-02T14:00:00.000Z" } } });
  });

  it("answers 200 {rate: null} when no rate was ever obtained", async () => {
    expect(await call(new FakeAggregates(), async () => null)).toEqual({ status: 200, body: { rate: null } });
  });

  it("still answers 200 when the provider fails or times out", async () => {
    const aggs = new FakeAggregates();
    aggs.fx = { rateText: "508.20", rateDate: "2026-11-28", source: "BCCR buy rate", checkedOn: "2026-11-28", obtainedAt: "2026-11-28T15:00:00.000Z" };
    const failed = await call(aggs, async () => { throw Object.assign(new Error("aborted"), { name: "TimeoutError" }); });
    expect(failed.status).toBe(200);
    expect(failed.body.rate.rateText).toBe("508.20");
  });

  it("asks the provider for Costa Rica's today", async () => {
    const asked: string[] = [];
    const fx = new FxService({ store: new FakeAggregates(), provider: { latest: async (t) => (asked.push(t), null) }, clock: new FixedClock(new Date("2026-12-03T00:30:00Z")) });
    const app = createApp(new TestFactory({ fxService: fx }), silent);
    await app.resolve(httpEvent({ path: "/api/fx/rate" }), lambdaContext);
    expect(asked).toEqual(["2026-12-02"]);
  });

  it("needs the user's token like every route", async () => {
    expect((await call(new FakeAggregates(), async () => null, null)).status).toBe(401);
  });
});
