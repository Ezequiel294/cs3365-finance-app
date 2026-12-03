import { combine, parseRate } from "@shared/fx";
import { formatMoney } from "@shared/money";
import type { Currency, FxRate } from "@shared/types";
import type { CurrencySummary } from "./transaction-summary";

/**
 * The combined estimate under the Transactions page's per-currency summary (005 research R5,
 * R9; data-model.md "Derived records" CombinedEstimate). Computed when the page is shown, never
 * stored; the per-currency figures it combines are shown first, in full (FR-004).
 */
export type CombinedEstimate =
  | { kind: "estimate"; currency: Currency; spentMinor: number; inMinor: number; rateText: string; rateDate: string; ageDays: number }
  | { kind: "stale"; rateDate: string }
  | { kind: "unavailable" };

/** A rate more than this many days old gives no estimate (FR-011). */
const MAX_AGE_DAYS = 7;
const DAY_MS = 86_400_000;
const NAME: Record<Currency, string> = { CRC: "colones", USD: "dollars" };

/** Today's Costa Rica date, `yyyy-mm-dd` (research R5). */
export function costaRicaToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica" }).format(now);
}

const figures = (s: CurrencySummary | undefined) => Boolean(s && (s.spentMinor !== 0 || s.inMinor !== 0));

/** FR-005: each currency has a spent or money in figure other than zero; only then is the rate read. */
export function needsRate(summary: CurrencySummary[]): boolean {
  return figures(summary.find((s) => s.currency === "CRC")) && figures(summary.find((s) => s.currency === "USD"));
}

function ageDays(rateDate: string, today: string): number {
  return Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${rateDate}T00:00:00Z`)) / DAY_MS);
}

export function combinedEstimate(summary: CurrencySummary[], rate: FxRate | null, combinedCurrency: Currency, today: string): CombinedEstimate | null {
  if (!needsRate(summary)) return null;
  if (!rate) return { kind: "unavailable" };
  const age = ageDays(rate.rateDate, today);
  if (age > MAX_AGE_DAYS) return { kind: "stale", rateDate: rate.rateDate };
  const own = summary.find((s) => s.currency === combinedCurrency)!;
  const other = summary.find((s) => s.currency !== combinedCurrency)!;
  return {
    kind: "estimate",
    currency: combinedCurrency,
    spentMinor: combine(own.spentMinor, other.spentMinor, rate.rateText, combinedCurrency),
    inMinor: combine(own.inMinor, other.inMinor, rate.rateText, combinedCurrency),
    rateText: rate.rateText,
    rateDate: rate.rateDate,
    ageDays: Math.max(0, age),
  };
}

/** "Dec 2, 2026" (FR-020). */
function dateLabel(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** The published rate with two decimals ("510.95"), rounded half to even from its exact value. */
function rateLabel(rateText: string): string {
  const { numerator, scale } = parseRate(rateText);
  const n = numerator * BigInt(100);
  let q = n / scale;
  const r = n % scale;
  if (BigInt(2) * r > scale || (BigInt(2) * r === scale && q % BigInt(2) !== BigInt(0))) q += BigInt(1);
  const whole = q / BigInt(100);
  const cents = (q % BigInt(100)).toString().padStart(2, "0");
  return `${whole.toLocaleString("en-US")}.${cents}`;
}

function ageLabel(days: number): string {
  if (days <= 0) return "";
  return days === 1 ? " (1 day old)" : ` (${days} days old)`;
}

/** The wording of research R9. */
export function estimateLine(e: CombinedEstimate): string {
  if (e.kind === "unavailable") return "No combined estimate: the BCCR rate couldn't be loaded.";
  if (e.kind === "stale") return `No combined estimate: the latest BCCR rate is from ${dateLabel(e.rateDate)}, more than 7 days old.`;
  return `In ${NAME[e.currency]}, both currencies together: Spent ≈ ${formatMoney(e.spentMinor, e.currency)} · In ≈ ${formatMoney(e.inMinor, e.currency)}. Estimate at ₡${rateLabel(e.rateText)} per dollar, BCCR buy rate of ${dateLabel(e.rateDate)}${ageLabel(e.ageDays)}.`;
}

/** "Combined figures in" and its rate line are shown only to a user with both currencies (FR-006, FR-013). */
export function showsCombinedSetting(view: { currencies: Currency[] }): boolean {
  return view.currencies.includes("CRC") && view.currencies.includes("USD");
}

/** The Settings page's rate line (research R9). */
export function rateLine(rate: FxRate | null, today: string): string {
  if (!rate) return "The BCCR rate couldn't be loaded.";
  return `Latest rate: ₡${rateLabel(rate.rateText)} per dollar, BCCR buy rate of ${dateLabel(rate.rateDate)}${ageLabel(ageDays(rate.rateDate, today))}.`;
}
