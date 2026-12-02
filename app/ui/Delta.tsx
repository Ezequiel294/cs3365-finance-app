import type { Currency } from "@shared/types";
import { formatMoney } from "@shared/money";

/**
 * A gain, loss, or difference (class diagram 2b): always a sign and an arrow with the amount,
 * "▲ +₡70,000", so the direction is never told by colour alone. `upIsGood` picks the tone.
 */
export function Delta({ amountMinor, currency, bps, upIsGood = true }: { amountMinor: number; currency: Currency; bps?: number; upIsGood?: boolean }) {
  const up = amountMinor > 0;
  const down = amountMinor < 0;
  const good = (up && upIsGood) || (down && !upIsGood);
  const tone = up || down ? (good ? "text-positive" : "text-negative") : "text-text";
  const percent = bps === undefined ? "" : ` (${bps > 0 ? "+" : bps < 0 ? "\u2212" : ""}${(Math.abs(bps) / 100).toFixed(1)}%)`;
  return (
    <span className={`tabular-nums ${tone}`}>
      {up ? <span aria-hidden="true">▲ </span> : down ? <span aria-hidden="true">▼ </span> : null}
      {formatMoney(amountMinor, currency, { signed: true })}
      {percent}
    </span>
  );
}
