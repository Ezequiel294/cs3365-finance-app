import type { FeeSchedule, Holding } from "@shared/types";
import { beforeEach, describe, expect, it } from "vitest";
import { AppLogger } from "../../src/logger";
import { PriceClient } from "../../src/prices/price-client";
import { ValuationService } from "../../src/services/valuation-service";
import { broker, FakeInvestmentDb } from "../helpers/fake-investments";
import { FakePriceStore, FakeProvider } from "../helpers/fake-prices";

// 007 T075: the selling estimate (S5.1–S5.7, FR-033–FR-036, SC-005–SC-007; research R7, R8;
// data-model.md BrokerExit, HoldingExit, Liquidation).
const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });
const NOW = new Date("2026-12-01T22:00:00.000Z");
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
const clock = { now: () => new Date(NOW), today: () => "2026-12-01" };
const HAPI: FeeSchedule = {
  deposit: { flatCents: 0, percentBps: 155 },
  withdrawal: { flatCents: 2_500, percentBps: 0 },
  buy: { security: { flatCents: 15, percentBps: 0 }, crypto: { flatCents: 0, percentBps: 100 } },
  sell: { security: { flatCents: 15, percentBps: 0 }, crypto: { flatCents: 0, percentBps: 100 } },
};
const ZERO = { flatCents: 0, percentBps: 0 };
const TEST: FeeSchedule = { deposit: ZERO, withdrawal: { flatCents: 500, percentBps: 0 }, buy: { security: ZERO, crypto: ZERO }, sell: { security: ZERO, crypto: ZERO } };
let db: FakeInvestmentDb;
let store: FakePriceStore;
let provider: FakeProvider;
let svc: ValuationService;

function hold(brokerId: string, ticker: string, quantityE8: number, costBasisCents: number, over: Partial<Holding> = {}) {
  db.holdings.set(`u1|${brokerId}|${ticker}`, { brokerId, ticker, assetClass: "SECURITY", quantityE8, costBasisCents, realizedGainCents: 0, version: 1, ...over });
}
const price = (ticker: string, priceMicros: number, retrievedMinutesAgo = 1, marketMinutesAgo = 10) =>
  store.seed({ ticker, priceMicros, nativePrice: String(priceMicros / 1e6), nativeCurrency: "USD", instrumentType: "ETF", name: `${ticker} name`, provider: "yahoo", marketTime: ago(marketMinutesAgo), retrievedAt: ago(retrievedMinutesAgo), lastAttemptAt: ago(retrievedMinutesAgo) });

beforeEach(() => {
  db = new FakeInvestmentDb();
  db.seedBroker("u1", broker("b1", "Hapi", HAPI));
  store = new FakePriceStore();
  provider = new FakeProvider();
  svc = new ValuationService({ holdings: db, brokers: db, prices: new PriceClient({ store, provider, clock, logger: silent }), investments: db, clock });
});

