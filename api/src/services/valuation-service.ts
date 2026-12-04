import { explain, fee, feeFor, suggest } from "@shared/fees";
import { roundHalfEven } from "@shared/money";
import type { Broker, BrokerExit, CashBalance, Holding, HoldingStep, HoldingValue, InvestmentTransaction, Liquidation, PriceErrorCode, Quote, StoredPrice, Valuation } from "@shared/types";
import { HoldingCalculator } from "../investments/holding-calculator";
import type { InvestmentTxStore } from "../repositories/investment-tx-repository";
import type { Clock } from "../clock";
import { NotFoundError, PriceUnavailableError } from "../errors";
import { PriceError } from "../prices/market-price-provider";
import { FRESH_MS, type PriceClient } from "../prices/price-client";
import type { HoldingStore } from "../repositories/aggregate-repository";
import type { BrokerStore } from "../repositories/reference-repository";

export interface ValuationServiceDeps {
  holdings: Pick<HoldingStore, "getHoldings" | "getCash">;
  brokers: Pick<BrokerStore, "listBrokers">;
  prices: Pick<PriceClient, "quote" | "prices" | "cached">;
  investments: Pick<InvestmentTxStore, "listAll">;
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
    const [all, cash, brokers, txs] = await Promise.all([this.deps.holdings.getHoldings(userId), this.deps.holdings.getCash(userId), this.deps.brokers.listBrokers(userId), this.deps.investments.listAll(userId)]);
    const holdings = all.filter((h) => h.quantityE8 > 0);
    const prices = await this.deps.prices.prices(holdings.map((h) => h.ticker));
    return this.build(holdings, prices, cash, brokers, txs);
  }

  /**
   * What selling everything today would bring to the bank (07-S05; research R7, R8): per broker,
   * each priced holding's value less its sell fee for its asset class, plus cash, less the
   * withdrawal fee once when the proceeds are above zero. Prices come from the cache only.
   */
  async liquidation(userId: string): Promise<Liquidation> {
    const [all, cash, brokers] = await Promise.all([this.deps.holdings.getHoldings(userId), this.deps.holdings.getCash(userId), this.deps.brokers.listBrokers(userId)]);
    const holdings = all.filter((h) => h.quantityE8 > 0);
    const v = this.build(holdings, await this.deps.prices.cached(holdings.map((h) => h.ticker)), cash, brokers);
    const exits: BrokerExit[] = [];
    for (const b of [...brokers].sort((x, y) => x.name.localeCompare(y.name))) {
      const rows = v.holdings.filter((h) => h.holding.brokerId === b.id && h.marketValueCents !== null);
      const cashCents = v.cash.find((c) => c.brokerId === b.id)?.balanceCents ?? 0;
      if (!rows.length && !cashCents) continue;
      const exitsOf = rows.map((h) => {
        const f = feeFor(b.fees, "SELL", h.holding.assetClass);
        const value = h.marketValueCents!;
        const sellFeeCents = fee(f, value);
        return { ticker: h.holding.ticker, marketValueCents: value, sellFeeCents, sellFeeExplained: explain(b.name, "SELL", h.holding.assetClass, f, value), netCents: value - sellFeeCents, unrealizedGainCents: h.unrealizedGainCents! };
      });
      const grossCents = exitsOf.reduce((s, h) => s + h.marketValueCents, 0) + cashCents;
      const sellFeesCents = exitsOf.reduce((s, h) => s + h.sellFeeCents, 0);
      const proceedsCents = grossCents - sellFeesCents;
      const w = feeFor(b.fees, "WITHDRAWAL", undefined);
      const withdrawalFeeCents = proceedsCents > 0 ? fee(w, proceedsCents) : 0;
      exits.push({ brokerId: b.id, brokerName: b.name, holdings: exitsOf, cashCents, grossCents, sellFeesCents, proceedsCents, withdrawalFeeCents, withdrawalFeeExplained: explain(b.name, "WITHDRAWAL", undefined, w, Math.max(proceedsCents, 0)), netToBankCents: proceedsCents - withdrawalFeeCents, negativeCash: cashCents < 0 });
    }
    return { brokers: exits, totalCents: exits.reduce((s, b) => s + b.netToBankCents, 0), priceTime: v.priceTime, unpriced: v.unpriced };
  }

  /**
   * Each holding's breakdown (research R10): its trades, from the one query of the user's INV#
   * items, replayed as the write did, with each rule fee explained from the broker's fees.
   */
  private steps(holding: Holding, txs: InvestmentTransaction[], broker: Broker | undefined): HoldingStep[] {
    const trades = txs.filter((t) => t.brokerId === holding.brokerId && t.ticker === holding.ticker);
    const { steps } = HoldingCalculator.replay(trades, holding);
    return steps.map((step) => {
      if (step.commissionSource !== "rule" || !broker) return step;
      const s = suggest(broker, step.type, holding.assetClass, step.grossCents);
      return { ...step, feeExplained: s.commissionCents === step.commissionCents ? s.explanation : `Suggested from ${broker.name}'s fees when it was recorded` };
    });
  }

  /** The valuation of `holdings` at `prices` (pure integer arithmetic, SC-006). */
  build(holdings: Holding[], prices: Map<string, StoredPrice>, cash: { brokerId: string; balanceCents: number }[], brokers: Broker[], txs: InvestmentTransaction[] = []): Valuation {
    const now = this.deps.clock.now().getTime();
    const names = new Map(brokers.map((b) => [b.id, b.name]));
    const byId = new Map(brokers.map((b) => [b.id, b]));
    const rows: HoldingValue[] = holdings
      .filter((h) => h.quantityE8 > 0)
      .sort((a, b) => a.ticker.localeCompare(b.ticker) || (names.get(a.brokerId) ?? "").localeCompare(names.get(b.brokerId) ?? ""))
      .map((holding) => {
        const p = prices.get(holding.ticker);
        const base = { holding, brokerName: names.get(holding.brokerId) ?? "", trades: this.steps(holding, txs, byId.get(holding.brokerId)) };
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
