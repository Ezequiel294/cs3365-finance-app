"use client";

import type { Account, Transaction } from "@shared/types";
import { useState, type ReactNode } from "react";
import { TransactionDetailDialog } from "./TransactionDetailDialog";

/**
 * The client part of one transaction row: the button that opens its read-only detail with
 * Delete. The row's content is rendered on the server and passed in as children.
 */
export function TransactionRow({ transaction, account, children }: { transaction: Transaction; account?: Account; children: ReactNode }) {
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
        <TransactionDetailDialog
          transaction={transaction}
          account={account}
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
