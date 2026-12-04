import type { CashBalance, HoldingValue, Quote, Valuation } from "@shared/types";
import type { Clock } from "../clock";
import { NotFoundError, PriceUnavailableError } from "../errors";
import { PriceError } from "../prices/market-price-provider";
import type { PriceClient } from "../prices/price-client";
import type { HoldingStore } from "../repositories/aggregate-repository";
import type { BrokerStore } from "../repositories/reference-repository";

export interface ValuationServiceDeps {
  holdings: Pick<HoldingStore, "getHoldings" | "getCash">;
  brokers: Pick<BrokerStore, "listBrokers">;
  prices: Pick<PriceClient, "quote">;
  clock: Clock;
}

/**
 * The portfolio's figures (class diagram §10b; research R8). US1: each holding with units
 * above zero, its broker, and its cost, and each broker's cash, with no price yet.
 */
export class ValuationService {
  constructor(private readonly deps: ValuationServiceDeps) {}

  /** The form's ticker lookup (S1.3): 404 for an unknown ticker, 503 when prices are down. */
  async quote(ticker: string): Promise<Quote> {
    try {
      return await this.deps.prices.quote(ticker);
    } catch (e) {
      if (e instanceof PriceError && e.code === "NOT_FOUND") throw new NotFoundError(`No instrument ${ticker} on Yahoo Finance`);
      if (e instanceof PriceError && e.code === "UNSUPPORTED_CURRENCY") throw new NotFoundError(`No instrument ${ticker} on Yahoo Finance in a supported currency`);
      throw new PriceUnavailableError();
    }
  }

  async value(userId: string): Promise<Valuation> {
    const [holdings, cash, brokers] = await Promise.all([this.deps.holdings.getHoldings(userId), this.deps.holdings.getCash(userId), this.deps.brokers.listBrokers(userId)]);
    const names = new Map(brokers.map((b) => [b.id, b.name]));
    const rows: HoldingValue[] = holdings
      .filter((h) => h.quantityE8 > 0)
      .sort((a, b) => a.ticker.localeCompare(b.ticker) || (names.get(a.brokerId) ?? "").localeCompare(names.get(b.brokerId) ?? ""))
      .map((holding) => ({
        holding,
        brokerName: names.get(holding.brokerId) ?? "",
        price: null,
        marketValueCents: null,
        unrealizedGainCents: null,
        gainBps: null,
        shareBps: null,
        priceTime: null,
        stale: false,
        staleAgeMinutes: null,
        unpricedReason: null,
        trades: [],
      }));
    const balances = new Map(cash.map((c) => [c.brokerId, c.balanceCents]));
    const cashRows: CashBalance[] = brokers.map((b) => ({ brokerId: b.id, brokerName: b.name, balanceCents: balances.get(b.id) ?? 0 }));
    return {
      holdings: rows,
      cash: cashRows,
      totalValueCents: 0,
      totalCostBasisCents: rows.reduce((s, r) => s + r.holding.costBasisCents, 0),
      unrealizedGainCents: 0,
      gainBps: 0,
      priceTime: null,
      unpriced: [],
    };
  }
}
