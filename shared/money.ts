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
