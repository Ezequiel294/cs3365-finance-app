"use client";

import type { Account } from "@shared/types";
import { BANK_NAMES } from "@shared/types";
import { useState } from "react";
import { Button, ButtonLink } from "@/app/ui/Button";
import { DataTable } from "@/app/ui/DataTable";
import { EmptyState } from "@/app/ui/EmptyState";
import { PageHeader } from "@/app/ui/PageHeader";
import { Section } from "@/app/ui/Section";
import { accountDialogKey } from "@/app/lib/account-form";
import { AccountDialog } from "./AccountDialog";
import { groupIban, maskedCard } from "./formatting";

/** The Accounts page body (class diagram 2d "Accounts"). */
export function AccountsClient({ accounts }: { accounts: Account[] }) {
  const [editing, setEditing] = useState<Account | undefined>(undefined);
  const [adding, setAdding] = useState(false);

  const header = (
    <PageHeader title="Accounts" primaryAction={<Button variant="primary" onClick={() => setAdding(true)}>Add an account</Button>} />
  );

  return (
    <>
      {header}
      {accounts.length === 0 ? (
        <EmptyState
          title="No accounts yet"
          body="Add the accounts your statements and bank emails come from."
          actions={<Button variant="primary" onClick={() => setAdding(true)}>Add an account</Button>}
        />
      ) : (
        <Section>
          <DataTable
            caption="Your accounts"
            rowKey={(a) => a.id}
            rows={accounts}
            columns={[
              { key: "name", header: "Name", render: (a) => a.name },
              { key: "bank", header: "Bank", render: (a) => BANK_NAMES[a.bank] },
              { key: "currency", header: "Currency", render: (a) => a.currency },
              { key: "iban", header: "IBAN", render: (a) => (a.iban ? <span className="font-mono text-xs">{groupIban(a.iban)}</span> : <span className="text-text-secondary">—</span>) },
              { key: "cards", header: "Cards", render: (a) => (a.cardLast4s.length ? <span className="font-mono text-xs">{a.cardLast4s.map(maskedCard).join("  ")}</span> : <span className="text-text-secondary">—</span>) },
            ]}
            rowAction={(a) => (
              <Button variant="link" onClick={() => setEditing(a)}>
                Edit
              </Button>
            )}
          />
        </Section>
      )}
      <AccountDialog key={accountDialogKey(undefined)} open={adding} onClose={() => setAdding(false)} />
      {/* Keyed by account, so editing a BN or USD account starts from its own bank and currency. */}
      {editing ? <AccountDialog key={accountDialogKey(editing)} open account={editing} onClose={() => setEditing(undefined)} /> : null}
      <p className="mt-4 text-xs text-text-secondary">
        Bank alert emails name a card, so the cards here are how an alert finds its account.{" "}
        <ButtonLink href="/import" variant="link">
          Import a statement
        </ButtonLink>
      </p>
    </>
  );
}
