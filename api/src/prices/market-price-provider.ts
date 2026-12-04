import type { PriceErrorCode } from "@shared/types";

/** A quote as the price source gives it: the price in its own currency (class diagram §10b). */
export interface ProviderQuote {
  symbol: string;
  price: number;
  currency: string;
  /** The quote's regular market time (FR-015), ISO. */
  marketTime: string;
  instrumentType: string;
  name?: string;
}

/** Why a price could not be had (data-model.md Price.lastError). */
export class PriceError extends Error {
  constructor(readonly code: PriceErrorCode, readonly status = 0) {
    super(code);
    this.name = "PriceError";
  }
}

/** Where prices come from; Yahoo's chart API is the only one (research R6). */
export interface MarketPriceProvider {
  readonly name: string;
  quote(symbol: string): Promise<ProviderQuote>;
}
