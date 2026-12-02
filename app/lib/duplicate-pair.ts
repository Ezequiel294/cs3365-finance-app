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
