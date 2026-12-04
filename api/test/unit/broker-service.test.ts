import { describe, expect, it } from "vitest";
import { BrokerService } from "../../src/services/broker-service";
import { FakeInvestmentDb } from "../helpers/fake-investments";

// 007 T014: brokers (S1.1, FR-001, FR-043; data-model.md Broker.name, Broker.version).
const clock = { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" };
const zero = { flatCents: 0, percentBps: 0 };
const ZERO_FEES = { deposit: zero, withdrawal: zero, buy: { security: zero, crypto: zero }, sell: { security: zero, crypto: zero } };

function service(db = new FakeInvestmentDb()) {
  let n = 0;
  return { db, svc: new BrokerService({ brokers: db, clock, newId: () => `01B${++n}` }) };
}

describe("BrokerService.create and list", () => {
  it("stores BROKER#<id> with every fee {0, 0} and version 1", async () => {
    const { db, svc } = service();
    const broker = await svc.create("u1", { name: "Hapi", fees: ZERO_FEES });
    expect(broker).toEqual({ id: "01B1", name: "Hapi", fees: ZERO_FEES, createdAt: "2026-12-01T18:00:00.000Z", updatedAt: "2026-12-01T18:00:00.000Z", version: 1 });
    expect(db.brokers.get("u1|01B1")).toEqual(broker);
  });

  it("lists the user's brokers by name and never another user's", async () => {
    const { svc } = service();
    await svc.create("u1", { name: "Test", fees: ZERO_FEES });
    await svc.create("u1", { name: "Hapi", fees: ZERO_FEES });
    await svc.create("u2", { name: "Other", fees: ZERO_FEES });
    expect((await svc.list("u1")).map((b) => b.name)).toEqual(["Hapi", "Test"]);
    expect((await svc.list("u2")).map((b) => b.name)).toEqual(["Other"]);
    expect(await svc.list("u3")).toEqual([]);
  });
});
