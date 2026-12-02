import type { BudgetProgress, BurndownSeries } from "@shared/types";
import Link from "next/link";
import { getBurndown } from "@/app/actions/budgets";
import { budgetAmount, budgetFigures, burndownTitle } from "@/app/lib/budget-labels";
import { buttonClass } from "@/app/ui/Button";
import { ChartFrame } from "@/app/ui/charts/ChartFrame";
import { LineChart } from "@/app/ui/charts/LineChart";

interface Row {
  date: string;
  spent?: number;
  pace: number;
}

function shortDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** The details of the open budget (class diagram 2d): spent to today, even pace, and limit. */
export async function BurndownSection({ progress }: { progress: BudgetProgress }) {
  const series: BurndownSeries = await getBurndown(progress.budget.id);
  const c = progress.budget.currency;
  const money = (v: number) => budgetAmount(v, c);
  const spentNow = series.cumulativeSpentMinor.at(-1) ?? 0;
  const rows: Row[] = series.dates.map((date, i) => ({ date, spent: series.cumulativeSpentMinor[i], pace: series.paceMinor[i] }));
  return (
    <div className="mt-6 flex flex-col gap-2">
      <ChartFrame<Row>
        title={burndownTitle(progress.budget.name)}
        summary={`${budgetFigures(progress)}.`}
        rows={rows}
        rowKey={(r) => r.date}
        columns={[
          { key: "date", header: "Date", render: (r) => shortDate(r.date) },
          { key: "spent", header: "Spent so far", align: "right", render: (r) => (r.spent === undefined ? "—" : money(r.spent)) },
          { key: "pace", header: "Even pace", align: "right", render: (r) => money(r.pace) },
        ]}
      >
        <LineChart
          ariaLabel={`${burndownTitle(progress.budget.name)}. ${budgetFigures(progress)}.`}
          xLabels={series.dates.map(shortDate)}
          series={[
            { label: `Spent ${money(spentNow)}`, values: series.cumulativeSpentMinor, role: "main" },
            { label: "Even pace", values: series.paceMinor, role: "context" },
          ]}
          limit={{ value: series.limitMinor, label: `Limit ${money(series.limitMinor)}` }}
          format={money}
        />
      </ChartFrame>
      <Link href="/budgets" className={buttonClass("link", "self-start")}>
        Close details
      </Link>
    </div>
  );
}
