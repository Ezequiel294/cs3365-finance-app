import type { Currency, Flow, TransactionKind } from "./types";

const MINUS = "\u2212";

const FLOW: Record<TransactionKind, Flow> = {
  purchase: "expense",
  sinpe_sent: "expense",
  payment_sent: "expense",
  refund: "refund",
  income: "income",
  sinpe_received: "income",
  transfer: "excluded",
  card_payment: "excluded",
};

/** The flow a kind contributes to (data-model.md Flow). */
export function flow(kind: TransactionKind): Flow {
  return FLOW[kind];
}

/** True for the kinds that count as spending (expense or refund). */
export function countsAsSpending(kind: TransactionKind): boolean {
  const f = flow(kind);
  return f === "expense" || f === "refund";
}

const fractionDigits: Record<Currency, number> = { CRC: 0, USD: 2 };
const symbol: Record<Currency, string> = { CRC: "₡", USD: "$" };

/**
 * Every amount goes through here (class diagram 2b Money). `cents` is integer minor units;
 * CRC shows no decimals, USD two. A negative uses a real minus sign; `signed` adds "+".
 */
export function formatMoney(cents: number, currency: Currency, options: { signed?: boolean; dropZeroCents?: boolean } = {}): string {
  // dropZeroCents: "$300" rather than "$300.00" when the amount is whole (budget figures).
  const digits = options.dropZeroCents && cents % 100 === 0 ? 0 : fractionDigits[currency];
  const whole = Math.abs(cents) / 100;
  const number = new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(whole);
  const body = `${symbol[currency]}${number}`;
  if (cents < 0) return `${MINUS}${body}`;
  if (options.signed && cents > 0) return `+${body}`;
  return body;
}

/**
 * Rounds half to even (007 research R5, "Rounding (07)"). With one number, the nearest integer,
 * a half going to the even neighbour (2.5 → 2, 3.5 → 4). With two BigInts, the quotient
 * `numerator ÷ denominator` rounded the same way, exactly at any size (research R2, R3).
 */
export function roundHalfEven(value: number): number;
export function roundHalfEven(numerator: bigint, denominator: bigint): bigint;
export function roundHalfEven(value: number | bigint, denominator?: bigint): number | bigint {
  if (typeof value === "bigint") {
    const d = denominator!;
    if (d === BigInt(0)) throw new RangeError("Division by zero");
    const negative = value < BigInt(0) !== d < BigInt(0);
    const n = value < BigInt(0) ? -value : value;
    const m = d < BigInt(0) ? -d : d;
    let q = n / m;
    const twice = (n % m) * BigInt(2);
    if (twice > m || (twice === m && q % BigInt(2) === BigInt(1))) q += BigInt(1);
    return negative ? -q : q;
  }
  const floor = Math.floor(value);
  const diff = value - floor;
  let r = diff > 0.5 ? floor + 1 : diff < 0.5 ? floor : floor % 2 === 0 ? floor : floor + 1;
  if (Object.is(r, -0)) r = 0;
  return r;
}
