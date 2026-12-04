import type { Holding } from "@shared/types";
import { beforeEach, describe, expect, it } from "vitest";
import { AppLogger } from "../../src/logger";
import { PriceClient } from "../../src/prices/price-client";
import { InvestmentService } from "../../src/services/investment-service";
import { ValuationService } from "../../src/services/valuation-service";
import { broker, FakeInvestmentDb } from "../helpers/fake-investments";
import { FakePriceStore, FakeProvider } from "../helpers/fake-prices";

// 007 T042: the valuation at shared prices (S2.1, S2.2, S2.4–S2.6, S2.8, FR-014, FR-015,
// FR-017–FR-019, FR-022, FR-042, SC-003, SC-006; research R8).
const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });
const NOW = new Date("2026-12-01T22:00:00.000Z");
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
const clock = { now: () => new Date(NOW), today: () => "2026-12-01" };
let db: FakeInvestmentDb;
let store: FakePriceStore;
let provider: FakeProvider;
let svc: ValuationService;

function hold(ticker: string, quantityE8: number, costBasisCents: number, over: Partial<Holding> = {}): Holding {
  const h: Holding = { brokerId: "b1", ticker, assetClass: "SECURITY", quantityE8, costBasisCents, realizedGainCents: 0, version: 1, ...over };
  db.holdings.set(`u1|${h.brokerId}|${ticker}`, h);
  return h;
}
const price = (ticker: string, priceMicros: number, retrievedMinutesAgo = 1, marketMinutesAgo = 10, extra: Record<string, unknown> = {}) =>
  store.seed({ ticker, priceMicros, nativePrice: String(priceMicros / 1e6), nativeCurrency: "USD", instrumentType: "ETF", name: `${ticker} name`, provider: "yahoo", marketTime: ago(marketMinutesAgo), retrievedAt: ago(retrievedMinutesAgo), lastAttemptAt: ago(retrievedMinutesAgo), ...extra });

beforeEach(() => {
  db = new FakeInvestmentDb();
  db.seedBroker("u1", broker("b1", "Hapi"));
  store = new FakePriceStore();
  provider = new FakeProvider();
  svc = new ValuationService({ holdings: db, brokers: db, prices: new PriceClient({ store, provider, clock, logger: silent }), investments: db, clock });
});

