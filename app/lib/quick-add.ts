import type { Account } from "@shared/types";

const AMOUNT = /^\d+(?:\.\d{1,2})?$/;

/**
 * Amount in minor units from typed major units: "5000" CRC → 500000, "12.34" USD → 1234.
 * Anything but digits with up to two decimals (a minus sign, a comma, a letter) is refused,
 * never dropped, so "-50" is not read as 50 (US2/AC4).
 */
export function toMinor(value: string): number | null {
  const text = value.trim();
  if (!AMOUNT.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

/**
 * The quick-add account picker: the accounts the page passes in, plus any added from the entry
 * itself that the page's list does not include yet (US1/AC1, FR-005a, FR-006).
 */
export function pickerAccounts(fromPage: Account[], addedHere: Account[]): Account[] {
  const ids = new Set(fromPage.map((a) => a.id));
  return [...fromPage, ...addedHere.filter((a) => !ids.has(a.id))];
}
