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
/** After an UNAVAILABLE failure a ticker is not asked again for 2 minutes (research R7). */
export const UNAVAILABLE_PAUSE_MS = 2 * MINUTE;
/** A last known price is kept 30 days (FR-018); older, it is missing. */
export const KEEP_MS = 30 * 24 * 60 * MINUTE;
/** The refreshes of one request share 7 seconds (SC-005) and run 4 at a time. */
export const BUDGET_MS = 7_000;
export const CONCURRENCY = 4;
/** A lookup that lost the claim re-reads the price this often, this many times (research R7). */
const CLAIM_WAIT_MS = 250;
const CLAIM_WAITS = 4;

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
    // As ValuationService does for a holding: over 15 minutes old is stale, shown with its age.
    const ageMs = age(price.retrievedAt, this.deps.clock.now());
    const stale = ageMs > FRESH_MS;
    return {
      symbol: ticker,
      ...(price.name ? { name: price.name } : {}),
      instrumentType: price.instrumentType ?? "EQUITY",
      assetClass: assetClassOf(price.instrumentType),
      currency: price.nativeCurrency ?? "USD",
      priceMicros: price.priceMicros!,
      marketTime: price.marketTime!,
      stale,
      staleAgeMinutes: stale ? Math.floor(ageMs / 60_000) : null,
    };
  }

  /**
   * The prices of a valuation (research R7): one BatchGet, then a refresh of each price that is
   * missing or over 15 minutes old, unless it failed NOT_FOUND within the hour or UNAVAILABLE
   * within 2 minutes. Each refresh is claimed first; a lost claim keeps the stored price. The
   * refreshes run 4 at a time within a 7-second budget, and those it does not reach keep their
   * stored price. A price retrieved over 30 days ago comes back without `priceMicros`.
   */
  async prices(tickers: string[]): Promise<Map<string, StoredPrice>> {
    const unique = [...new Set(tickers)];
    const out = new Map<string, StoredPrice>();
    if (!unique.length) return out;
    for (const p of await this.deps.store.getPrices(unique)) out.set(p.ticker, p);
    const now = this.deps.clock.now();
    const due = unique.filter((t) => this.due(out.get(t), now));
    if (due.length) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let open = true;
      const budget = new Promise<void>((resolve) => {
        timer = setTimeout(() => {
          open = false;
          resolve();
        }, BUDGET_MS);
      });
      const queue = [...due];
      const worker = async () => {
        while (open && queue.length) {
          const t = queue.shift()!;
          const refreshed = await this.claimAndRefresh(t, out.get(t));
          if (refreshed && open) out.set(t, refreshed);
        }
      };
      const work = Promise.all(Array.from({ length: Math.min(CONCURRENCY, due.length) }, worker));
      await Promise.race([work, budget]);
      open = false;
      clearTimeout(timer);
    }
    for (const [t, p] of out) {
      if (p.priceMicros !== undefined && age(p.retrievedAt, now) > KEEP_MS) {
        const { priceMicros: _gone, ...rest } = p;
        out.set(t, rest);
      }
    }
    return out;
  }

  /**
   * The stored prices only, with no refresh (research R7): the selling estimate reads what the
   * valuation has just written and never calls the provider. Over 30 days old is missing.
   */
  async cached(tickers: string[]): Promise<Map<string, StoredPrice>> {
    const unique = [...new Set(tickers)];
    const out = new Map<string, StoredPrice>();
    if (!unique.length) return out;
    const now = this.deps.clock.now();
    for (const p of await this.deps.store.getPrices(unique)) {
      if (p.priceMicros !== undefined && age(p.retrievedAt, now) > KEEP_MS) {
        const { priceMicros: _gone, ...rest } = p;
        out.set(p.ticker, rest);
      } else out.set(p.ticker, p);
    }
    return out;
  }

  /** Whether a stored price needs a refresh now (FR-016, FR-020; research R7). */
  private due(stored: StoredPrice | undefined, now: Date): boolean {
    if (stored?.priceMicros !== undefined && age(stored.retrievedAt, now) <= FRESH_MS) return false;
    if ((stored?.lastError === "NOT_FOUND" || stored?.lastError === "UNSUPPORTED_CURRENCY") && age(stored.lastAttemptAt, now) < NOT_FOUND_RETRY_MS) return false;
    if (stored?.lastError === "UNAVAILABLE" && age(stored.lastAttemptAt, now) < UNAVAILABLE_PAUSE_MS) return false;
    return true;
  }

  /** The claimed refresh of one ticker: the new item, the stored one with its failure, or undefined. */
  private async claimAndRefresh(ticker: string, stored: StoredPrice | undefined): Promise<StoredPrice | undefined> {
    const at = this.deps.clock.now().toISOString();
    try {
      if (!(await this.deps.store.claimPriceRefresh(ticker, at))) return stored;
    } catch {
      return stored;
    }
    try {
      return await this.refresh(ticker, stored);
    } catch (e) {
      const code: PriceErrorCode = e instanceof PriceError ? e.code : "UNAVAILABLE";
      return { ...(stored ?? { ticker }), lastError: code, lastAttemptAt: at };
    }
  }

  /** The stored price if it is fresh, or a refreshed one; throws a PriceError otherwise. */
  private async fresh(ticker: string, stored: StoredPrice | undefined): Promise<StoredPrice> {
    const now = this.deps.clock.now();
    if (stored?.priceMicros !== undefined && age(stored.retrievedAt, now) <= FRESH_MS) return stored;
    if (stored?.lastError === "NOT_FOUND" && age(stored.lastAttemptAt, now) < NOT_FOUND_RETRY_MS) throw new PriceError("NOT_FOUND");
    if (stored?.lastError === "UNSUPPORTED_CURRENCY" && age(stored.lastAttemptAt, now) < NOT_FOUND_RETRY_MS) throw new PriceError("UNSUPPORTED_CURRENCY");
    const usable = stored?.priceMicros !== undefined && age(stored.retrievedAt, now) <= KEEP_MS ? stored : undefined;
    // As in prices(): no new ask within 2 minutes of an outage, and only the claim's holder asks.
    if (stored?.lastError === "UNAVAILABLE" && age(stored.lastAttemptAt, now) < UNAVAILABLE_PAUSE_MS) {
      if (usable) return usable;
      throw new PriceError("UNAVAILABLE");
    }
    let claimed = false;
    try {
      claimed = await this.deps.store.claimPriceRefresh(ticker, now.toISOString());
    } catch {
      claimed = false;
    }
    if (claimed) return this.refresh(ticker, stored);
    return usable ?? this.awaitOther(ticker);
  }

  /** A lost claim with no usable price: the holder's result, read again for up to a second. */
  private async awaitOther(ticker: string): Promise<StoredPrice> {
    for (let i = 0; i < CLAIM_WAITS; i++) {
      await new Promise((r) => setTimeout(r, CLAIM_WAIT_MS));
      const p = await this.deps.store.getPrice(ticker);
      if (p?.priceMicros !== undefined && age(p.retrievedAt, this.deps.clock.now()) <= FRESH_MS) return p;
      if (p?.lastError === "NOT_FOUND" || p?.lastError === "UNSUPPORTED_CURRENCY") throw new PriceError(p.lastError);
    }
    throw new PriceError("UNAVAILABLE");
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
      // The last known price stays; only the failure, its time, and the ttl change (R7).
      await this.deps.store.markPriceFailure(ticker, code, at);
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
