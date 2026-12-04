import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppLogger } from "../../../src/logger";
import { PriceClient } from "../../../src/prices/price-client";
import { FakePriceStore, FakeProvider } from "../../helpers/fake-prices";

// 007 T040: the prices of a valuation, refreshed with a claim, a budget, and pauses
// (S2.3–S2.7, FR-016–FR-021, SC-003–SC-005; research R7; data-model.md Price).
const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });
const NOW = new Date("2026-12-01T22:00:00.000Z");
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
let store: FakePriceStore;
let provider: FakeProvider;
let client: PriceClient;
const priced = (ticker: string, retrievedMinutesAgo: number, extra: Record<string, unknown> = {}) => ({ ticker, priceMicros: 100_000_000, nativePrice: "100", nativeCurrency: "USD", instrumentType: "ETF", name: ticker, provider: "yahoo", marketTime: ago(retrievedMinutesAgo + 5), retrievedAt: ago(retrievedMinutesAgo), lastAttemptAt: ago(retrievedMinutesAgo), ...extra });

beforeEach(() => {
  store = new FakePriceStore();
  provider = new FakeProvider();
  client = new PriceClient({ store, provider, clock: { now: () => new Date(NOW), today: () => "2026-12-01" }, logger: silent });
});
afterEach(() => vi.useRealTimers());

describe("PriceClient.prices", () => {
  it("reads every PRICE# item in one BatchGet and uses a price under 15 minutes old as is", async () => {
    store.seed(priced("VT", 10));
    store.seed(priced("BTC-USD", 1));
    const prices = await client.prices(["VT", "BTC-USD"]);
    expect(store.batches).toEqual([["VT", "BTC-USD"]]);
    expect(provider.calls).toEqual([]);
    expect(prices.get("VT")).toMatchObject({ priceMicros: 100_000_000 });
  });

  it("refreshes a price older than 15 minutes, claiming it first, and puts the result", async () => {
    store.seed(priced("VT", 16));
    provider.set("VT", { price: 155.12 });
    const prices = await client.prices(["VT"]);
    expect(store.claims).toEqual(["VT"]);
    expect(provider.calls).toEqual(["VT"]);
    expect(prices.get("VT")).toMatchObject({ priceMicros: 155_120_000, retrievedAt: NOW.toISOString() });
    expect(store.items.get("VT")).toMatchObject({ priceMicros: 155_120_000 });
  });

  it("refreshes a missing price", async () => {
    provider.set("VT", { price: 1 });
    expect((await client.prices(["VT"])).get("VT")).toMatchObject({ priceMicros: 1_000_000 });
  });

  it("refreshes at most 4 at a time", async () => {
    const tickers = ["A", "B", "C", "D", "E", "F"];
    for (const t of tickers) {
      store.seed(priced(t, 30));
      provider.set(t, { price: 2 });
    }
    provider.gate = () => new Promise((r) => setTimeout(r, 5));
    await client.prices(tickers);
    expect(provider.calls.sort()).toEqual(tickers);
    expect(provider.maxInFlight).toBe(4);
  });

  it("uses the stored price when another request holds the claim", async () => {
    store.seed(priced("VT", 30));
    store.claimAnswer = () => false;
    const prices = await client.prices(["VT"]);
    expect(provider.calls).toEqual([]);
    expect(prices.get("VT")).toMatchObject({ priceMicros: 100_000_000, retrievedAt: ago(30) });
  });

  it("stops refreshing at the 7-second budget; the rest keep their stored price", async () => {
    vi.useFakeTimers();
    const tickers = ["A", "B", "C", "D", "E", "F"];
    for (const t of tickers) store.seed(priced(t, 30));
    provider.gate = () => new Promise(() => {});
    let done = false;
    const pending = client.prices(tickers).then((p) => {
      done = true;
      return p;
    });
    await vi.advanceTimersByTimeAsync(6_999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const prices = await pending;
    expect(provider.calls).toHaveLength(4);
    for (const t of tickers) expect(prices.get(t)).toMatchObject({ priceMicros: 100_000_000, retrievedAt: ago(30) });
  });

  it("does not ask again within 2 minutes of an UNAVAILABLE failure", async () => {
    store.seed(priced("VT", 30, { lastError: "UNAVAILABLE", lastAttemptAt: ago(1) }));
    await client.prices(["VT"]);
    expect(provider.calls).toEqual([]);
    store.seed(priced("VT", 30, { lastError: "UNAVAILABLE", lastAttemptAt: ago(3) }));
    provider.set("VT", { price: 3 });
    await client.prices(["VT"]);
    expect(provider.calls).toEqual(["VT"]);
  });

  it("asks a NOT_FOUND ticker at most once an hour", async () => {
    store.seed({ ticker: "VTX", lastError: "NOT_FOUND", lastAttemptAt: ago(59) });
    await client.prices(["VTX"]);
    expect(provider.calls).toEqual([]);
    store.seed({ ticker: "VTX", lastError: "NOT_FOUND", lastAttemptAt: ago(61) });
    provider.set("VTX", "NOT_FOUND");
    const prices = await client.prices(["VTX"]);
    expect(provider.calls).toEqual(["VTX"]);
    expect(prices.get("VTX")).toMatchObject({ lastError: "NOT_FOUND" });
    expect(prices.get("VTX")?.priceMicros).toBeUndefined();
  });

  it("keeps the last price on a failure and sets only lastError, lastAttemptAt, and ttl", async () => {
    store.seed(priced("VT", 30));
    provider.set("VT", "UNAVAILABLE");
    const prices = await client.prices(["VT"]);
    expect(store.failures).toEqual([{ ticker: "VT", code: "UNAVAILABLE", at: NOW.toISOString() }]);
    expect(store.puts).toEqual([]);
    expect(prices.get("VT")).toMatchObject({ priceMicros: 100_000_000, retrievedAt: ago(30), lastError: "UNAVAILABLE" });
    expect(store.items.get("VT")).toMatchObject({ priceMicros: 100_000_000, lastError: "UNAVAILABLE", lastAttemptAt: NOW.toISOString(), ttl: Math.floor(NOW.getTime() / 1000) + 30 * 86_400 });
  });

  it("treats a price retrieved more than 30 days ago as missing", async () => {
    store.seed(priced("VT", 30 * 24 * 60 + 1));
    provider.set("VT", "UNAVAILABLE");
    const prices = await client.prices(["VT"]);
    expect(prices.get("VT")?.priceMicros).toBeUndefined();
    expect(prices.get("VT")).toMatchObject({ lastError: "UNAVAILABLE" });
  });

  it("asks once for two users' reads within 15 minutes (SC-004)", async () => {
    provider.set("VT", { price: 9 });
    await client.prices(["VT"]);
    const other = new PriceClient({ store, provider, clock: { now: () => new Date(NOW.getTime() + 10 * 60_000), today: () => "2026-12-01" }, logger: silent });
    await other.prices(["VT"]);
    expect(provider.calls).toEqual(["VT"]);
  });
});
