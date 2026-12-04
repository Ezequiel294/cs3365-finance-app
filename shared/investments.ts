import { formatUnits } from "./units";
import type { AssetClass } from "./types";

/** The words for a holding's asset class in a sentence (class diagram §2d Portfolio). */
export const ASSET_CLASS_IN_SENTENCE: Record<AssetClass, string> = { SECURITY: "stocks and ETFs", CRYPTO: "crypto" };

/** "2026-11-01" → "Nov 1, 2026" (a calendar date, so no time zone shift). */
export function investmentDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** The refusal of a sale larger than the units held on its date (contracts/api.md, FR-006). */
export function saleTooLargeMessage(quantityE8: number, localDate: string): string {
  return `This would leave the sale of ${formatUnits(quantityE8)} units on ${investmentDate(localDate)} larger than what you held on that date.`;
}

/** The date limit of research R13. */
export const FUTURE_DATE_MESSAGE = "The date can't be after today.";

/** "{ticker} at {broker} is held as {class}." (research R14). */
export function assetClassFixedMessage(ticker: string, brokerName: string, assetClass: AssetClass): string {
  return `${ticker} at ${brokerName} is held as ${ASSET_CLASS_IN_SENTENCE[assetClass]}.`;
}

/** Trimmed, upper-cased, `/` → `-` (contracts/api.md "Request schemas"). */
export function normalizeTicker(ticker: string): string {
  return ticker.trim().toUpperCase().replaceAll("/", "-");
}
