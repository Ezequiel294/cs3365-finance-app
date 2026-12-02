import Link from "next/link";
import { AnalyticsLoader } from "@/app/lib/analytics-loader";
import { cashflowView } from "@/app/lib/cashflow";
import { footnote } from "@/app/lib/dashboard-labels";
import { dashboardRange, dashboardView } from "@/app/lib/dashboard-view";
import { buttonClass } from "@/app/ui/Button";
import { DataTable } from "@/app/ui/DataTable";
import { Delta } from "@/app/ui/Delta";
import { EmptyState } from "@/app/ui/EmptyState";
import { PageHeader } from "@/app/ui/PageHeader";
import { StatTile } from "@/app/ui/StatTile";
import { CurrencySwitch } from "../dashboard/CurrencySwitch";
import { MonthsChart, monthColumns } from "../dashboard/MonthsChart";
import { PageTabs } from "../dashboard/PageTabs";

function Value({ children }: { children: React.ReactNode }) {
  return <span className="block truncate text-lg whitespace-nowrap sm:text-2xl">{children}</span>;
}

/**
 * Money in and out (class diagram 2d, 04-S06): income and spending side by side for the months
 * from the first with data to the current one, up to twelve, in the dashboard's currency.
 */
export default async function CashflowPage({ searchParams }: PageProps<"/cashflow">) {
  const params = await searchParams;
  const now = new Date();
  const range = dashboardRange(now);
  const summary = await AnalyticsLoader.monthlyTotals(range.from, range.to);
  // The dashboard's currency rule and switch (research R8); its month choice is not used here.
  const pick = dashboardView(summary, { currency: params.currency }, now);
  const v = cashflowView(summary, pick.currency, now);

  const header = (
    <>
      <PageHeader title="Money in and out" />
      <div className="-mt-3 mb-4 flex flex-col gap-2">
        <PageTabs current="cashflow" currency={pick.showSwitch ? pick.currency : undefined} />
        {pick.showSwitch ? <CurrencySwitch currency={pick.currency} basePath="/cashflow" /> : null}
      </div>
    </>
  );

  if (v.empty) {
    return (
      <>
        {header}
        <EmptyState
          title="Nothing to show yet"
          body="Import a statement, connect Gmail, or add a transaction to see where your money goes."
          actions={
            <>
              <Link href="/import" className={buttonClass("primary")}>
                Import a statement
              </Link>
              <Link href="/connections" className={buttonClass("secondary")}>
                Connect Gmail
              </Link>
            </>
          }
        />
      </>
    );
  }

  return (
    <>
      {header}
      <div className="mb-6 grid grid-cols-2 gap-2 lg:grid-cols-3 lg:gap-3">
        <StatTile label="Money in" value={<Value>{v.totals.moneyIn}</Value>} caption={v.range} />
        <StatTile label="Spent" value={<Value>{v.totals.spent}</Value>} caption={v.range} />
        <StatTile label="Left over" value={<Value><Delta amountMinor={v.totals.leftOverMinor} currency={pick.currency} /></Value>} caption={v.range} />
      </div>
      <MonthsChart title="Money in and spending by month" series={v} currency={pick.currency} />
      {v.showChart ? (
        <section className="mt-4 rounded-[8px] border border-border bg-surface p-4" aria-labelledby="by-month">
          <h3 id="by-month" className="mb-2 text-base font-semibold">
            By month
          </h3>
          <DataTable columns={monthColumns(pick.currency)} rows={v.table} rowKey={(m) => m.month} caption="By month" />
        </section>
      ) : null}
      <p className="mt-6 text-xs text-text-secondary">{footnote(pick.currency)}</p>
    </>
  );
}
