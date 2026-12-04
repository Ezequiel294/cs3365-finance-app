import { beforeEach, describe, expect, it } from "vitest";
import { AppLogger } from "../../../src/logger";
import { PriceError } from "../../../src/prices/market-price-provider";
import { PriceClient } from "../../../src/prices/price-client";
import { FakePriceStore, FakeProvider } from "../../helpers/fake-prices";

// 007 T017: one ticker's quote, from the shared cache or the provider (S1.3, S1.4; research R6,
// R7; data-model.md Price).
const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });
const NOW = new Date("2026-12-01T22:00:00.000Z");
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
let store: FakePriceStore;
let provider: FakeProvider;
let client: PriceClient;

beforeEach(() => {
  store = new FakePriceStore();
  provider = new FakeProvider();
  client = new PriceClient({ store, provider, clock: { now: () => new Date(NOW), today: () => "2026-12-01" }, logger: silent });
});

async function code(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(PriceError);
    return (e as PriceError).code;
  }
  throw new Error("expected a PriceError");
}

describe("PriceClient.quote", () => {
  it("uses a cached price under 15 minutes old without a call", async () => {
    store.seed({ ticker: "VT", priceMicros: 155_120_000, nativePrice: "155.12", nativeCurrency: "USD", instrumentType: "ETF", name: "Vanguard", provider: "yahoo", marketTime: ago(60), retrievedAt: ago(14), lastAttemptAt: ago(14) });
    expect(await client.quote("VT")).toEqual({ symbol: "VT", name: "Vanguard", instrumentType: "ETF", assetClass: "SECURITY", currency: "USD", priceMicros: 155_120_000, marketTime: ago(60), stale: false, staleAgeMinutes: null });
    expect(provider.calls).toEqual([]);
  });

  it("refreshes an older price, puts the whole item, and computes priceMicros as Math.round(price × 10⁶)", async () => {
    store.seed({ ticker: "VT", priceMicros: 1, nativePrice: "0.000001", nativeCurrency: "USD", instrumentType: "ETF", name: "old", provider: "yahoo", marketTime: ago(100), retrievedAt: ago(16), lastAttemptAt: ago(16) });
    provider.set("VT", { price: 0.123456789, name: "Vanguard" });
    const q = await client.quote("VT");
    expect(provider.calls).toEqual(["VT"]);
    expect(q.priceMicros).toBe(123_457);
    expect(store.items.get("VT")).toEqual({ ticker: "VT", priceMicros: 123_457, nativePrice: "0.123456789", nativeCurrency: "USD", instrumentType: "ETF", name: "Vanguard", provider: "yahoo", marketTime: "2026-12-01T21:00:00.000Z", retrievedAt: NOW.toISOString(), lastAttemptAt: NOW.toISOString() });
  });

  it("sets the asset class CRYPTO for CRYPTOCURRENCY and SECURITY otherwise", async () => {
    provider.set("BTC-USD", { instrumentType: "CRYPTOCURRENCY", price: 98_000 });
    provider.set("VFIAX", { instrumentType: "MUTUALFUND" });
    expect((await client.quote("BTC-USD")).assetClass).toBe("CRYPTO");
    expect((await client.quote("VFIAX")).assetClass).toBe("SECURITY");
  });

  it("converts a CAD quote with USDCAD=X, cached as its own item", async () => {
    provider.set("SHOP.TO", { currency: "CAD", price: 100, instrumentType: "EQUITY" });
    provider.set("USDCAD=X", { currency: "CAD", price: 1.25, instrumentType: "CURRENCY" });
    const q = await client.quote("SHOP.TO");
    expect(q).toMatchObject({ currency: "CAD", priceMicros: 80_000_000 });
    expect(store.items.get("SHOP.TO")).toMatchObject({ priceMicros: 80_000_000, nativePrice: "100", nativeCurrency: "CAD", fxRate: "1.25" });
    expect(store.items.get("USDCAD=X")).toMatchObject({ ticker: "USDCAD=X", nativePrice: "1.25", nativeCurrency: "CAD" });
    provider.set("RY.TO", { currency: "CAD", price: 150 });
    expect((await client.quote("RY.TO")).priceMicros).toBe(120_000_000);
    expect(provider.calls).toEqual(["SHOP.TO", "USDCAD=X", "RY.TO"]);
  });

  it("divides a GBp quote by 100 before converting with USDGBP=X", async () => {
    provider.set("VWRA.L", { currency: "GBp", price: 7_500 });
    provider.set("USDGBP=X", { currency: "GBP", price: 0.75 });
    expect((await client.quote("VWRA.L")).priceMicros).toBe(100_000_000);
    expect(provider.calls).toEqual(["VWRA.L", "USDGBP=X"]);
  });

  it("gives UNSUPPORTED_CURRENCY when the currency has no pair", async () => {
    provider.set("ABC.XX", { currency: "XYZ", price: 10 });
    provider.set("USDXYZ=X", "NOT_FOUND");
    expect(await code(client.quote("ABC.XX"))).toBe("UNSUPPORTED_CURRENCY");
  });

  it("asks a NOT_FOUND ticker again at most once an hour", async () => {
    provider.set("VTX", "NOT_FOUND");
    expect(await code(client.quote("VTX"))).toBe("NOT_FOUND");
    expect(store.items.get("VTX")).toMatchObject({ ticker: "VTX", lastError: "NOT_FOUND", lastAttemptAt: NOW.toISOString() });
    expect(await code(client.quote("VTX"))).toBe("NOT_FOUND");
    expect(provider.calls).toEqual(["VTX"]);
    store.seed({ ticker: "VTX", lastError: "NOT_FOUND", lastAttemptAt: ago(61) });
    expect(await code(client.quote("VTX"))).toBe("NOT_FOUND");
    expect(provider.calls).toEqual(["VTX", "VTX"]);
  });

  it("passes UNAVAILABLE through without overwriting a stored price", async () => {
    store.seed({ ticker: "VT", priceMicros: 155_120_000, nativePrice: "155.12", nativeCurrency: "USD", instrumentType: "ETF", name: "Vanguard", provider: "yahoo", marketTime: ago(100), retrievedAt: ago(30), lastAttemptAt: ago(30) });
    provider.set("VT", "UNAVAILABLE");
    expect(await code(client.quote("VT"))).toBe("UNAVAILABLE");
    expect(store.items.get("VT")).toMatchObject({ priceMicros: 155_120_000 });
  });
});

