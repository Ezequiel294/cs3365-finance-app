import { beforeEach, describe, expect, it } from "vitest";
import { FixedClock } from "../../src/clock";
import { FxService } from "../../src/services/fx-service";
import { FakeAggregates } from "../helpers/fake-aggregates";

// 005 T016: the daily check and the 10-minute pause of research R2 (S2.5–S2.7, S2.9, FR-008,
// FR-010, FR-012).
const NOW = new Date("2026-12-02T18:00:00Z"); // 12:00 in Costa Rica
const TODAY = "2026-12-02";
let aggs: FakeAggregates;
let calls: string[];
let answer: { rateText: string; rateDate: string } | null | Error;

const provider = {
  async latest(today: string) {
    calls.push(today);
    if (answer instanceof Error) throw answer;
    return answer;
  },
};
const service = (at: Date = NOW) => new FxService({ store: aggs, provider, clock: new FixedClock(at) });

beforeEach(() => {
  aggs = new FakeAggregates();
  calls = [];
  answer = { rateText: "510.95", rateDate: TODAY };
});

describe("FxService.latest (research R2)", () => {
  it("with nothing stored, asks the BCCR once and puts LATEST checked today, source BCCR buy rate", async () => {
    const rate = await service().latest(TODAY);
    expect(calls).toEqual([TODAY]);
    expect(rate).toEqual({ rateText: "510.95", rateDate: TODAY, source: "BCCR buy rate", obtainedAt: NOW.toISOString() });
    expect(aggs.fx).toEqual({ rateText: "510.95", rateDate: TODAY, source: "BCCR buy rate", checkedOn: TODAY, obtainedAt: NOW.toISOString() });
  });

  it("returns the stored item without asking when it was checked today (S2.9, FR-010)", async () => {
    aggs.fx = { rateText: "510.95", rateDate: TODAY, source: "BCCR buy rate", checkedOn: TODAY, obtainedAt: "2026-12-02T14:00:00.000Z" };
    expect(await service().latest(TODAY)).toEqual({ rateText: "510.95", rateDate: TODAY, source: "BCCR buy rate", obtainedAt: "2026-12-02T14:00:00.000Z" });
    expect(calls).toEqual([]);
  });

  it("asks again on a new day, and a newer rate replaces the stored one (S2.9)", async () => {
    aggs.fx = { rateText: "508.20", rateDate: "2026-11-28", source: "BCCR buy rate", checkedOn: "2026-11-28", obtainedAt: "2026-11-28T15:00:00.000Z" };
    expect((await service().latest(TODAY))?.rateText).toBe("510.95");
    expect(calls).toEqual([TODAY]);
    expect(aggs.fx).toMatchObject({ rateText: "510.95", rateDate: TODAY, checkedOn: TODAY });
  });

  it("within 10 minutes of a failure, returns the stored item, or none, without asking", async () => {
    aggs.fx = { rateText: "508.20", rateDate: "2026-11-28", source: "BCCR buy rate", checkedOn: "2026-11-28", obtainedAt: "2026-11-28T15:00:00.000Z", failedAt: "2026-12-02T17:51:00.000Z" };
    expect((await service().latest(TODAY))?.rateText).toBe("508.20");
    aggs.fx = { failedAt: "2026-12-02T17:55:00.000Z" };
    expect(await service().latest(TODAY)).toBeNull();
    expect(calls).toEqual([]);
  });

  it("asks again once 10 minutes have passed since the failure", async () => {
    aggs.fx = { failedAt: "2026-12-02T17:50:00.000Z" };
    expect((await service().latest(TODAY))?.rateText).toBe("510.95");
    expect(calls).toEqual([TODAY]);
    expect(aggs.fx.failedAt).toBeUndefined();
  });

  it("on a provider failure, sets failedAt and returns the stored item (S2.7, FR-012)", async () => {
    aggs.fx = { rateText: "508.20", rateDate: "2026-11-28", source: "BCCR buy rate", checkedOn: "2026-11-28", obtainedAt: "2026-11-28T15:00:00.000Z" };
    answer = null;
    expect((await service().latest(TODAY))?.rateText).toBe("508.20");
    expect(aggs.fx).toMatchObject({ rateText: "508.20", checkedOn: "2026-11-28", failedAt: NOW.toISOString() });
  });

  it("returns none and sets failedAt when it fails with nothing stored, and when the provider throws", async () => {
    answer = null;
    expect(await service().latest(TODAY)).toBeNull();
    expect(aggs.fx).toEqual({ failedAt: NOW.toISOString() });
    aggs.fx = undefined;
    answer = new Error("boom");
    expect(await service().latest(TODAY)).toBeNull();
    expect(aggs.fx).toEqual({ failedAt: NOW.toISOString() });
  });

  it("does not overwrite a newer stored rateDate", async () => {
    aggs.fx = { rateText: "511.00", rateDate: TODAY, source: "BCCR buy rate", checkedOn: "2026-12-01", obtainedAt: "2026-12-02T15:00:00.000Z" };
    answer = { rateText: "510.95", rateDate: "2026-12-01" };
    expect((await service().latest(TODAY))?.rateText).toBe("511.00");
    expect(aggs.fx).toMatchObject({ rateText: "511.00", rateDate: TODAY });
  });

  it("still returns a rate more than 7 days old: the page decides (S2.6)", async () => {
    answer = { rateText: "500.00", rateDate: "2026-11-20" };
    expect(await service().latest(TODAY)).toMatchObject({ rateText: "500.00", rateDate: "2026-11-20" });
  });

  it("puts only the global item, under no user (FR-018)", async () => {
    await service().latest(TODAY);
    expect(aggs.fxWrites.every((w) => w.key === "FX#USD-CRC|LATEST")).toBe(true);
    expect(aggs.totals.size).toBe(0);
  });
});
