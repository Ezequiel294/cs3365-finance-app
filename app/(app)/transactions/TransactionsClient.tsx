"use client";

import type { Account, Transaction } from "@shared/types";
import { useState } from "react";
import { Dialog } from "@/app/ui/Dialog";
import { Money } from "@/app/ui/Money";
import { KIND_LABEL } from "./kind-labels";
import { TransactionTable } from "./TransactionTable";

/**
 * Holds the table and the transaction a row opens. The read-only detail here grows a Delete
 * button in US5 (TransactionDetailDialog).
 */
export function TransactionsClient({ transactions, accounts }: { transactions: Transaction[]; accounts: Account[] }) {
  const [selected, setSelected] = useState<Transaction | undefined>(undefined);
  const account = accounts.find((a) => a.id === selected?.accountId);

  return (
    <>
      <TransactionTable transactions={transactions} accounts={accounts} onOpen={setSelected} />
      <Dialog open={Boolean(selected)} onClose={() => setSelected(undefined)} title="Transaction">
        {selected ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-text-secondary">Date</dt>
            <dd>{selected.localDate}</dd>
            <dt className="text-text-secondary">Account</dt>
            <dd>{account?.name ?? selected.accountId}</dd>
            <dt className="text-text-secondary">Amount</dt>
            <dd>
              <Money cents={selected.direction === "in" ? selected.amountMinor : -selected.amountMinor} currency={selected.currency} />
            </dd>
            <dt className="text-text-secondary">Money</dt>
            <dd>{selected.direction === "in" ? "In" : "Out"}</dd>
            <dt className="text-text-secondary">Type</dt>
            <dd>{KIND_LABEL[selected.kind]}</dd>
            <dt className="text-text-secondary">Merchant or description</dt>
            <dd>{selected.merchantRaw || "—"}</dd>
            <dt className="text-text-secondary">Sources</dt>
            <dd>{selected.sources.join(", ")}</dd>
          </dl>
        ) : null}
      </Dialog>
    </>
  );
}
