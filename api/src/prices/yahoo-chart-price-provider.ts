import { logger as defaultLogger, type AppLogger } from "../logger";
import { PriceError, type MarketPriceProvider, type ProviderQuote } from "./market-price-provider";

export interface YahooChartPriceProviderDeps {
  fetch?: typeof fetch;
  logger?: AppLogger;
  timeoutMs?: number;
}

const BASE = "https://query1.finance.yahoo.com/v8/finance/chart/";

/**
 * The Yahoo Finance chart API, no key (research R6): one GET per symbol with a browser
 * `User-Agent`, aborted after 4 seconds. It sends only the ticker (research R17), and logs the
 * ticker, the provider, the HTTP status, and the error code, never a price (research R18).
 */
export class YahooChartPriceProvider implements MarketPriceProvider {
  readonly name = "yahoo";
  private readonly fetchImpl: typeof fetch;
  private readonly logger: AppLogger;
  private readonly timeoutMs: number;

  constructor(deps: YahooChartPriceProviderDeps = {}) {
    this.fetchImpl = deps.fetch ?? fetch;
    this.logger = deps.logger ?? defaultLogger;
    this.timeoutMs = deps.timeoutMs ?? 4_000;
  }

  async quote(symbol: string): Promise<ProviderQuote> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(Object.assign(new Error("Yahoo did not answer in time"), { name: "TimeoutError" })), this.timeoutMs);
    let status = 0;
    try {
      const res = await this.fetchImpl(`${BASE}${encodeURIComponent(symbol)}?range=1d&interval=1d`, { headers: { "User-Agent": "Mozilla/5.0", accept: "application/json" }, signal: controller.signal });
      status = res.status;
      if (res.status === 404) throw new PriceError("NOT_FOUND", status);
      if (res.status !== 200) throw new PriceError("UNAVAILABLE", status);
      const body = (await res.json()) as { chart?: { result?: { meta?: Record<string, unknown> }[] } };
      const meta = body?.chart?.result?.[0]?.meta;
      const price = meta?.regularMarketPrice;
      const time = meta?.regularMarketTime;
      if (!meta) throw new PriceError("UNAVAILABLE", status);
      // Yahoo lists some symbols it has no quote for (VTX: 200, currency null, no price): to the
      // user that is a ticker Yahoo cannot price, not an outage (research R6).
      if (typeof price !== "number" || !Number.isFinite(price) || price <= 0 || typeof time !== "number" || typeof meta.currency !== "string") throw new PriceError("NOT_FOUND", status);
      const name = (typeof meta.longName === "string" && meta.longName) || (typeof meta.shortName === "string" && meta.shortName) || undefined;
      const quote: ProviderQuote = { symbol, price, currency: meta.currency, marketTime: new Date(time * 1000).toISOString(), instrumentType: typeof meta.instrumentType === "string" ? meta.instrumentType : "EQUITY", ...(name ? { name } : {}) };
      this.logger.info("price refresh", { ticker: symbol, provider: this.name, status });
      return quote;
    } catch (e) {
      const error = e instanceof PriceError ? e : new PriceError("UNAVAILABLE", status);
      this.logger.warn("price refresh failed", { ticker: symbol, provider: this.name, status, errorCode: error.code });
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }
}