describe("ValuationService.liquidation", () => {
  it("per broker: each holding's value less its sell fee, plus cash, less the withdrawal fee once; every deduction explained", async () => {
    hold("b1", "VT", 100_000_000, 12_000);
    hold("b1", "BTC-USD", 50_000_000, 4_000_000, { assetClass: "CRYPTO" });
    db.cash.set("u1|b1", 30_000);
    price("VT", 150_000_000);
    price("BTC-USD", 100_000_000_000);
    const l = await svc.liquidation("u1");
    expect(l.brokers).toHaveLength(1);
    const b = l.brokers[0];
    const btc = b.holdings.find((h) => h.ticker === "BTC-USD")!;
    const vt = b.holdings.find((h) => h.ticker === "VT")!;
    expect(vt).toEqual({ ticker: "VT", marketValueCents: 15_000, sellFeeCents: 15, sellFeeExplained: "Hapi sell fee, stocks and ETFs: $0.15 flat", netCents: 14_985, unrealizedGainCents: 3_000 });
    expect(btc).toEqual({ ticker: "BTC-USD", marketValueCents: 5_000_000, sellFeeCents: 50_000, sellFeeExplained: "Hapi sell fee, crypto: 1% of $50,000.00 = $500.00", netCents: 4_950_000, unrealizedGainCents: 1_000_000 });
    expect(b).toMatchObject({ brokerId: "b1", brokerName: "Hapi", cashCents: 30_000, grossCents: 5_045_000, sellFeesCents: 50_015, proceedsCents: 4_994_985, withdrawalFeeCents: 2_500, withdrawalFeeExplained: "Hapi withdrawal fee: $25.00 flat", netToBankCents: 4_992_485, negativeCash: false });
    expect(b.grossCents).toBe(b.netToBankCents + b.sellFeesCents + b.withdrawalFeeCents);
    expect(l.totalCents).toBe(4_992_485);
  });

  it("charges no withdrawal fee when the proceeds are zero or less, and flags negative cash", async () => {
    db.seedBroker("u1", broker("b2", "Test", TEST));
    hold("b2", "VT", 50_000_000, 15_000);
    db.cash.set("u1|b2", -15_000);
    price("VT", 150_000_000);
    const b = (await svc.liquidation("u1")).brokers.find((x) => x.brokerId === "b2")!;
    expect(b).toMatchObject({ cashCents: -15_000, grossCents: -7_500, sellFeesCents: 0, proceedsCents: -7_500, withdrawalFeeCents: 0, netToBankCents: -7_500, negativeCash: true });
    expect(b.grossCents).toBe(b.netToBankCents + b.sellFeesCents + b.withdrawalFeeCents);
  });

  it("leaves unpriced holdings out and lists them; priceTime is the oldest market time; totalCents is the sum", async () => {
    db.seedBroker("u1", broker("b2", "Test", TEST));
    hold("b1", "VT", 100_000_000, 12_000);
    hold("b2", "VXUS", 100_000_000, 5_000);
    hold("b2", "NOPE", 100_000_000, 9_999);
    db.cash.set("u1|b2", 1_000);
    price("VT", 150_000_000, 1, 30);
    price("VXUS", 60_000_000, 1, 5);
    const l = await svc.liquidation("u1");
    expect(l.unpriced).toEqual([{ ticker: "NOPE", brokerId: "b2", reason: "MISSING" }]);
    expect(l.brokers.flatMap((b) => b.holdings.map((h) => h.ticker)).sort()).toEqual(["VT", "VXUS"]);
    expect(l.priceTime).toBe(ago(30));
    expect(l.totalCents).toBe(l.brokers.reduce((s, b) => s + b.netToBankCents, 0));
    expect(l.brokers.find((b) => b.brokerId === "b2")!.netToBankCents).toBe(6_000 + 1_000 - 500);
  });

  it("reads stored prices only: it never calls the price provider, even for a stale price", async () => {
    hold("b1", "VT", 100_000_000, 12_000);
    price("VT", 150_000_000, 60);
    provider.set("VT", { price: 999 });
    const l = await svc.liquidation("u1");
    expect(provider.calls).toEqual([]);
    expect(l.brokers[0].holdings[0].marketValueCents).toBe(15_000);
  });

  it("computes the estimate of 100 holdings at three brokers well under 1 second (SC-006)", async () => {
    db.seedBroker("u1", broker("b2", "Test", TEST));
    db.seedBroker("u1", broker("b3", "Third", HAPI));
    for (let i = 0; i < 100; i++) {
      hold(`b${(i % 3) + 1}`, `T${i}`, 123_456_789, 10_000, { assetClass: i % 2 ? "CRYPTO" : "SECURITY" });
      price(`T${i}`, 87_654_321 + i);
    }
    const start = performance.now();
    const l = await svc.liquidation("u1");
    expect(performance.now() - start).toBeLessThan(250);
    expect(l.brokers.reduce((s, b) => s + b.holdings.length, 0)).toBe(100);
    for (const b of l.brokers) expect(b.grossCents).toBe(b.netToBankCents + b.sellFeesCents + b.withdrawalFeeCents);
  });
});
