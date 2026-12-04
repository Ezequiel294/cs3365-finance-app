import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/handlers/api";
import { AppLogger } from "../../src/logger";
import { PriceClient } from "../../src/prices/price-client";
import { InvestmentService } from "../../src/services/investment-service";
import { ValuationService } from "../../src/services/valuation-service";
import { httpEvent, lambdaContext, parseBody } from "../helpers/events";
import { broker, FakeInvestmentDb } from "../helpers/fake-investments";
import { FakePriceStore, FakeProvider } from "../helpers/fake-prices";
import { TestFactory } from "../helpers/test-factory";

// 007 T018: /api/portfolio/quote and the first /api/portfolio/valuation (contracts/api.md "Routes").
const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });
const clock = { now: () => new Date("2026-12-01T22:00:00Z"), today: () => "2026-12-01" };
let db: FakeInvestmentDb;
let prices: FakePriceStore;
let provider: FakeProvider;
let n = 0;

function services() {
  const priceClient = new PriceClient({ store: prices, provider, clock, logger: silent });
  const valuationService = new ValuationService({ holdings: db, brokers: db, prices: priceClient, investments: db, clock });
  const investmentService = new InvestmentService({ brokers: db, investments: db, holdings: db, writer: db, clock, newId: () => `01T${String(++n).padStart(3, "0")}` });
  return { priceClient, valuationService, investmentService };
}

async function call(options: Parameters<typeof httpEvent>[0]) {
  const app = createApp(new TestFactory(services()), silent);
  const result = await app.resolve(httpEvent(options), lambdaContext);
  return { status: result.statusCode, body: parseBody(result) as any };
}

beforeEach(() => {
  n = 0;
  db = new FakeInvestmentDb();
  prices = new FakePriceStore();
  provider = new FakeProvider();
  db.seedBroker("user-1", broker("b1", "Hapi"));
});

describe("GET /api/portfolio/quote", () => {
  it("200 with the quote", async () => {
    provider.set("VT", { price: 155.12, name: "Vanguard Total World", instrumentType: "ETF" });
    const r = await call({ method: "GET", path: "/api/portfolio/quote", query: { ticker: " vt " } });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ symbol: "VT", name: "Vanguard Total World", instrumentType: "ETF", assetClass: "SECURITY", currency: "USD", priceMicros: 155_120_000, marketTime: "2026-12-01T21:00:00.000Z", stale: false, staleAgeMinutes: null });
  });

  it("400 without a ticker", async () => {
    const r = await call({ method: "GET", path: "/api/portfolio/quote" });
    expect(r.status).toBe(400);
    expect(r.body.fields).toHaveProperty("ticker");
  });

  it("404 'No instrument {ticker} on Yahoo Finance'", async () => {
    provider.set("VTX", "NOT_FOUND");
    const r = await call({ method: "GET", path: "/api/portfolio/quote", query: { ticker: "VTX" } });
    expect(r.status).toBe(404);
    expect(r.body.message).toBe("No instrument VTX on Yahoo Finance");
  });

  it("503 when the price source is unavailable", async () => {
    provider.set("VT", "UNAVAILABLE");
    expect((await call({ method: "GET", path: "/api/portfolio/quote", query: { ticker: "VT" } })).status).toBe(503);
  });

  it("401 without the user's token", async () => {
    expect((await call({ method: "GET", path: "/api/portfolio/quote", query: { ticker: "VT" }, sub: null })).status).toBe(401);
  });
});

