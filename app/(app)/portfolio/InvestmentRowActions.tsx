"use client";

import type { Broker, Holding, InvestmentTransaction } from "@shared/types";
import { useState, useTransition } from "react";
import { removeInvestment } from "@/app/actions/investments";
import { TRANSACTION_REMOVED, removeConfirm } from "@/app/lib/portfolio-labels";
import { Button } from "@/app/ui/Button";
import { ConfirmDialog } from "@/app/ui/ConfirmDialog";
import { useToast } from "@/app/ui/Toast";
import { InvestmentForm } from "./InvestmentForm";

/**
 * A Transactions row's actions: Edit opens InvestmentForm to correct it (07-S01); Remove asks
 * first, naming the type, amount, date, and broker, then removes it or shows why it cannot be
 * removed (07-S07). The page's figures are revalidated by the action, without a reload.
 */
export function InvestmentRowActions({ transaction, brokers, holdings, today }: { transaction: InvestmentTransaction; brokers: Broker[]; holdings: Pick<Holding, "brokerId" | "ticker" | "assetClass">[]; today: string }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const confirm = removeConfirm({
    type: transaction.type,
    amountCents: transaction.amountCents ?? transaction.grossCents ?? 0,
    localDate: transaction.localDate,
    brokerName: brokers.find((b) => b.id === transaction.brokerId)?.name ?? "",
  });

  function remove() {
    start(async () => {
      const r = await removeInvestment(transaction.id, transaction.version);
      setRemoving(false);
      toast(r.ok ? TRANSACTION_REMOVED : r.message, r.ok ? "positive" : "negative");
    });
  }

  return (
    <>
      <Button variant="link" onClick={() => setEditing(true)}>
        Edit
      </Button>
      <Button variant="link" onClick={() => setRemoving(true)}>
        Remove
      </Button>
      {editing ? <InvestmentForm key={`${transaction.id}-${transaction.version}`} brokers={brokers} holdings={holdings} today={today} correcting={transaction} onClose={() => setEditing(false)} /> : null}
      <ConfirmDialog open={removing} onClose={() => setRemoving(false)} onConfirm={remove} title={confirm.title} consequence={confirm.consequence} confirmLabel={confirm.confirmLabel} pending={pending} />
    </>
  );
}
