import Link from "next/link";
import { getProgress } from "@/app/actions/budgets";
import { listReview } from "@/app/actions/review";
import { AnalyticsLoader } from "@/app/lib/analytics-loader";
import { categoryView, tagView } from "@/app/lib/breakdown";
import { lastSix } from "@/app/lib/cashflow";
import { budgetStrip } from "@/app/lib/budget-strip";
import { footnote, otherCurrencyNotice, tiles } from "@/app/lib/dashboard-labels";
import { dashboardRange, dashboardView, monthRow } from "@/app/lib/dashboard-view";
import { buttonClass } from "@/app/ui/Button";
import { Delta } from "@/app/ui/Delta";
import { EmptyState } from "@/app/ui/EmptyState";
import { MonthPicker } from "@/app/ui/MonthPicker";
import { PageHeader } from "@/app/ui/PageHeader";
import { StatTile } from "@/app/ui/StatTile";
import { CurrencySwitch } from "./CurrencySwitch";
import { BudgetStrip } from "./BudgetStrip";
import { MonthsChart } from "./MonthsChart";
import { PageTabs } from "./PageTabs";
import { SpendingBreakdown, type GroupBy } from "./SpendingBreakdown";

/** A tile value that shrinks to the small size on phones rather than wrap or be cut off (FR-025). */
function Value({ children }: { children: React.ReactNode }) {
  return <span className="block truncate text-lg whitespace-nowrap sm:text-2xl">{children}</span>;
}

/**
 * Dashboard (class diagram 2d, 004-S01a, 04-S01, 04-S03, 04-S06): the month's Spent, Money in,
 * Left over, and To review in one currency, where the money went beside the budgets, then the
 * last six months; rendered on every request (research R9).
 */
export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const params = await searchParams;
  const now = new Date();
  const range = dashboardRange(now);
  const [summary, review] = await Promise.all([AnalyticsLoader.monthlyTotals(range.from, range.to), listReview()]);
  let view = dashboardView(summary, params, now);
  let months = summary.months;
  if (view.extraRange) {
    // A month older than the twelve loaded (research R5).
    const extra = await AnalyticsLoader.monthlyTotals(view.extraRange.from, view.extraRange.to);
    view = dashboardView(summary, params, now, extra);
    months = [...months, ...extra.months];
  }

  if (view.empty) {
    return (
      <>
        <PageHeader title="Dashboard" />
        <div className="-mt-3 mb-4">
          <PageTabs current="spending" />
        </div>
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

  const keep: Record<string, string> = { month: view.month, currency: view.currency, ...(params.groupBy === "tag" ? { groupBy: "tag" } : {}) };
  const row = monthRow(months, view.month, view.currency);
  const t = tiles(row, review.count);
  const groupBy: GroupBy = params.groupBy === "tag" ? "tag" : "category";
  // The breakdown of `groupBy` and 003's progress, in parallel (04-S01a sequence).
  const [breakdownView, progress] = await Promise.all([
    groupBy === "tag"
      ? AnalyticsLoader.spendingByTag(view.month, view.currency).then((b) => tagView(b, row.expenseMinor))
      : AnalyticsLoader.spendingByCategory(view.month, view.currency).then((b) => categoryView(b, review.count)),
    getProgress(),
  ]);

  return (
    <>
      <PageHeader title="Dashboard" />
      <div className="-mt-3 mb-4">
        <div className="mb-2">
          <PageTabs current="spending" currency={view.showSwitch ? view.currency : undefined} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <MonthPicker month={view.month} currentMonth={view.currentMonth} earliestMonth={view.earliestMonth} basePath="/dashboard" params={keep} />
          {view.showSwitch ? <CurrencySwitch currency={view.currency} basePath="/dashboard" params={keep} /> : null}
        </div>
        {view.otherCurrencyHasData ? <p className="mt-1 text-xs text-text-secondary">{otherCurrencyNotice(view.currency, view.month)}</p> : null}
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:mb-6 lg:grid-cols-4 lg:gap-3">
        <StatTile dense label="Spent" value={<Value>{t.spent}</Value>} />
        <StatTile dense label="Money in" value={<Value>{t.moneyIn}</Value>} />
        <StatTile dense label="Left over" value={<Value><Delta amountMinor={t.leftOverMinor} currency={view.currency} /></Value>} />
        <Link href="/review" className="rounded-[8px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent" aria-label={`To review: ${t.toReview}. Open Review`}>
          <StatTile dense label="To review" value={<Value>{t.toReview}</Value>} caption={t.toReviewCaption} />
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SpendingBreakdown view={breakdownView} groupBy={groupBy} params={{ month: view.month, currency: view.currency }} />
        <BudgetStrip view={budgetStrip(progress.budgets, view.currency)} />
      </div>

      <div className="mt-4">
        <MonthsChart
          title="Last 6 months"
          series={lastSix(months, view.month, view.currency)}
          currency={view.currency}
          footer={
            <p className="mt-3 text-sm">
              <Link href={`/cashflow?currency=${view.currency}`} className="text-accent underline-offset-2 hover:underline">
                See 12 months
              </Link>
            </p>
          }
        />
      </div>

      <p className="mt-6 text-xs text-text-secondary">{footnote(view.currency)}</p>
    </>
  );
}
