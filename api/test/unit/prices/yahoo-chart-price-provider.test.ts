import { afterEach, describe, expect, it, vi } from "vitest";
import { AppLogger } from "../../../src/logger";
import { PriceError } from "../../../src/prices/market-price-provider";
import { YahooChartPriceProvider } from "../../../src/prices/yahoo-chart-price-provider";

// 007 T016: the Yahoo Finance chart API on mocked responses (S1.3, S1.4; research R6).
const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });
const meta = { currency: "USD", symbol: "VT", regularMarketPrice: 155.12, regularMarketTime: 1_796_158_800, instrumentType: "ETF", longName: "Vanguard Total World Stock Index Fund ETF", shortName: "Vanguard Total World" };
const ok = (m: Record<string, unknown> = meta) => new Response(JSON.stringify({ chart: { result: [{ meta: m }], error: null } }), { status: 200 });

function provider(fetchImpl: (url: string, init?: RequestInit) => Promise<Response>) {
  const fetchMock = vi.fn(fetchImpl);
  return { fetchMock, p: new YahooChartPriceProvider({ fetch: fetchMock as unknown as typeof fetch, logger: silent }) };
}

async function code(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (e) {
    expect(e).toBeInstanceOf(PriceError);
    return (e as PriceError).code;
  }
  throw new Error("expected a PriceError");
}

afterEach(() => vi.useRealTimers());

describe("YahooChartPriceProvider", () => {
  it("asks the chart endpoint for the encoded symbol with a browser User-Agent", async () => {
    const { p, fetchMock } = provider(async () => ok());
    await p.quote("^GSPC");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://query1.finance.yahoo.com/v8/finance/chart/%5EGSPC?range=1d&interval=1d");
    expect(new Headers(init!.headers).get("User-Agent")).toBe("Mozilla/5.0");
    expect(init!.signal).toBeInstanceOf(AbortSignal);
  });

  it("a 200 gives price, currency, market time, instrument type, and name", async () => {
    const { p } = provider(async () => ok());
    expect(await p.quote("VT")).toEqual({ symbol: "VT", price: 155.12, currency: "USD", marketTime: new Date(1_796_158_800_000).toISOString(), instrumentType: "ETF", name: "Vanguard Total World Stock Index Fund ETF" });
    const { p: short } = provider(async () => ok({ ...meta, longName: undefined }));
    expect((await short.quote("VT")).name).toBe("Vanguard Total World");
  });

  it("404 is NOT_FOUND", async () => {
    const { p } = provider(async () => new Response(JSON.stringify({ chart: { result: null, error: { code: "Not Found" } } }), { status: 404 }));
    expect(await code(p.quote("ZZZQXQ"))).toBe("NOT_FOUND");
  });

  it("a 200 whose result has no regularMarketPrice (Yahoo's answer for VTX) is NOT_FOUND", async () => {
    const vtx = { currency: null, symbol: "VTX", instrumentType: "ECNQUOTE", regularMarketTime: null };
    expect(await code(provider(async () => ok(vtx)).p.quote("VTX"))).toBe("NOT_FOUND");
    expect(await code(provider(async () => ok({ ...meta, regularMarketPrice: undefined })).p.quote("VT"))).toBe("NOT_FOUND");
  });

  it("429, 5xx, a network error, and a body with no result or not JSON are UNAVAILABLE", async () => {
    for (const status of [429, 500, 503]) {
      const { p } = provider(async () => new Response("busy", { status }));
      expect(await code(p.quote("VT")), String(status)).toBe("UNAVAILABLE");
    }
    expect(await code(provider(async () => { throw new TypeError("fetch failed"); }).p.quote("VT"))).toBe("UNAVAILABLE");
    expect(await code(provider(async () => new Response(JSON.stringify({ chart: { result: [] } }), { status: 200 })).p.quote("VT"))).toBe("UNAVAILABLE");
    expect(await code(provider(async () => new Response("not json", { status: 200 })).p.quote("VT"))).toBe("UNAVAILABLE");
  });

  it("aborts after 4 seconds and answers UNAVAILABLE", async () => {
    vi.useFakeTimers();
    const { p } = provider((_url, init) => new Promise((_resolve, reject) => init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason))));
    let settled: string | undefined;
    const pending = code(p.quote("VT")).then((c) => (settled = c));
    await vi.advanceTimersByTimeAsync(3_999);
    expect(settled).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(settled).toBe("UNAVAILABLE");
  });
});