// 007 T092: the form's lookup and its exchange rate share the valuation's claim and pause
// (FR-020, SC-004; research R7).
describe("PriceClient.quote claims its refresh (T092)", () => {
  it("two concurrent lookups of one ticker retrieve it once, and both get the price", async () => {
    provider.set("VT", { price: 155.12 });
    provider.gate = () => new Promise((r) => setTimeout(r, 20));
    const [a, b] = await Promise.all([client.quote("VT"), client.quote("VT")]);
    expect(provider.calls).toEqual(["VT"]);
    expect(a.priceMicros).toBe(155_120_000);
    expect(b.priceMicros).toBe(155_120_000);
  });

  it("two concurrent lookups of a CAD ticker retrieve it and its USDCAD=X pair once each", async () => {
    provider.set("SHOP.TO", { currency: "CAD", price: 100, instrumentType: "EQUITY" });
    provider.set("USDCAD=X", { currency: "CAD", price: 1.25, instrumentType: "CURRENCY" });
    provider.gate = () => new Promise((r) => setTimeout(r, 20));
    await Promise.all([client.quote("SHOP.TO"), client.quote("SHOP.TO")]);
    expect(provider.calls.filter((c) => c === "SHOP.TO")).toHaveLength(1);
    expect(provider.calls.filter((c) => c === "USDCAD=X")).toHaveLength(1);
  });

  it("a lost claim uses the stored price without asking", async () => {
    store.seed({ ticker: "VT", priceMicros: 150_000_000, nativePrice: "150", nativeCurrency: "USD", instrumentType: "ETF", provider: "yahoo", marketTime: ago(60), retrievedAt: ago(16), lastAttemptAt: ago(16) });
    store.claimAnswer = () => false;
    expect((await client.quote("VT")).priceMicros).toBe(150_000_000);
    expect(provider.calls).toEqual([]);
  });

  it("within 2 minutes of an UNAVAILABLE failure it does not ask again: the stored price, or UNAVAILABLE", async () => {
    store.seed({ ticker: "VXUS", lastError: "UNAVAILABLE", lastAttemptAt: ago(1) });
    expect(await code(client.quote("VXUS"))).toBe("UNAVAILABLE");
    store.seed({ ticker: "VT", priceMicros: 150_000_000, nativePrice: "150", nativeCurrency: "USD", instrumentType: "ETF", provider: "yahoo", marketTime: ago(60), retrievedAt: ago(30), lastAttemptAt: ago(1), lastError: "UNAVAILABLE" });
    expect((await client.quote("VT")).priceMicros).toBe(150_000_000);
    expect(provider.calls).toEqual([]);
  });
});

// 007 T094 (analyze 2026-12-04 finding I1): the quote says when its price is over 15 minutes
// old, and how old, as HoldingValue does (FR-015, FR-017, SC-003; data-model.md Quote).
describe("PriceClient.quote marks a stale price with its age (T094)", () => {
  const seed = (retrieved: number, extra: Record<string, unknown> = {}) =>
    store.seed({ ticker: "VT", priceMicros: 150_000_000, nativePrice: "150", nativeCurrency: "USD", instrumentType: "ETF", provider: "yahoo", marketTime: ago(retrieved + 60), retrievedAt: ago(retrieved), lastAttemptAt: ago(retrieved), ...extra });

  it("a refreshed price is fresh and keeps its market time", async () => {
    provider.set("VT", { price: 155.12 });
    expect(await client.quote("VT")).toMatchObject({ marketTime: "2026-12-01T21:00:00.000Z", stale: false, staleAgeMinutes: null });
  });

  it("a lost claim returns the stored price as stale, with its age in minutes", async () => {
    seed(180);
    store.claimAnswer = () => false;
    expect(await client.quote("VT")).toMatchObject({ priceMicros: 150_000_000, marketTime: ago(240), stale: true, staleAgeMinutes: 180 });
    expect(provider.calls).toEqual([]);
  });

  it("within the 2-minute pause after an outage, the stored price is stale, with its age", async () => {
    seed(20, { lastAttemptAt: ago(1), lastError: "UNAVAILABLE" });
    expect(await client.quote("VT")).toMatchObject({ stale: true, staleAgeMinutes: 20 });
    expect(provider.calls).toEqual([]);
  });
});