describe("ValuationService.value", () => {
  it("values half a bitcoin at $100,000 exactly with BigInt: roundHalfEven(quantityE8 × priceMicros ÷ 10¹²)", async () => {
    hold("BTC-USD", 50_000_000, 4_000_000, { assetClass: "CRYPTO" });
    price("BTC-USD", 100_000_000_000);
    const v = await svc.value("u1");
    expect(v.holdings[0]).toMatchObject({ marketValueCents: 5_000_000, unrealizedGainCents: 1_000_000, gainBps: 2_500, shareBps: 10_000 });
    // An asset worth less than a cent is valued exactly, then rounded once (FR-042).
    hold("TINY", 1, 0);
    price("TINY", 4_999_999);
    expect((await svc.value("u1")).holdings.find((h) => h.holding.ticker === "TINY")!.marketValueCents).toBe(0);
  });

  it("gives gain, gainBps (0 at zero cost), shares, and totals of the priced holdings", async () => {
    hold("VT", 100_000_000, 10_000);
    hold("FREE", 100_000_000, 0);
    price("VT", 150_000_000);
    price("FREE", 50_000_000);
    const v = await svc.value("u1");
    const vt = v.holdings.find((h) => h.holding.ticker === "VT")!;
    const free = v.holdings.find((h) => h.holding.ticker === "FREE")!;
    expect(vt).toMatchObject({ marketValueCents: 15_000, unrealizedGainCents: 5_000, gainBps: 5_000, shareBps: 7_500, stale: false, brokerName: "Hapi" });
    expect(free).toMatchObject({ marketValueCents: 5_000, unrealizedGainCents: 5_000, gainBps: 0, shareBps: 2_500 });
    expect(v).toMatchObject({ totalValueCents: 20_000, totalCostBasisCents: 10_000, unrealizedGainCents: 10_000, gainBps: 10_000, unpriced: [] });
    expect(vt.price).toEqual({ priceMicros: 150_000_000, marketTime: ago(10), retrievedAt: ago(1) });
  });

  it("marks a price over 15 minutes old that could not be refreshed stale, with its age", async () => {
    hold("VT", 100_000_000, 10_000);
    price("VT", 150_000_000, 200, 210);
    provider.set("VT", "UNAVAILABLE");
    const vt = (await svc.value("u1")).holdings[0];
    expect(vt).toMatchObject({ stale: true, staleAgeMinutes: 200, marketValueCents: 15_000 });
  });

  it("states the oldest market time among the prices used", async () => {
    hold("VT", 1, 1);
    hold("BND", 1, 1);
    price("VT", 1_000_000, 1, 30);
    price("BND", 1_000_000, 1, 90);
    const v = await svc.value("u1");
    expect(v.priceTime).toBe(ago(90));
    expect(v.holdings.find((h) => h.holding.ticker === "VT")!.priceTime).toBe(ago(30));
  });

  it("leaves a holding with no price, or one over 30 days old, out of every total with its reason", async () => {
    hold("VT", 100_000_000, 10_000);
    hold("VTX", 100_000_000, 1_000);
    hold("OLD", 100_000_000, 500);
    hold("CAD", 100_000_000, 700);
    price("VT", 150_000_000);
    provider.set("VTX", "NOT_FOUND");
    price("OLD", 150_000_000, 30 * 24 * 60 + 5, 30 * 24 * 60 + 10);
    provider.set("OLD", "UNAVAILABLE");
    store.seed({ ticker: "CAD", lastError: "UNSUPPORTED_CURRENCY", lastAttemptAt: ago(1), nativeCurrency: "XYZ" });
    const v = await svc.value("u1");
    expect(v).toMatchObject({ totalValueCents: 15_000, totalCostBasisCents: 10_000, unrealizedGainCents: 5_000 });
    expect(v.unpriced).toEqual([
      { ticker: "CAD", brokerId: "b1", reason: "UNSUPPORTED_CURRENCY", currency: "XYZ" },
      { ticker: "OLD", brokerId: "b1", reason: "UNAVAILABLE" },
      { ticker: "VTX", brokerId: "b1", reason: "NOT_FOUND" },
    ]);
    const vtx = v.holdings.find((h) => h.holding.ticker === "VTX")!;
    expect(vtx).toMatchObject({ price: null, marketValueCents: null, shareBps: null, unpricedReason: "NOT_FOUND" });
    expect(v.holdings.find((h) => h.holding.ticker === "VT")!.shareBps).toBe(10_000);
  });

  it("leaves a holding with zero units out of every row, total, and share", async () => {
    hold("VT", 100_000_000, 10_000);
    hold("SOLD", 0, 0, { realizedGainCents: 500 });
    price("VT", 150_000_000);
    price("SOLD", 1_000_000);
    const v = await svc.value("u1");
    expect(v.holdings.map((h) => h.holding.ticker)).toEqual(["VT"]);
    expect(v.totalValueCents).toBe(15_000);
    expect(v.holdings[0].shareBps).toBe(10_000);
  });

  it("values 100 holdings well under 1 second (SC-006)", async () => {
    for (let i = 0; i < 100; i++) {
      hold(`T${i}`, 123_456_789 + i, 10_000 + i);
      price(`T${i}`, 98_765_432_100 + i);
    }
    const started = performance.now();
    const v = await svc.value("u1");
    expect(performance.now() - started).toBeLessThan(250);
    expect(v.holdings).toHaveLength(100);
    expect(v.holdings.reduce((s, h) => s + h.shareBps!, 0)).toBeGreaterThan(9_990);
  });
});

