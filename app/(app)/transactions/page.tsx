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
import { getSettings } from "@/app/actions/settings";
import { combinedEstimate, costaRicaToday, estimateLine, needsRate } from "@/app/lib/combined-estimate";
import { latestRate } from "@/app/lib/fx-loader";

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
  // 005 FR-005: only a month with figures in both currencies reads the setting and the rate, in
  // parallel; the rate waits at most 2 s (research R3), and none means the unavailable line.
  let estimate: string | null = null;
  if (needsRate(summary)) {
    const [settings, rate] = await Promise.all([getSettings(), latestRate()]);
    const e = combinedEstimate(summary, rate, settings.combinedCurrency, costaRicaToday());
    estimate = e ? estimateLine(e) : null;
  }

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
          <p className={`${estimate ? "mb-1" : "mb-4"} text-sm text-text-secondary`}>
            {transactions.length} {transactions.length === 1 ? "transaction" : "transactions"}
            {summary.map((s) => (
              <span key={s.currency}>
                {" · "}
                Spent {formatMoney(s.spentMinor, s.currency)} · In {formatMoney(s.inMinor, s.currency)}
              </span>
            ))}
          </p>
          {/* The combined estimate follows the per-currency figures it combines (FR-004, S1.6). */}
          {estimate ? <p className="mb-4 text-sm text-text-secondary">{estimate}</p> : null}
          <Section>
            <TransactionTable transactions={transactions} accounts={accounts} catalog={catalog} />
          </Section>
        </>
      )}
    </>
  );
}
