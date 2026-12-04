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
}

/** A provider whose answers the test sets per symbol; every call is recorded. */
export class FakeProvider implements MarketPriceProvider {
  readonly name = "yahoo";
  readonly calls: string[] = [];
  readonly answers = new Map<string, ProviderQuote | PriceError["code"]>();

  set(symbol: string, answer: Partial<ProviderQuote> | PriceError["code"]) {
    this.answers.set(symbol, typeof answer === "string" ? answer : { symbol, price: 100, currency: "USD", marketTime: "2026-12-01T21:00:00.000Z", instrumentType: "ETF", name: `${symbol} name`, ...answer });
  }

  async quote(symbol: string): Promise<ProviderQuote> {
    this.calls.push(symbol);
    const a = this.answers.get(symbol) ?? "NOT_FOUND";
    if (typeof a === "string") throw new PriceError(a);
    return structuredClone(a);
  }
}
