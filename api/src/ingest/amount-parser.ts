/**
 * Reads a money string into integer minor units (bank-formats.md §1). If the result ends in a
 * separator followed by exactly two digits, that separator is the decimal point and the rest
 * are thousands separators; otherwise the number is whole units. Empty and 0.00 mean none.
 */
export const AmountParser = {
  parse(text: string): number {
    const cleaned = (text ?? "").replace(/[^0-9.,]/g, "");
    if (!cleaned) return 0;
    const decimal = cleaned.match(/[.,](\d{2})$/);
    let normalized: string;
    if (decimal) {
      const intPart = cleaned.slice(0, cleaned.length - 3).replace(/[.,]/g, "");
      normalized = `${intPart || "0"}.${decimal[1]}`;
    } else {
      normalized = cleaned.replace(/[.,]/g, "");
    }
    const value = Number(normalized);
    return Number.isFinite(value) ? Math.round(value * 100) : 0;
  },
};
