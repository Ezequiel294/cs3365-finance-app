import type { Account, Transaction } from "@shared/types";
import { pairSide } from "@/app/lib/duplicate-pair";
import { PairActions } from "./PairActions";

export interface Pair {
  a: Transaction;
  b: Transaction;
}

/**
 * The "Possible duplicates" tab: each pair side by side with amount, date, account, and source
 * (class diagram 2d, 01-S04, US8/AC2). Rendered on the server; PairActions holds the buttons.
 */
export function DuplicatePairs({ pairs, accounts }: { pairs: Pair[]; accounts: Account[] }) {
  if (pairs.length === 0) {
    return <p className="text-sm text-text-secondary">No possible duplicates right now.</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      {pairs.map((pair) => (
        <PairActions key={`${pair.a.id}:${pair.b.id}`} a={pair.a} b={pair.b}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[pair.a, pair.b].map((t) => {
              const side = pairSide(t, accounts);
              return (
                <div key={t.id} className="rounded-[6px] border border-border p-3 text-sm">
                  <div className="font-medium">{side.merchant}</div>
                  <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-text-secondary">
                    <dt>Amount</dt><dd className="text-text">{side.amount}</dd>
                    <dt>Date</dt><dd className="text-text">{side.date}</dd>
                    <dt>Account</dt><dd className="text-text">{side.account}</dd>
                    <dt>Source</dt><dd className="text-text">{side.source}</dd>
                  </dl>
                </div>
              );
            })}
          </div>
        </PairActions>
      ))}
    </div>
  );
}
