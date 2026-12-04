import { formatMoney, roundHalfEven } from "./money";
import type { AssetClass, Fee, FeeSchedule, InvestmentType } from "./types";

/**
 * The design's FeeCalculator as pure functions (007 research R5), imported by the form and by
 * the API so the suggestion and the stored fee always agree (FR-029). Integers only.
 */

/** `flatCents + roundHalfEven(baseCents × percentBps ÷ 10000)`, rounded once (FR-024). */
export function fee(f: Fee, baseCents: number): number {
  return f.flatCents + Number(roundHalfEven(BigInt(baseCents) * BigInt(f.percentBps), BigInt(10_000)));
}


const CLASS_WORDS: Record<AssetClass, string> = { SECURITY: "stocks and ETFs", CRYPTO: "crypto" };
const usd = (cents: number) => formatMoney(cents, "USD");

/** 155 → "1.55%", 100 → "1%". */
export function percentText(bps: number): string {
  return `${(bps / 100).toFixed(2).replace(/\.?0+$/, "")}%`;
}

/** The broker's fee for a type and asset class (research R5). */
export function feeFor(fees: FeeSchedule, type: InvestmentType, assetClass: AssetClass | undefined): Fee {
  if (type === "DEPOSIT") return fees.deposit;
  if (type === "WITHDRAWAL") return fees.withdrawal;
  const side = type === "BUY" ? fees.buy : fees.sell;
  return assetClass === "CRYPTO" ? side.crypto : side.security;
}

/**
 * The sentence under the fee field: "Hapi deposit fee: 1.55% of $300.00 = $4.65", "Hapi buy fee,
 * stocks and ETFs: $0.15 flat", or both parts (class diagram §2d InvestmentForm).
 */
export function explain(brokerName: string, type: InvestmentType, assetClass: AssetClass | undefined, f: Fee, baseCents: number): string {
  const op = type === "DEPOSIT" ? "deposit" : type === "WITHDRAWAL" ? "withdrawal" : type === "BUY" ? "buy" : "sell";
  const head = `${brokerName} ${op} fee${type === "BUY" || type === "SELL" ? `, ${CLASS_WORDS[assetClass ?? "SECURITY"]}` : ""}`;
  if (!f.flatCents && !f.percentBps) return `${head}: none`;
  if (!f.percentBps) return `${head}: ${usd(f.flatCents)} flat`;
  const pct = `${percentText(f.percentBps)} of ${usd(baseCents)}`;
  return `${head}: ${f.flatCents ? `${usd(f.flatCents)} flat + ` : ""}${pct} = ${usd(fee(f, baseCents))}`;
}

/** The suggested fee and its explanation, the same in the form and the API (FR-029). */
export function suggest(broker: { name: string; fees: FeeSchedule }, type: InvestmentType, assetClass: AssetClass | undefined, baseCents: number): { commissionCents: number; explanation: string } {
  const f = feeFor(broker.fees, type, assetClass);
  return { commissionCents: fee(f, baseCents), explanation: explain(broker.name, type, assetClass, f, baseCents) };
}

/** A percentage typed as text → basis points: at most two decimals, 0 to 99.99; empty is 0. */
export function parsePercent(text: string): number | null {
  const t = text.trim();
  if (t === "") return 0;
  const m = /^(\d{1,2})(?:\.(\d{1,2}))?$/.exec(t);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

/**
 * A deposit entered as the amount that arrived: the amount sent is
 * `roundHalfEven((net + flat) × 10000 ÷ (10000 − percentBps))`, and its fee is sent − net
 * (FR-027; 1.55% on $295.35 arriving gives $300.00 sent and $4.65).
 */
export function grossUp(f: Fee, netCents: number): { sentCents: number; feeCents: number } {
  const sentCents = Number(roundHalfEven(BigInt(netCents + f.flatCents) * BigInt(10_000), BigInt(10_000 - f.percentBps)));
  return { sentCents, feeCents: sentCents - netCents };
}
