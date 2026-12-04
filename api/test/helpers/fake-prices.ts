import type { StoredPrice } from "@shared/types";
import { PriceError, type MarketPriceProvider, type ProviderQuote } from "../../src/prices/market-price-provider";

/** In-memory stand-in for the global `PRICE#<ticker>` / `LATEST` items of AggregateRepository. */
export class FakePriceStore {
  readonly items = new Map<string, StoredPrice>();
  readonly puts: StoredPrice[] = [];

  seed(price: StoredPrice) {
    this.items.set(price.ticker, structuredClone(price));
  }
  async getPrice(ticker: string) {
    const p = this.items.get(ticker);
    return p ? structuredClone(p) : undefined;
  }
  async putPrice(price: StoredPrice) {
    this.puts.push(structuredClone(price));
    this.items.set(price.ticker, structuredClone(price));
  }
  /** Every getPrices call, with its tickers (one BatchGet each). */
  readonly batches: string[][] = [];
  async getPrices(tickers: string[]) {
    this.batches.push([...tickers]);
    return tickers.flatMap((t) => (this.items.has(t) ? [structuredClone(this.items.get(t)!)] : []));
  }
  /** The conditional update of research R7: true when this caller took the refresh. */
  claimAnswer?: (ticker: string) => boolean;
  readonly claims: string[] = [];
  async claimPriceRefresh(ticker: string, now: string) {
    this.claims.push(ticker);
    if (this.claimAnswer && !this.claimAnswer(ticker)) return false;
    const current = this.items.get(ticker);
    if (current?.lastAttemptAt && Date.parse(current.lastAttemptAt) > Date.parse(now) - 20_000) return false;
    this.items.set(ticker, { ...(current ?? { ticker }), lastAttemptAt: now });
    return true;
  }
  readonly failures: { ticker: string; code: string; at: string }[] = [];
  async markPriceFailure(ticker: string, code: StoredPrice["lastError"], at: string) {
    this.failures.push({ ticker, code: code!, at });
    const current = this.items.get(ticker) ?? { ticker };
    this.items.set(ticker, { ...current, lastError: code, lastAttemptAt: at, ttl: Math.floor(Date.parse(at) / 1000) + 30 * 86_400 });
  }
}

/** A provider whose answers the test sets per symbol; every call is recorded. */
export class FakeProvider implements MarketPriceProvider {
  readonly name = "yahoo";
  readonly calls: string[] = [];
  readonly answers = new Map<string, ProviderQuote | PriceError["code"]>();

  set(symbol: string, answer: Partial<ProviderQuote> | PriceError["code"]) {
    this.answers.set(symbol, typeof answer === "string" ? answer : { symbol, price: 100, currency: "USD", marketTime: "2026-12-01T21:00:00.000Z", instrumentType: "ETF", name: `${symbol} name`, ...answer });
  }

  /** When set, quote() waits for it before answering (to hold a refresh in flight). */
  gate?: (symbol: string) => Promise<void>;
  inFlight = 0;
  maxInFlight = 0;

  async quote(symbol: string): Promise<ProviderQuote> {
    this.calls.push(symbol);
    this.inFlight += 1;
    this.maxInFlight = Math.max(this.maxInFlight, this.inFlight);
    try {
      if (this.gate) await this.gate(symbol);
    } finally {
      this.inFlight -= 1;
    }
    const a = this.answers.get(symbol) ?? "NOT_FOUND";
    if (typeof a === "string") throw new PriceError(a);
    return structuredClone(a);
  }
}
