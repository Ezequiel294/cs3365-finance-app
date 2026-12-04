import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/handlers/api";
import { AppLogger } from "../../src/logger";
import { InvestmentService } from "../../src/services/investment-service";
import { httpEvent, lambdaContext, parseBody } from "../helpers/events";
import { broker, FakeInvestmentDb } from "../helpers/fake-investments";
import { TestFactory } from "../helpers/test-factory";

// 007 T018: /api/investments/transactions (contracts/api.md "Routes"; FR-011, FR-043).
const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });
const clock = { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" };
let db: FakeInvestmentDb;
let n = 0;

async function call(options: Parameters<typeof httpEvent>[0]) {
  const investmentService = new InvestmentService({ brokers: db, investments: db, holdings: db, writer: db, clock, newId: () => `01T${String(++n).padStart(3, "0")}` });
  const app = createApp(new TestFactory({ investmentService }), silent);
  const result = await app.resolve(httpEvent(options), lambdaContext);
  return { status: result.statusCode, body: parseBody(result) as any };
}

const buy = { type: "BUY", brokerId: "b1", localDate: "2026-11-02", ticker: "vt", assetClass: "SECURITY", quantityE8: 65_330_000, grossCents: 10_122 };

beforeEach(() => {
  n = 0;
  db = new FakeInvestmentDb();
  db.seedBroker("user-1", broker("b1", "Hapi"));
});

describe("POST /api/investments/transactions", () => {
  it("201 with the transaction and the holding", async () => {
    const { status, body } = await call({ method: "POST", path: "/api/investments/transactions", body: buy });
    expect(status).toBe(201);
    expect(body.transaction).toMatchObject({ id: "01T001", type: "BUY", ticker: "VT", quantityE8: 65_330_000, commissionCents: 0, commissionSource: "rule", version: 1 });
    expect(body.holding).toMatchObject({ ticker: "VT", quantityE8: 65_330_000, costBasisCents: 10_122 });
  });

  it("400 with fields for a bad body and for a date after today", async () => {
    const bad = await call({ method: "POST", path: "/api/investments/transactions", body: { ...buy, quantityE8: 0 } });
    expect(bad.status).toBe(400);
    expect(bad.body.fields).toHaveProperty("quantityE8");
    const future = await call({ method: "POST", path: "/api/investments/transactions", body: { ...buy, localDate: "2026-12-02" } });
    expect(future.status).toBe(400);
    expect(future.body.fields).toEqual({ localDate: "The date can't be after today." });
  });

  it("404 for an unknown broker", async () => {
    expect((await call({ method: "POST", path: "/api/investments/transactions", body: { ...buy, brokerId: "nope" } })).status).toBe(404);
  });

  it("409 SALE_TOO_LARGE with the sale", async () => {
    const r = await call({ method: "POST", path: "/api/investments/transactions", body: { type: "SELL", brokerId: "b1", localDate: "2026-11-02", ticker: "VT", quantityE8: 100_000_000, grossCents: 100 } });
    expect(r.status).toBe(409);
    expect(r.body).toEqual({ code: "SALE_TOO_LARGE", message: "This would leave the sale of 1 units on Nov 2, 2026 larger than what you held on that date.", sale: { id: "01T001", localDate: "2026-11-02", quantityE8: 100_000_000 } });
  });

  it("401 without the user's token", async () => {
    expect((await call({ method: "POST", path: "/api/investments/transactions", body: buy, sub: null })).status).toBe(401);
    expect((await call({ method: "GET", path: "/api/investments/transactions", sub: null })).status).toBe(401);
    expect((await call({ method: "PATCH", path: "/api/investments/transactions/01T001", body: { quantityE8: 1, version: 1 }, sub: null })).status).toBe(401);
  });
});

describe("GET /api/investments/transactions", () => {
  it("200 newest first, the user's only", async () => {
    await call({ method: "POST", path: "/api/investments/transactions", body: buy });
    await call({ method: "POST", path: "/api/investments/transactions", body: { ...buy, localDate: "2026-11-05" } });
    const r = await call({ method: "GET", path: "/api/investments/transactions" });
    expect(r.status).toBe(200);
    expect(r.body.map((t: any) => t.localDate)).toEqual(["2026-11-05", "2026-11-02"]);
    expect((await call({ method: "GET", path: "/api/investments/transactions", sub: "user-2" })).body).toEqual([]);
  });
});

describe("PATCH /api/investments/transactions/{id}", () => {
  it("200 with the corrected transaction and the replayed holding", async () => {
    await call({ method: "POST", path: "/api/investments/transactions", body: buy });
    const r = await call({ method: "PATCH", path: "/api/investments/transactions/01T001", body: { quantityE8: 65_340_000, version: 1 } });
    expect(r.status).toBe(200);
    expect(r.body.transaction).toMatchObject({ quantityE8: 65_340_000, version: 2 });
    expect(r.body.holding).toMatchObject({ quantityE8: 65_340_000 });
  });

  it("400, 404, 409, and 409 SALE_TOO_LARGE", async () => {
    await call({ method: "POST", path: "/api/investments/transactions", body: buy });
    await call({ method: "POST", path: "/api/investments/transactions", body: { type: "SELL", brokerId: "b1", localDate: "2026-11-20", ticker: "VT", quantityE8: 30_000_000, grossCents: 5_000 } });
    expect((await call({ method: "PATCH", path: "/api/investments/transactions/01T001", body: { version: 1 } })).status).toBe(400);
    expect((await call({ method: "PATCH", path: "/api/investments/transactions/nope", body: { quantityE8: 1, version: 1 } })).status).toBe(404);
    expect((await call({ method: "PATCH", path: "/api/investments/transactions/01T001", body: { quantityE8: 65_330_001, version: 9 } })).status).toBe(409);
    const tooLarge = await call({ method: "PATCH", path: "/api/investments/transactions/01T001", body: { quantityE8: 10_000_000, version: 1 } });
    expect(tooLarge.status).toBe(409);
    expect(tooLarge.body).toMatchObject({ code: "SALE_TOO_LARGE", sale: { id: "01T002", localDate: "2026-11-20", quantityE8: 30_000_000 } });
  });
});

// 007 T067: deposits and withdrawals on POST, and the monthly flows.
describe("deposits, withdrawals, and GET /api/investments/flows", () => {
  it("POST a deposit and a withdrawal: 201 with the broker's cash", async () => {
    const d = await call({ method: "POST", path: "/api/investments/transactions", body: { type: "DEPOSIT", brokerId: "b1", localDate: "2026-11-02", amountCents: 30_000 } });
    expect(d.status).toBe(201);
    expect(d.body).toMatchObject({ transaction: { type: "DEPOSIT", amountCents: 30_000 }, cashCents: 30_000 });
    const w = await call({ method: "POST", path: "/api/investments/transactions", body: { type: "WITHDRAWAL", brokerId: "b1", localDate: "2026-11-03", amountCents: 10_000, commissionCents: 500 } });
    expect(w.status).toBe(201);
    expect(w.body).toMatchObject({ transaction: { type: "WITHDRAWAL", commissionCents: 500, commissionSource: "manual" }, cashCents: 20_000 });
    expect((await call({ method: "POST", path: "/api/investments/transactions", body: { type: "DEPOSIT", brokerId: "b1", localDate: "2026-11-02", amountCents: 0 } })).status).toBe(400);
  });

  it("GET flows: 200 with one month per month ending with the current one; 400 outside 1–24", async () => {
    await call({ method: "POST", path: "/api/investments/transactions", body: { type: "DEPOSIT", brokerId: "b1", localDate: "2026-11-02", amountCents: 30_000 } });
    const r = await call({ method: "GET", path: "/api/investments/flows", query: { months: "3" } });
    expect(r.status).toBe(200);
    expect(r.body.map((m: any) => m.month)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(r.body[1]).toMatchObject({ depositedCents: 30_000 });
    expect((await call({ method: "GET", path: "/api/investments/flows" })).body).toHaveLength(12);
    for (const months of ["0", "25", "x", "1.5"]) expect((await call({ method: "GET", path: "/api/investments/flows", query: { months } })).status, months).toBe(400);
    expect((await call({ method: "GET", path: "/api/investments/flows", sub: null })).status).toBe(401);
  });
});

// 007 T083: DELETE /api/investments/transactions/{id}?version=n (contracts/api.md "Routes").
describe("DELETE /api/investments/transactions/{id}", () => {
  const sale = { type: "SELL", brokerId: "b1", localDate: "2026-11-20", ticker: "VT", quantityE8: 30_000_000, grossCents: 5_000 };

  it("204, and the transaction is gone", async () => {
    await call({ method: "POST", path: "/api/investments/transactions", body: buy });
    const r = await call({ method: "DELETE", path: "/api/investments/transactions/01T001", query: { version: "1" } });
    expect(r.status).toBe(204);
    expect((await call({ method: "GET", path: "/api/investments/transactions" })).body).toEqual([]);
  });

  it("400 without a version, 404, 409, and 409 SALE_TOO_LARGE with the sale", async () => {
    await call({ method: "POST", path: "/api/investments/transactions", body: buy });
    await call({ method: "POST", path: "/api/investments/transactions", body: sale });
    expect((await call({ method: "DELETE", path: "/api/investments/transactions/01T001" })).status).toBe(400);
    expect((await call({ method: "DELETE", path: "/api/investments/transactions/01T001", query: { version: "x" } })).status).toBe(400);
    expect((await call({ method: "DELETE", path: "/api/investments/transactions/nope", query: { version: "1" } })).status).toBe(404);
    expect((await call({ method: "DELETE", path: "/api/investments/transactions/01T002", query: { version: "9" } })).status).toBe(409);
    const tooLarge = await call({ method: "DELETE", path: "/api/investments/transactions/01T001", query: { version: "1" } });
    expect(tooLarge.status).toBe(409);
    expect(tooLarge.body).toMatchObject({ code: "SALE_TOO_LARGE", sale: { id: "01T002", localDate: "2026-11-20", quantityE8: 30_000_000 } });
    expect((await call({ method: "DELETE", path: "/api/investments/transactions/01T001", query: { version: "1" }, sub: null })).status).toBe(401);
  });
});
