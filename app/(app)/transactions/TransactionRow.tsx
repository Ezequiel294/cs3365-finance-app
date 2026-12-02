"use client";

import type { Account, Catalog, Transaction } from "@shared/types";
import { useState, type ReactNode } from "react";
import { TransactionDialog } from "./TransactionDialog";

/**
 * The client part of one transaction row: the button that opens TransactionDialog (edit and
 * Delete). The row's content is rendered on the server and passed in as children.
 */
export function TransactionRow({ transaction, account, catalog, children }: { transaction: Transaction; account?: Account; catalog: Catalog; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  // Hide the row the moment it is deleted, before the page re-renders (FR-035).
  const [deleted, setDeleted] = useState(false);
  if (deleted) return null;
  return (
    <li>
      <button type="button" onClick={() => setOpen(true)} className="flex w-full items-start justify-between gap-3 py-3 text-left hover:bg-page">
        {children}
      </button>
      {open ? (
        <TransactionDialog
          transaction={transaction}
          account={account}
          catalog={catalog}
          onClose={() => setOpen(false)}
          onDeleted={() => {
            setDeleted(true);
            setOpen(false);
          }}
        />
      ) : null}
    </li>
  );
}
