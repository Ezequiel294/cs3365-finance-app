import { describe, expect, it } from "vitest";
import { ConflictError, NotFoundError } from "../../src/errors";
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

// 007 T053: fees on create and on update (S3.1, S3.3, S3.5, FR-025; data-model.md Broker.version).
const HAPI_FEES = { deposit: { flatCents: 0, percentBps: 155 }, withdrawal: { flatCents: 2_500, percentBps: 0 }, buy: { security: { flatCents: 15, percentBps: 0 }, crypto: { flatCents: 0, percentBps: 100 } }, sell: { security: { flatCents: 15, percentBps: 0 }, crypto: { flatCents: 0, percentBps: 100 } } };

describe("BrokerService fees", () => {
  it("creates a broker with its fees", async () => {
    const { svc } = service();
    expect((await svc.create("u1", { name: "Hapi", fees: HAPI_FEES })).fees).toEqual(HAPI_FEES);
  });

  it("update saves the fees with version + 1, refuses a stale version, and leaves stored transactions alone", async () => {
    const { db, svc } = service();
    const b = await svc.create("u1", { name: "Hapi", fees: HAPI_FEES });
    db.txs.set("u1|01T1", { id: "01T1", brokerId: b.id, type: "BUY", localDate: "2026-11-01", ticker: "BTC-USD", assetClass: "CRYPTO", quantityE8: 1, grossCents: 20_000, commissionCents: 200, commissionSource: "rule", createdAt: "x", updatedAt: "x", version: 1 });
    const crypto2 = { ...HAPI_FEES, buy: { ...HAPI_FEES.buy, crypto: { flatCents: 0, percentBps: 200 } } };
    const saved = await svc.update("u1", b.id, crypto2, 1);
    expect(saved).toMatchObject({ fees: crypto2, version: 2, updatedAt: "2026-12-01T18:00:00.000Z" });
    expect(db.brokers.get(`u1|${b.id}`)!.fees.buy.crypto.percentBps).toBe(200);
    await expect(svc.update("u1", b.id, HAPI_FEES, 1)).rejects.toBeInstanceOf(ConflictError);
    await expect(svc.update("u1", "nope", HAPI_FEES, 1)).rejects.toBeInstanceOf(NotFoundError);
    await expect(svc.update("u2", b.id, HAPI_FEES, 2)).rejects.toBeInstanceOf(NotFoundError);
    expect(db.txs.get("u1|01T1")!.commissionCents).toBe(200);
  });
});
