"use client";

import type { Account, Transaction } from "@shared/types";
import { useState } from "react";
import { TransactionDetailDialog } from "./TransactionDetailDialog";
import { TransactionTable } from "./TransactionTable";

/** Holds the table and the transaction a row opens for its read-only detail with Delete. */
export function TransactionsClient({ transactions, accounts }: { transactions: Transaction[]; accounts: Account[] }) {
  const [selected, setSelected] = useState<Transaction | undefined>(undefined);
  // Hide a row the moment it is deleted, before the page revalidates (FR-035).
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const visible = transactions.filter((t) => !removed.has(t.id));
  const account = accounts.find((a) => a.id === selected?.accountId);

  return (
    <>
      <TransactionTable transactions={visible} accounts={accounts} onOpen={setSelected} />
      {selected ? (
        <TransactionDetailDialog
          transaction={selected}
          account={account}
          onClose={() => setSelected(undefined)}
          onDeleted={(id) => {
            setRemoved((s) => new Set(s).add(id));
            setSelected(undefined);
          }}
        />
      ) : null}
    </>
  );
}
