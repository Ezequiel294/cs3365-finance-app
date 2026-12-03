import type { Currency } from "@shared/types";
import { formatMoney } from "@shared/money";

/** Every amount on screen goes through here, in its own currency (class diagram 2b rule 6). */
export function Money({ amountMinor, currency, signed, tone }: { amountMinor: number; currency: Currency; signed?: boolean; tone?: "positive" | "negative" | "muted" }) {
  const cls = tone === "positive" ? "text-positive" : tone === "negative" ? "text-negative" : tone === "muted" ? "text-text-secondary" : "";
  return <span className={`tabular-nums ${cls}`}>{formatMoney(amountMinor, currency, { signed })}</span>;
}
