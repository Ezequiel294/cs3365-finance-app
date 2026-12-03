import { afterEach, describe, expect, it, vi } from "vitest";
import { BccrRateProvider } from "../../src/fx/bccr-rate-provider";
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

// 005 T049: a Parameter Store read that never answers still gives the stored rate in time.
describe("GET /api/fx/rate when Parameter Store does not answer (T049, FR-012)", () => {
  afterEach(() => vi.useRealTimers());

  async function hung(aggs: FakeAggregates) {
    const provider = new BccrRateProvider({ fetch: (async () => new Response("{}")) as unknown as typeof fetch, parameters: { get: () => new Promise(() => {}) }, path: "/FinanceApp/bccr", indicator: "317", logger: silent });
    const fx = new FxService({ store: aggs, provider, clock: new FixedClock(new Date("2026-12-02T18:00:00Z")) });
    const app = createApp(new TestFactory({ fxService: fx }), silent);
    vi.useFakeTimers();
    let result: { statusCode: number; body?: string } | undefined;
    const pending = app.resolve(httpEvent({ path: "/api/fx/rate" }), lambdaContext).then((r) => (result = r as never));
    await vi.advanceTimersByTimeAsync(1600);
    await pending;
    return { status: result!.statusCode, body: parseBody(result as never) as any };
  }

  it("answers 200 with the stored rate within 1.6 s, and marks the failure", async () => {
    const aggs = new FakeAggregates();
    aggs.fx = { rateText: "508.20", rateDate: "2026-11-28", source: "BCCR buy rate", checkedOn: "2026-11-28", obtainedAt: "2026-11-28T15:00:00.000Z" };
    const r = await hung(aggs);
    expect(r).toMatchObject({ status: 200, body: { rate: { rateText: "508.20", rateDate: "2026-11-28" } } });
    expect(aggs.fx.failedAt).toBe("2026-12-02T18:00:00.000Z");
  });

  it("answers 200 {rate: null} within 1.6 s when nothing is stored", async () => {
    expect(await hung(new FakeAggregates())).toEqual({ status: 200, body: { rate: null } });
  });
});
