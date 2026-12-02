import { listAccounts } from "@/app/actions/accounts";
import { accountRow } from "@/app/lib/account-row";
import { ButtonLink } from "@/app/ui/Button";
import { DataTable } from "@/app/ui/DataTable";
import { EmptyState } from "@/app/ui/EmptyState";
import { PageHeader } from "@/app/ui/PageHeader";
import { Section } from "@/app/ui/Section";
import { AccountButton } from "./AccountButton";

const NONE = <span className="text-text-secondary">—</span>;

/**
 * The Accounts page (class diagram 2d "Accounts"), rendered on the server. Only the "Add an
 * account" and "Edit" buttons with their AccountDialog run in the browser (Constitution III, T178).
 */
export default async function AccountsPage() {
  const accounts = await listAccounts();

  return (
    <>
      <PageHeader title="Accounts" primaryAction={<AccountButton variant="primary">Add an account</AccountButton>} />
      {accounts.length === 0 ? (
        <EmptyState
          title="No accounts yet"
          body="Add the accounts your statements and bank emails come from."
          actions={<AccountButton variant="primary">Add an account</AccountButton>}
        />
      ) : (
        <Section>
          <DataTable
            caption="Your accounts"
            rowKey={(r) => r.account.id}
            rows={accounts.map((account) => ({ account, ...accountRow(account) }))}
            columns={[
              { key: "name", header: "Name", render: (r) => r.name },
              { key: "bank", header: "Bank", render: (r) => r.bank },
              { key: "currency", header: "Currency", render: (r) => r.currency },
              { key: "iban", header: "IBAN", render: (r) => (r.iban ? <span className="font-mono text-xs">{r.iban}</span> : NONE) },
              { key: "cards", header: "Cards", render: (r) => (r.cards ? <span className="font-mono text-xs">{r.cards}</span> : NONE) },
            ]}
            rowAction={(r) => (
              <AccountButton variant="link" account={r.account}>
                Edit
              </AccountButton>
            )}
          />
        </Section>
      )}
      <p className="mt-4 text-xs text-text-secondary">
        Bank alert emails name a card, so the cards here are how an alert finds its account.{" "}
        <ButtonLink href="/import" variant="link">
          Import a statement
        </ButtonLink>
      </p>
    </>
  );
}
