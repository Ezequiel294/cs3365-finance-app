import type { AssetClass, PriceErrorCode, Quote, StoredPrice } from "@shared/types";
import type { Clock } from "../clock";
import { logger as defaultLogger, type AppLogger } from "../logger";
import type { PriceStore } from "../repositories/aggregate-repository";
import { PriceError, type MarketPriceProvider, type ProviderQuote } from "./market-price-provider";

export interface PriceClientDeps {
  store: PriceStore;
  provider: MarketPriceProvider;
  clock: Clock;
  logger?: AppLogger;
}

const MINUTE = 60_000;
/** A price retrieved within 15 minutes is used as is (FR-016, FR-020). */
export const FRESH_MS = 15 * MINUTE;
/** A ticker the source does not know is asked again at most once an hour (FR-020). */
export const NOT_FOUND_RETRY_MS = 60 * MINUTE;

/** Quotes in a hundredth of a currency (research R6). */
const SUBUNITS: Record<string, string> = { GBp: "GBP", GBX: "GBP", ZAc: "ZAR", ILA: "ILS" };

/** Yahoo's exchange-rate pairs, `USD{CUR}=X` (research R6). */
const FX_PAIR = /^USD[A-Z]{3}=X$/;

const age = (iso: string | undefined, now: Date) => (iso ? now.getTime() - Date.parse(iso) : Number.POSITIVE_INFINITY);

/** CRYPTOCURRENCY → crypto, anything else → stocks and ETFs (class diagram §2d InvestmentForm). */
export function assetClassOf(instrumentType: string | undefined): AssetClass {
  return instrumentType === "CRYPTOCURRENCY" ? "CRYPTO" : "SECURITY";
}

/**
 * The shared price cache in front of the provider (class diagram §10b; research R6, R7). Every
 * user reads the same global `PRICE#<ticker>` item, so an instrument is asked for at most once
 * per 15 minutes however many users hold it.
 */
export class PriceClient {
  private readonly logger: AppLogger;

  constructor(private readonly deps: PriceClientDeps) {
    this.logger = deps.logger ?? defaultLogger;
  }

  /** One ticker for the form: the cached price when fresh, else a refresh (S1.3, S1.4). */
  async quote(ticker: string): Promise<Quote> {
    const stored = await this.deps.store.getPrice(ticker);
    const price = await this.fresh(ticker, stored);
    return {
      symbol: ticker,
      ...(price.name ? { name: price.name } : {}),
      instrumentType: price.instrumentType ?? "EQUITY",
      assetClass: assetClassOf(price.instrumentType),
      currency: price.nativeCurrency ?? "USD",
      priceMicros: price.priceMicros!,
      marketTime: price.marketTime!,
    };
  }

  /** The stored price if it is fresh, or a refreshed one; throws a PriceError otherwise. */
  private async fresh(ticker: string, stored: StoredPrice | undefined): Promise<StoredPrice> {
    const now = this.deps.clock.now();
    if (stored?.priceMicros !== undefined && age(stored.retrievedAt, now) <= FRESH_MS) return stored;
    if (stored?.lastError === "NOT_FOUND" && age(stored.lastAttemptAt, now) < NOT_FOUND_RETRY_MS) throw new PriceError("NOT_FOUND");
    return this.refresh(ticker, stored);
  }

  /** Asks the provider and stores the result; a failure is stored only for a ticker with no price. */
  private async refresh(ticker: string, stored: StoredPrice | undefined): Promise<StoredPrice> {
    const at = this.deps.clock.now().toISOString();
    try {
      const q = await this.deps.provider.quote(ticker);
      // An exchange-rate pair keeps its rate as its price; anything else is converted to dollars.
      const usd = FX_PAIR.test(ticker) ? { price: q.price } : await this.toUsd(q);
      const item: StoredPrice = {
        ticker,
        priceMicros: Math.round(usd.price * 1_000_000),
        nativePrice: String(q.price),
        nativeCurrency: q.currency,
        ...(usd.fxRate ? { fxRate: usd.fxRate } : {}),
        instrumentType: q.instrumentType,
        ...(q.name ? { name: q.name } : {}),
        provider: this.deps.provider.name,
        marketTime: q.marketTime,
        retrievedAt: at,
        lastAttemptAt: at,
      };
      await this.deps.store.putPrice(item);
      return item;
    } catch (e) {
      const code: PriceErrorCode = e instanceof PriceError ? e.code : "UNAVAILABLE";
      if (code !== "UNAVAILABLE" && stored?.priceMicros === undefined) await this.deps.store.putPrice({ ticker, lastError: code, lastAttemptAt: at });
      this.logger.warn("price unavailable", { ticker, errorCode: code });
      throw e instanceof PriceError ? e : new PriceError(code);
    }
  }

  /**
   * A quote in another currency converted with Yahoo's `USD{CUR}=X` pair, itself cached as a
   * `PRICE#` item; `GBp`, `ZAc`, and `ILA` are divided by 100 first (research R6).
   */
  private async toUsd(q: ProviderQuote): Promise<{ price: number; fxRate?: string }> {
    let currency = q.currency;
    let price = q.price;
    if (SUBUNITS[currency]) {
      price /= 100;
      currency = SUBUNITS[currency];
    }
    if (currency === "USD") return { price };
    const pair = `USD${currency}=X`;
    let rate: StoredPrice;
    try {
      rate = await this.fresh(pair, await this.deps.store.getPrice(pair));
    } catch (e) {
      if (e instanceof PriceError && e.code === "NOT_FOUND") throw new PriceError("UNSUPPORTED_CURRENCY");
      throw e;
    }
    const fx = Number(rate.nativePrice);
    if (!Number.isFinite(fx) || fx <= 0) throw new PriceError("UNSUPPORTED_CURRENCY");
    return { price: price / fx, fxRate: rate.nativePrice };
  }
}
