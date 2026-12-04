import { roundHalfEven } from "@shared/money";
import type { AssetClass, Holding, HoldingStep, InvestmentMonth, InvestmentTransaction } from "@shared/types";
import { SaleTooLargeError } from "../errors";

/** A holding as a replay leaves it; the service adds the `version` it writes. */
export type ReplayedHolding = Omit<Holding, "version">;

export interface ReplayResult {
  holding: ReplayedHolding | null;
  steps: HoldingStep[];
}

/** Buys before sells on one date, then by id (research R3). */
function order(a: InvestmentTransaction, b: InvestmentTransaction): number {
  if (a.localDate !== b.localDate) return a.localDate < b.localDate ? -1 : 1;
  if (a.type !== b.type) return a.type === "BUY" ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Rebuilds a holding from its trades in date order (class diagram §10a; research R3, R10).
 * Each buy adds its units and gross + fee of cost; each sale removes the average cost of the
 * units sold, `roundHalfEven(cost × sold ÷ units)` in BigInt, and realizes gross − fee − cost
 * removed. A sale larger than the units held at that point throws `SaleTooLargeError`.
 */
function replay(trades: InvestmentTransaction[], key: { brokerId: string; ticker: string }): ReplayResult {
  const sorted = trades.filter((t) => t.type === "BUY" || t.type === "SELL").sort(order);
  if (!sorted.length) return { holding: null, steps: [] };
  let quantity = BigInt(0);
  let cost = 0;
  let realized = 0;
  let assetClass: AssetClass | undefined;
  let name: string | undefined;
  const steps: HoldingStep[] = [];
  for (const t of sorted) {
    const units = BigInt(t.quantityE8 ?? 0);
    const gross = t.grossCents ?? 0;
    const fee = t.commissionCents;
    if (t.type === "BUY") {
      assetClass ??= t.assetClass;
      name ??= t.name;
      quantity += units;
      cost += gross + fee;
      steps.push(step(t, gross + fee, undefined, quantity, cost));
    } else {
      if (units > quantity) throw new SaleTooLargeError({ id: t.id, localDate: t.localDate, quantityE8: Number(units) });
      const removed = Number(roundHalfEven(BigInt(cost) * units, quantity));
      const gain = gross - fee - removed;
      quantity -= units;
      cost -= removed;
      realized += gain;
      steps.push(step(t, -removed, gain, quantity, cost));
    }
  }
  return {
    holding: {
      brokerId: key.brokerId,
      ticker: key.ticker,
      assetClass: assetClass ?? sorted[0].assetClass ?? "SECURITY",
      ...(name ? { name } : {}),
      quantityE8: Number(quantity),
      costBasisCents: cost,
      realizedGainCents: realized,
    },
    steps,
  };
}

function step(t: InvestmentTransaction, costChangeCents: number, realizedGainCents: number | undefined, quantity: bigint, cost: number): HoldingStep {
  return {
    transactionId: t.id,
    localDate: t.localDate,
    type: t.type as "BUY" | "SELL",
    quantityE8: t.quantityE8 ?? 0,
    grossCents: t.grossCents ?? 0,
    commissionCents: t.commissionCents,
    commissionSource: t.commissionSource,
    costChangeCents,
    ...(realizedGainCents !== undefined ? { realizedGainCents } : {}),
    quantityAfterE8: Number(quantity),
    costBasisAfterCents: cost,
  };
}

/** What one transaction adds to its broker's cash (data-model.md "What each type does"). */
function cashDelta(tx: InvestmentTransaction): number {
  const gross = tx.grossCents ?? 0;
  if (tx.type === "BUY") return -(gross + tx.commissionCents);
  if (tx.type === "SELL") return gross - tx.commissionCents;
  if (tx.type === "DEPOSIT") return (tx.amountCents ?? 0) - tx.commissionCents;
  // A withdrawal's fee comes out of the amount taken out (data-model.md).
  return -(tx.amountCents ?? 0);
}

/** What one transaction adds to its month's `MONTH#<yyyy-mm>#INV` sums (research R4). */
function monthDelta(tx: InvestmentTransaction): InvestmentMonth {
  const delta: InvestmentMonth = { month: tx.localDate.slice(0, 7), depositedCents: 0, withdrawnCents: 0, boughtCents: 0, soldCents: 0, commissionsCents: tx.commissionCents };
  if (tx.type === "BUY") delta.boughtCents = tx.grossCents ?? 0;
  else if (tx.type === "SELL") delta.soldCents = tx.grossCents ?? 0;
  else if (tx.type === "DEPOSIT") delta.depositedCents = tx.amountCents ?? 0;
  else delta.withdrawnCents = tx.amountCents ?? 0;
  return delta;
}

/** The replay and the per-transaction deltas (class diagram §10a HoldingCalculator). */
export const HoldingCalculator = { replay, cashDelta, monthDelta };
