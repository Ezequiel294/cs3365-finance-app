"use client";

import type { Account } from "@shared/types";
import { useState } from "react";
import { accountDialogKey } from "@/app/lib/account-form";
import { Button, type ButtonVariant } from "@/app/ui/Button";
import { AccountDialog } from "./AccountDialog";

/**
 * The client part of the Accounts page: a button that opens `AccountDialog`, to add an account
 * or to edit `account`. The header, empty state, and table are rendered on the server
 * (Constitution III, T178).
 */
export function AccountButton({ account, variant, children }: { account?: Account; variant: ButtonVariant; children: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)}>
        {children}
      </Button>
      {/* Keyed by account, so editing a BN or USD account starts from its own bank and currency. */}
      {open ? <AccountDialog key={accountDialogKey(account)} open account={account} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
