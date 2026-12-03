import type { Currency, Transaction } from "@shared/types";
import type { FakeAggregates } from "./fake-aggregates";

/**
 * 005 research R7: each `CURRENCY#<currency>` count equals the user's transactions in that
 * currency, of every kind. Both sides for one user, ready for `toEqual`.
 */
export function currencyInvariant(txns: Transaction[], aggs: FakeAggregates, userId: string) {
  const currencies: Currency[] = ["CRC", "USD"];
  return {
    actual: Object.fromEntries(currencies.map((c) => [c, aggs.currencyCount(userId, c)])),
    expected: Object.fromEntries(currencies.map((c) => [c, txns.filter((t) => t.currency === c).length])),
  };
}
