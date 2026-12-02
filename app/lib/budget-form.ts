import type { Currency } from "@shared/types";

/** Minor units from a typed limit in whole units, or undefined if it is not an amount (S1.9). */
export function parseLimit(typed: string, currency: Currency): number | undefined {
  const clean = typed.trim().replace(/[,\s₡$]/g, "");
  const pattern = currency === "USD" ? /^\d+(\.\d{1,2})?$/ : /^\d+$/;
  if (!pattern.test(clean)) return undefined;
  const [whole, cents = ""] = clean.split(".");
  return Number(whole) * 100 + Number(cents.padEnd(2, "0"));
}

/** The limit as the form shows it again: whole units, cents only when there are any. */
export function limitText(minor: number | undefined): string {
  if (minor === undefined) return "";
  return minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);
}
