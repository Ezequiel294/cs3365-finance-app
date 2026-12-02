import type { Currency } from "@shared/types";
import { formatMoney } from "@shared/money";

/** Every amount on screen goes through here (class diagram 2b). */
export function Money({ cents, currency, signed, tone }: { cents: number; currency: Currency; signed?: boolean; tone?: "positive" | "negative" | "muted" }) {
  const cls = tone === "positive" ? "text-positive" : tone === "negative" ? "text-negative" : tone === "muted" ? "text-text-secondary" : "";
  return <span className={`tabular-nums ${cls}`}>{formatMoney(cents, currency, { signed })}</span>;
}
