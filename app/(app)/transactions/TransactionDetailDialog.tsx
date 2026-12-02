"use client";

import { formatMoney } from "@shared/money";
import type { Account, Transaction } from "@shared/types";
import { useState, useTransition } from "react";
import { deleteTransaction } from "@/app/actions/transactions";
import { Button } from "@/app/ui/Button";
import { ConfirmDialog } from "@/app/ui/ConfirmDialog";
import { Dialog } from "@/app/ui/Dialog";
import { Money } from "@/app/ui/Money";
import { useToast } from "@/app/ui/Toast";
import { KIND_LABEL } from "./kind-labels";

/** Read-only detail with Delete (FR-034, FR-034a). No field is editable in this feature. */
export function TransactionDetailDialog({ transaction, account, onClose, onDeleted }: { transaction: Transaction; account?: Account; onClose: () => void; onDeleted: (id: string) => void }) {
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const label = transaction.merchantRaw || KIND_LABEL[transaction.kind];
  const dateLabel = formatDate(transaction.localDate);

  function confirmDelete() {
    start(async () => {
      const result = await deleteTransaction(transaction.id, transaction.version);
      if (result.ok) {
        toast("Transaction deleted", "positive");
        onDeleted(transaction.id);
      } else {
        setConfirming(false);
        toast(result.message, "negative");
      }
    });
  }

  return (
    <>
      <Dialog
        open={!confirming}
        onClose={onClose}
        title="Transaction"
        footer={<Button variant="destructive" onClick={() => setConfirming(true)}>Delete</Button>}
      >
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-text-secondary">Date</dt>
          <dd>{dateLabel}</dd>
          <dt className="text-text-secondary">Account</dt>
          <dd>{account?.name ?? transaction.accountId}</dd>
          <dt className="text-text-secondary">Amount</dt>
          <dd>
            <Money cents={transaction.direction === "in" ? transaction.amountMinor : -transaction.amountMinor} currency={transaction.currency} />
          </dd>
          <dt className="text-text-secondary">Money</dt>
          <dd>{transaction.direction === "in" ? "In" : "Out"}</dd>
          <dt className="text-text-secondary">Type</dt>
          <dd>{KIND_LABEL[transaction.kind]}</dd>
          <dt className="text-text-secondary">Merchant or description</dt>
          <dd>{transaction.merchantRaw || "—"}</dd>
          <dt className="text-text-secondary">Sources</dt>
          <dd>{transaction.sources.join(", ")}</dd>
        </dl>
      </Dialog>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={confirmDelete}
        pending={pending}
        title="Delete this transaction?"
        consequence={`${formatMoney(transaction.amountMinor, transaction.currency)} · ${label} · ${dateLabel}. It is removed from every list and total.`}
        confirmLabel="Delete"
      />
    </>
  );
}

function formatDate(localDate: string): string {
  const [y, m, d] = localDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}
