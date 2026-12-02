import { formatMoney } from "@shared/money";
import { listAccounts } from "@/app/actions/accounts";
import { listTransactions } from "@/app/actions/transactions";
import { listCatalog } from "@/app/actions/catalog";
import { EmptyState } from "@/app/ui/EmptyState";
import { MonthPicker } from "@/app/ui/MonthPicker";
import { PageHeader } from "@/app/ui/PageHeader";
import { Section } from "@/app/ui/Section";
import { TransactionTable } from "./TransactionTable";
import { summarize } from "@/app/lib/transaction-summary";

function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

export default async function TransactionsPage({ searchParams }: PageProps<"/transactions">) {
  const params = await searchParams;
  const currentMonth = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica" }).format(new Date()).slice(0, 7);
  const requested = typeof params.month === "string" ? params.month : undefined;
  let month = requested ?? currentMonth;

  const [accounts, catalog] = await Promise.all([listAccounts(), listCatalog()]);
  let { from, to } = monthRange(month);
  let { transactions, latestMonthWithData } = await listTransactions(from, to);

  // Open the latest month with data when the current month is empty and none was requested (rule 5).
  if (!requested && transactions.length === 0 && latestMonthWithData && latestMonthWithData !== month) {
    month = latestMonthWithData;
    ({ from, to } = monthRange(month));
    ({ transactions } = await listTransactions(from, to));
  }

  const summary = summarize(transactions);

  return (
    <>
      <PageHeader title="Transactions">
        <MonthPicker month={month} currentMonth={currentMonth} basePath="/transactions" />
      </PageHeader>

      {transactions.length === 0 ? (
        latestMonthWithData ? (
          <EmptyState
            title={`No transactions in ${monthLabel(month)}`}
            body={`Your latest transactions are in ${monthLabel(latestMonthWithData)}.`}
          />
        ) : (
          <EmptyState
            title="Nothing to show yet"
            body="Add a transaction, import a statement, or connect Gmail to see it here."
          />
        )
      ) : (
        <>
          <p className="mb-4 text-sm text-text-secondary">
            {transactions.length} {transactions.length === 1 ? "transaction" : "transactions"}
            {summary.map((s) => (
              <span key={s.currency}>
                {" · "}
                Spent {formatMoney(s.spentMinor, s.currency)} · In {formatMoney(s.inMinor, s.currency)}
              </span>
            ))}
          </p>
          <Section>
            <TransactionTable transactions={transactions} accounts={accounts} catalog={catalog} />
          </Section>
        </>
      )}
    </>
  );
}
