import type { Currency, MonthTotal } from "@shared/types";
import { formatMoney } from "@shared/money";
import type { MonthSeries } from "@/app/lib/cashflow";
import { monthLabel } from "@/app/lib/dashboard-labels";
import { ChartFrame } from "@/app/ui/charts/ChartFrame";
import { ColumnChart } from "@/app/ui/charts/ColumnChart";
import type { Column } from "@/app/ui/DataTable";
import { DataTable } from "@/app/ui/DataTable";
import { Delta } from "@/app/ui/Delta";

export function monthColumns(currency: Currency): Column<MonthTotal>[] {
  return [
    { key: "month", header: "Month", render: (m) => monthLabel(m.month) },
    { key: "in", header: "Money in", align: "right", render: (m) => formatMoney(m.incomeMinor, currency) },
    { key: "spent", header: "Spent", align: "right", render: (m) => formatMoney(m.expenseMinor, currency) },
    { key: "left", header: "Left over", align: "right", render: (m) => <Delta amountMinor={m.incomeMinor - m.expenseMinor} currency={currency} /> },
  ];
}

/**
 * Money in (slot 1) and spending (slot 2) by month (class diagram 2c, 04-S06), in a ChartFrame
 * with "Show as table"; with fewer than three months, the "Trends appear…" message and the
 * table instead of a chart (FR-023).
 */
export function MonthsChart({ title, series, currency, footer }: { title: string; series: MonthSeries; currency: Currency; footer?: React.ReactNode }) {
  const rows = [...series.months].reverse();
  const columns = monthColumns(currency);
  if (!series.showChart) {
    return (
      <section className="rounded-[8px] border border-border bg-surface p-4" aria-label={title}>
        <h3 className="text-base font-semibold">{title}</h3>
        <p className="mt-1 mb-3 text-sm text-text-secondary">{series.trendMessage}</p>
        <DataTable columns={columns} rows={rows} rowKey={(m) => m.month} caption={title} />
        {footer}
      </section>
    );
  }
  const first = series.months[0].month;
  const last = series.months[series.months.length - 1].month;
  return (
    <ChartFrame title={title} summary={`Money in and spending for each month from ${monthLabel(first)} to ${monthLabel(last)}.`} columns={columns} rows={rows} rowKey={(m) => m.month}>
      <ColumnChart
        months={series.months.map((m) => m.month)}
        currency={currency}
        ariaLabel={`${title}: money in and spending by month`}
        series={[
          { label: "Money in", seriesSlot: 1, valuesMinor: series.months.map((m) => m.incomeMinor) },
          { label: "Spending", seriesSlot: 2, valuesMinor: series.months.map((m) => m.expenseMinor) },
        ]}
      />
      {footer}
    </ChartFrame>
  );
}
