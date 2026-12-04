import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/handlers/api";
import { AppLogger } from "../../src/logger";
import { BrokerService } from "../../src/services/broker-service";
import { httpEvent, lambdaContext, parseBody } from "../helpers/events";
import { FakeInvestmentDb, ZERO_FEES } from "../helpers/fake-investments";
import { TestFactory } from "../helpers/test-factory";

// 007 T018: /api/brokers (contracts/api.md "Routes"; FR-001, FR-043).
const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });
const clock = { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" };
let db: FakeInvestmentDb;
let n = 0;

async function call(options: Parameters<typeof httpEvent>[0]) {
  const brokerService = new BrokerService({ brokers: db, clock, newId: () => `01B${++n}` });
  const app = createApp(new TestFactory({ brokerService }), silent);
  const result = await app.resolve(httpEvent(options), lambdaContext);
  return { status: result.statusCode, body: parseBody(result) as any };
}

beforeEach(() => {
  n = 0;
  db = new FakeInvestmentDb();
});

describe("/api/brokers", () => {
  it("POST 201 with the broker, every fee zero, version 1", async () => {
    const r = await call({ method: "POST", path: "/api/brokers", body: { name: " Hapi " } });
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ id: "01B1", name: "Hapi", fees: ZERO_FEES, createdAt: "2026-12-01T18:00:00.000Z", updatedAt: "2026-12-01T18:00:00.000Z", version: 1 });
  });

  it("POST 400 with fields for a bad name", async () => {
    const r = await call({ method: "POST", path: "/api/brokers", body: { name: "" } });
    expect(r.status).toBe(400);
    expect(r.body.fields).toEqual({ name: "Enter a name of 1 to 40 characters." });
  });

  it("GET 200 by name, the user's only", async () => {
    await call({ method: "POST", path: "/api/brokers", body: { name: "Test" } });
    await call({ method: "POST", path: "/api/brokers", body: { name: "Hapi" } });
    const r = await call({ method: "GET", path: "/api/brokers" });
    expect(r.status).toBe(200);
    expect(r.body.map((b: any) => b.name)).toEqual(["Hapi", "Test"]);
    expect((await call({ method: "GET", path: "/api/brokers", sub: "user-2" })).body).toEqual([]);
  });

  it("401 without the user's token", async () => {
    expect((await call({ method: "GET", path: "/api/brokers", sub: null })).status).toBe(401);
    expect((await call({ method: "POST", path: "/api/brokers", body: { name: "Hapi" }, sub: null })).status).toBe(401);
  });
});

// 007 T055: PUT /api/brokers/{id} and POST with fees (contracts/api.md "Routes").
describe("PUT /api/brokers/{id}", () => {
  const fees = { deposit: { flatCents: 0, percentBps: 155 }, withdrawal: { flatCents: 2_500, percentBps: 0 }, buy: { security: { flatCents: 15, percentBps: 0 }, crypto: { flatCents: 0, percentBps: 100 } }, sell: { security: { flatCents: 15, percentBps: 0 }, crypto: { flatCents: 0, percentBps: 100 } } };

  it("POST with fees, then PUT 200 with version 2", async () => {
    const created = await call({ method: "POST", path: "/api/brokers", body: { name: "Hapi", fees } });
    expect(created.body.fees).toEqual(fees);
    const r = await call({ method: "PUT", path: "/api/brokers/01B1", body: { fees: { ...fees, buy: { ...fees.buy, crypto: { flatCents: 0, percentBps: 200 } } }, version: 1 } });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ id: "01B1", version: 2, fees: { buy: { crypto: { percentBps: 200 } } } });
  });

  it("400 naming the fee, 404, and 409", async () => {
    await call({ method: "POST", path: "/api/brokers", body: { name: "Hapi", fees } });
    const bad = await call({ method: "PUT", path: "/api/brokers/01B1", body: { fees: { ...fees, sell: { ...fees.sell, crypto: { flatCents: 0, percentBps: 10_000 } } }, version: 1 } });
    expect(bad.status).toBe(400);
    expect(bad.body.fields).toEqual({ "fees.sell.crypto.percentBps": "Enter a percentage from 0 to 99.99." });
    expect((await call({ method: "PUT", path: "/api/brokers/nope", body: { fees, version: 1 } })).status).toBe(404);
    await call({ method: "PUT", path: "/api/brokers/01B1", body: { fees, version: 1 } });
    const stale = await call({ method: "PUT", path: "/api/brokers/01B1", body: { fees, version: 1 } });
    expect(stale.status).toBe(409);
    expect(stale.body.message).toBe("This broker changed since you opened it. Reload and try again.");
    expect((await call({ method: "PUT", path: "/api/brokers/01B1", body: { fees, version: 2 }, sub: null })).status).toBe(401);
  });
});