describe("GET /api/portfolio/valuation (US1: units, cost, and cash)", () => {
  it("returns each holding with units above zero, its broker, and cost, and each broker's cash", async () => {
    provider.set("VT", { price: 155 });
    await call({ method: "POST", path: "/api/investments/transactions", body: { type: "BUY", brokerId: "b1", localDate: "2026-11-02", ticker: "VT", assetClass: "SECURITY", quantityE8: 65_330_000, grossCents: 10_122 } });
    await call({ method: "POST", path: "/api/investments/transactions", body: { type: "BUY", brokerId: "b1", localDate: "2026-11-02", ticker: "BTC-USD", assetClass: "CRYPTO", quantityE8: 271_234, grossCents: 20_000 } });
    await call({ method: "POST", path: "/api/investments/transactions", body: { type: "SELL", brokerId: "b1", localDate: "2026-11-03", ticker: "BTC-USD", quantityE8: 271_234, grossCents: 21_000 } });
    const r = await call({ method: "GET", path: "/api/portfolio/valuation" });
    expect(r.status).toBe(200);
    expect(r.body.holdings).toHaveLength(1);
    expect(r.body.holdings[0]).toMatchObject({ brokerName: "Hapi", holding: { ticker: "VT", quantityE8: 65_330_000, costBasisCents: 10_122 } });
    expect(r.body.cash).toEqual([{ brokerId: "b1", brokerName: "Hapi", balanceCents: -10_122 - 20_000 + 21_000 }]);
    expect(r.body.totalCostBasisCents).toBe(10_122);
  });

  it("401 without the user's token, and another user sees nothing", async () => {
    expect((await call({ method: "GET", path: "/api/portfolio/valuation", sub: null })).status).toBe(401);
    await call({ method: "POST", path: "/api/investments/transactions", body: { type: "BUY", brokerId: "b1", localDate: "2026-11-02", ticker: "VT", assetClass: "SECURITY", quantityE8: 1, grossCents: 1 } });
    const other = await call({ method: "GET", path: "/api/portfolio/valuation", sub: "user-2" });
    expect(other.body.holdings).toEqual([]);
    expect(other.body.cash).toEqual([]);
  });
});

// 007 T043: the full Valuation, and never a failure because the price source is down (FR-021).
describe("GET /api/portfolio/valuation (US2: prices)", () => {
  const buy = { type: "BUY", brokerId: "b1", localDate: "2026-11-02", ticker: "VT", assetClass: "SECURITY", quantityE8: 100_000_000, grossCents: 10_000 };

  it("answers the full Valuation with each price and its market time", async () => {
    await call({ method: "POST", path: "/api/investments/transactions", body: buy });
    provider.set("VT", { price: 150, marketTime: "2026-12-01T21:00:00.000Z" });
    const r = await call({ method: "GET", path: "/api/portfolio/valuation" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ totalValueCents: 15_000, totalCostBasisCents: 10_000, unrealizedGainCents: 5_000, gainBps: 5_000, priceTime: "2026-12-01T21:00:00.000Z", unpriced: [] });
    expect(r.body.holdings[0]).toMatchObject({ marketValueCents: 15_000, stale: false, price: { priceMicros: 150_000_000, marketTime: "2026-12-01T21:00:00.000Z" } });
  });

  it("answers 200 with the holding unpriced when the price source is down", async () => {
    await call({ method: "POST", path: "/api/investments/transactions", body: buy });
    provider.set("VT", "UNAVAILABLE");
    const r = await call({ method: "GET", path: "/api/portfolio/valuation" });
    expect(r.status).toBe(200);
    expect(r.body.unpriced).toEqual([{ ticker: "VT", brokerId: "b1", reason: "UNAVAILABLE" }]);
    expect(r.body.totalValueCents).toBe(0);
  });
});

// 007 T076: GET /api/portfolio/liquidation (contracts/api.md "Routes"; research R7).
describe("GET /api/portfolio/liquidation", () => {
  const buy = { type: "BUY", brokerId: "b1", localDate: "2026-11-02", ticker: "VT", assetClass: "SECURITY", quantityE8: 100_000_000, grossCents: 10_000 };

  it("200 with the selling estimate from the stored prices, without asking the price source", async () => {
    await call({ method: "POST", path: "/api/investments/transactions", body: buy });
    provider.set("VT", { price: 150, marketTime: "2026-12-01T21:00:00.000Z" });
    await call({ method: "GET", path: "/api/portfolio/valuation" });
    const asked = provider.calls.length;
    const r = await call({ method: "GET", path: "/api/portfolio/liquidation" });
    expect(r.status).toBe(200);
    expect(provider.calls.length).toBe(asked);
    expect(r.body).toMatchObject({ totalCents: 5_000, priceTime: "2026-12-01T21:00:00.000Z", unpriced: [] });
    expect(r.body.brokers[0]).toMatchObject({ brokerId: "b1", brokerName: "Hapi", cashCents: -10_000, grossCents: 5_000, netToBankCents: 5_000, negativeCash: true });
  });

  it("401 without a user", async () => {
    expect((await call({ method: "GET", path: "/api/portfolio/liquidation", sub: null })).status).toBe(401);
  });
});