// 007 T066: each holding's breakdown, from one query of the user's INV# items replayed per
// holding (S4.11, FR-039; research R10; data-model.md HoldingStep).
describe("HoldingValue.trades", () => {
  const HAPI = { deposit: { flatCents: 0, percentBps: 155 }, withdrawal: { flatCents: 2_500, percentBps: 0 }, buy: { security: { flatCents: 15, percentBps: 0 }, crypto: { flatCents: 0, percentBps: 100 } }, sell: { security: { flatCents: 15, percentBps: 0 }, crypto: { flatCents: 0, percentBps: 100 } } };

  it("lists the holding's buys and sells with fees, rules, cost added or removed, and gain, adding up to the stored holding", async () => {
    db.seedBroker("u1", broker("b1", "Hapi", HAPI));
    let n = 0;
    const inv = new InvestmentService({ brokers: db, investments: db, holdings: db, writer: db, clock, newId: () => `01T${++n}` });
    await inv.record("u1", { type: "DEPOSIT", brokerId: "b1", localDate: "2026-11-01", amountCents: 50_000 });
    await inv.record("u1", { type: "BUY", brokerId: "b1", localDate: "2026-11-02", ticker: "VT", assetClass: "SECURITY", quantityE8: 65_330_000, grossCents: 10_122 });
    await inv.record("u1", { type: "BUY", brokerId: "b1", localDate: "2026-11-03", ticker: "VT", assetClass: "SECURITY", quantityE8: 10_000_000, grossCents: 1_600, commissionCents: 50 });
    await inv.record("u1", { type: "SELL", brokerId: "b1", localDate: "2026-11-04", ticker: "VT", quantityE8: 30_000_000, grossCents: 4_800 });
    await inv.record("u1", { type: "BUY", brokerId: "b1", localDate: "2026-11-04", ticker: "BTC-USD", assetClass: "CRYPTO", quantityE8: 271_234, grossCents: 20_000 });
    price("VT", 160_000_000);
    price("BTC-USD", 90_000_000_000);
    const v = await svc.value("u1");
    const vt = v.holdings.find((h) => h.holding.ticker === "VT")!;
    expect(vt.trades.map((t) => [t.type, t.quantityE8, t.grossCents, t.commissionCents, t.commissionSource, t.costChangeCents])).toEqual([
      ["BUY", 65_330_000, 10_122, 15, "rule", 10_137],
      ["BUY", 10_000_000, 1_600, 50, "manual", 1_650],
      ["SELL", 30_000_000, 4_800, 15, "rule", -4_694],
    ]);
    expect(vt.trades[0].feeExplained).toBe("Hapi buy fee, stocks and ETFs: $0.15 flat");
    expect(vt.trades[1].feeExplained).toBeUndefined();
    expect(vt.trades[2]).toMatchObject({ realizedGainCents: 4_800 - 15 - 4_694, feeExplained: "Hapi sell fee, stocks and ETFs: $0.15 flat" });
    expect(vt.trades.reduce((s, t) => s + t.costChangeCents, 0)).toBe(vt.holding.costBasisCents);
    expect(vt.trades.reduce((s, t) => s + (t.realizedGainCents ?? 0), 0)).toBe(vt.holding.realizedGainCents);
    const btc = v.holdings.find((h) => h.holding.ticker === "BTC-USD")!;
    expect(btc.trades).toHaveLength(1);
    expect(btc.trades[0].feeExplained).toBe("Hapi buy fee, crypto: 1% of $200.00 = $2.00");
  });

  it("says a rule fee was suggested from older fees when the schedule has changed since", async () => {
    db.seedBroker("u1", broker("b1", "Hapi", HAPI));
    const inv = new InvestmentService({ brokers: db, investments: db, holdings: db, writer: db, clock, newId: () => "01T1" });
    await inv.record("u1", { type: "BUY", brokerId: "b1", localDate: "2026-11-02", ticker: "BTC-USD", assetClass: "CRYPTO", quantityE8: 271_234, grossCents: 20_000 });
    db.brokers.get("u1|b1")!.fees.buy.crypto = { flatCents: 0, percentBps: 200 };
    price("BTC-USD", 90_000_000_000);
    const btc = (await svc.value("u1")).holdings[0];
    expect(btc.trades[0]).toMatchObject({ commissionCents: 200, feeExplained: "Suggested from Hapi's fees when it was recorded" });
  });
});
