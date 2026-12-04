import { roundHalfEven } from "@shared/money";

const AMOUNT = /^\d+(?:\.\d{1,2})?$/;

/** Dollars typed as text → cents; null for anything else, or for zero unless `allowZero`. */
export function parseCents(text: string, allowZero = false): number | null {
  const t = text.trim().replaceAll(",", "");
  if (!AMOUNT.test(t)) return null;
  const [whole, fraction = ""] = t.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents)) return null;
  return cents > 0 || (allowZero && cents === 0) ? cents : null;
}

/** Cents → the text an amount field holds ("101.22"). */
export function centsInput(cents: number): string {
  return (cents / 100).toFixed(2);
}

/** The gross pre-filled from units × the quote's price, rounded half to even (FR-008). */
export function grossFromPrice(quantityE8: number, priceMicros: number): number {
  return Number(roundHalfEven(BigInt(quantityE8) * BigInt(priceMicros), BigInt(1_000_000_000_000)));
}
