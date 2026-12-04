import { roundHalfEven } from "@shared/money";
import type { CashBalance, Holding, HoldingValue, PriceErrorCode, Quote, StoredPrice, Valuation } from "@shared/types";
import type { Clock } from "../clock";
import { NotFoundError, PriceUnavailableError } from "../errors";
import { PriceError } from "../prices/market-price-provider";
import { FRESH_MS, type PriceClient } from "../prices/price-client";
import type { HoldingStore } from "../repositories/aggregate-repository";
import type { BrokerStore } from "../repositories/reference-repository";

export interface ValuationServiceDeps {
  holdings: Pick<HoldingStore, "getHoldings" | "getCash">;
  brokers: Pick<BrokerStore, "listBrokers">;
  prices: Pick<PriceClient, "quote" | "prices">;
  clock: Clock;
}

const E12 = BigInt(1_000_000_000_000);

/** `roundHalfEven(quantityE8 × priceMicros ÷ 10¹²)`, in BigInt (research R2). */
export function holdingValueCents(quantityE8: number, priceMicros: number): number {
  return Number(roundHalfEven(BigInt(quantityE8) * BigInt(priceMicros), E12));
}

/** `part ÷ whole` in basis points, rounded half to even; 0 when the whole is zero. */
export function bps(part: number, whole: number): number {
  if (!whole) return 0;
  return Number(roundHalfEven(BigInt(part) * BigInt(10_000), BigInt(whole)));
}

/**
 * The portfolio's figures (class diagram §10b; research R8): each holding with units above zero
 * at its shared price, with its value, gain, share, and staleness; holdings without a usable
 * price listed in `unpriced` with their reason and left out of every total.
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
    const [all, cash, brokers] = await Promise.all([this.deps.holdings.getHoldings(userId), this.deps.holdings.getCash(userId), this.deps.brokers.listBrokers(userId)]);
    const holdings = all.filter((h) => h.quantityE8 > 0);
    const prices = await this.deps.prices.prices(holdings.map((h) => h.ticker));
    return this.build(holdings, prices, cash, brokers);
  }

  /** The valuation of `holdings` at `prices` (pure integer arithmetic, SC-006). */
  build(holdings: Holding[], prices: Map<string, StoredPrice>, cash: { brokerId: string; balanceCents: number }[], brokers: { id: string; name: string }[]): Valuation {
    const now = this.deps.clock.now().getTime();
    const names = new Map(brokers.map((b) => [b.id, b.name]));
    const rows: HoldingValue[] = holdings
      .filter((h) => h.quantityE8 > 0)
      .sort((a, b) => a.ticker.localeCompare(b.ticker) || (names.get(a.brokerId) ?? "").localeCompare(names.get(b.brokerId) ?? ""))
      .map((holding) => {
        const p = prices.get(holding.ticker);
        const base = { holding, brokerName: names.get(holding.brokerId) ?? "", trades: [] };
        if (p?.priceMicros === undefined || !p.marketTime || !p.retrievedAt) {
          const reason: PriceErrorCode | "MISSING" = p?.lastError ?? "MISSING";
          return { ...base, price: null, marketValueCents: null, unrealizedGainCents: null, gainBps: null, shareBps: null, priceTime: null, stale: false, staleAgeMinutes: null, unpricedReason: reason, ...(p?.nativeCurrency ? { currency: p.nativeCurrency } : {}) };
        }
        const value = holdingValueCents(holding.quantityE8, p.priceMicros);
        const ageMs = now - Date.parse(p.retrievedAt);
        const stale = ageMs > FRESH_MS;
        return {
          ...base,
          price: { priceMicros: p.priceMicros, marketTime: p.marketTime, retrievedAt: p.retrievedAt },
          marketValueCents: value,
          unrealizedGainCents: value - holding.costBasisCents,
          gainBps: bps(value - holding.costBasisCents, holding.costBasisCents),
          shareBps: 0,
          priceTime: p.marketTime,
          stale,
          staleAgeMinutes: stale ? Math.floor(ageMs / 60_000) : null,
          unpricedReason: null,
        };
      });
    const priced = rows.filter((r) => r.marketValueCents !== null);
    const totalValueCents = priced.reduce((s, r) => s + r.marketValueCents!, 0);
    const totalCostBasisCents = priced.reduce((s, r) => s + r.holding.costBasisCents, 0);
    for (const r of priced) r.shareBps = bps(r.marketValueCents!, totalValueCents);
    const times = priced.map((r) => r.priceTime!).sort();
    const balances = new Map(cash.map((c) => [c.brokerId, c.balanceCents]));
    const cashRows: CashBalance[] = brokers.map((b) => ({ brokerId: b.id, brokerName: b.name, balanceCents: balances.get(b.id) ?? 0 }));
    return {
      holdings: rows.map(({ currency: _c, ...r }: HoldingValue & { currency?: string }) => r),
      cash: cashRows,
      totalValueCents,
      totalCostBasisCents,
      unrealizedGainCents: totalValueCents - totalCostBasisCents,
      gainBps: bps(totalValueCents - totalCostBasisCents, totalCostBasisCents),
      priceTime: times[0] ?? null,
      unpriced: rows
        .filter((r) => r.unpricedReason)
        .map((r: HoldingValue & { currency?: string }) => ({ ticker: r.holding.ticker, brokerId: r.holding.brokerId, reason: r.unpricedReason!, ...(r.unpricedReason === "UNSUPPORTED_CURRENCY" && r.currency ? { currency: r.currency } : {}) })),
    };
  }
}
