"use client";

import type { Broker, Holding } from "@shared/types";
import { useState } from "react";
import { Button, type ButtonVariant } from "@/app/ui/Button";
import { InvestmentForm } from "./InvestmentForm";

/** "Record a transaction": opens InvestmentForm from the server-rendered page (research R12). */
export function RecordInvestmentButton({ brokers, holdings, today, variant = "primary" }: { brokers: Broker[]; holdings: Pick<Holding, "brokerId" | "ticker" | "assetClass">[]; today: string; variant?: ButtonVariant }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)}>
        Record a transaction
      </Button>
      {open ? <InvestmentForm brokers={brokers} holdings={holdings} today={today} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
