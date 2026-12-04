/**
 * Units of an investment are integers in hundred-millionths (`quantityE8`, 007 research R2).
 * They are parsed from the user's decimal text and never pass through a floating-point number.
 */
export const UNITS_SCALE = 100_000_000;

/** The schema's largest quantity, 90 million units, still a safe integer in JSON. */
export const MAX_QUANTITY_E8 = 9_000_000_000_000_000;

/** "0.6533" → 65330000; null for text that is not 0 or more with at most 8 decimals, or too large. */
export function parseUnits(text: string): number | null {
  const m = /^(\d*)(?:\.(\d{0,8}))?$/.exec(text.trim());
  if (!m || (m[1] === "" && !m[2])) return null;
  const whole = BigInt(m[1] || "0");
  const fraction = BigInt((m[2] ?? "").padEnd(8, "0"));
  const e8 = whole * BigInt(UNITS_SCALE) + fraction;
  if (e8 > BigInt(MAX_QUANTITY_E8)) return null;
  return Number(e8);
}

/** 65330000 → "0.6533": up to 8 decimals, trailing zeros dropped. */
export function formatUnits(quantityE8: number): string {
  const negative = quantityE8 < 0;
  const abs = BigInt(Math.abs(quantityE8));
  const whole = abs / BigInt(UNITS_SCALE);
  const fraction = (abs % BigInt(UNITS_SCALE)).toString().padStart(8, "0").replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}
