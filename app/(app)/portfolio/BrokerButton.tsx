"use client";

import type { Broker } from "@shared/types";
import { useState } from "react";
import { Button, type ButtonVariant } from "@/app/ui/Button";
import { BrokerFeesForm } from "./BrokerFeesForm";

/** "Add a broker" (or "Edit fees" for `broker`): opens BrokerFeesForm from the server-rendered page. */
export function BrokerButton({ broker, variant, children }: { broker?: Broker; variant: ButtonVariant; children: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)}>
        {children}
      </Button>
      {open ? <BrokerFeesForm key={broker ? `${broker.id}-${broker.version}` : "new"} broker={broker} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
