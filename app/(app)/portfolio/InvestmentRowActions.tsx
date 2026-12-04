"use client";

import type { Broker, Holding, InvestmentTransaction } from "@shared/types";
import { useState } from "react";
import { Button } from "@/app/ui/Button";
import { InvestmentForm } from "./InvestmentForm";

/** A Transactions row's actions: Edit opens InvestmentForm to correct it (07-S01). */
export function InvestmentRowActions({ transaction, brokers, holdings, today }: { transaction: InvestmentTransaction; brokers: Broker[]; holdings: Pick<Holding, "brokerId" | "ticker" | "assetClass">[]; today: string }) {
  const [editing, setEditing] = useState(false);
  return (
    <>
      <Button variant="link" onClick={() => setEditing(true)}>
        Edit
      </Button>
      {editing ? <InvestmentForm key={`${transaction.id}-${transaction.version}`} brokers={brokers} holdings={holdings} today={today} correcting={transaction} onClose={() => setEditing(false)} /> : null}
    </>
  );
}
