import { formatMoney } from "@shared/money";
import type { Account, Transaction, TransactionSource } from "@shared/types";

const SOURCE_LABEL: Record<TransactionSource, string> = { manual: "entered by hand", csv: "statement", gmail: "alert email" };

/** One side of a "Possible duplicates" pair, as US8/AC2 lists it: amount, currency, date, account, source. */
export function pairSide(t: Transaction, accounts: Account[]) {
  return {
    merchant: t.merchantRaw || "(no description)",
    amount: formatMoney(t.amountMinor, t.currency),
    date: t.localDate,
    account: accounts.find((a) => a.id === t.accountId)?.name ?? "Account removed",
    source: (t.sources ?? []).map((s) => SOURCE_LABEL[s] ?? s).join(", "),
  };
}

/**
 * The merge request for a pair when the user keeps side `keep` (FR-029, research R3: for a near
 * pair the user chooses which date stays by choosing which transaction to keep).
 */
export function mergeArgs(pair: { a: Transaction; b: Transaction }, keep: "a" | "b") {
  const [kept, dropped] = keep === "a" ? [pair.a, pair.b] : [pair.b, pair.a];
  return { keepId: kept.id, dropId: dropped.id, keepVersion: kept.version, dropVersion: dropped.version };
}
