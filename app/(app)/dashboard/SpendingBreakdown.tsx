import Link from "next/link";
import type { BreakdownRow, BreakdownView } from "@/app/lib/breakdown";
import { BarList } from "@/app/ui/charts/BarList";
import { ChartFrame } from "@/app/ui/charts/ChartFrame";
import type { Column } from "@/app/ui/DataTable";
import { Tabs } from "@/app/ui/Tabs";

export type GroupBy = "category" | "tag";

const columns = (groupBy: GroupBy): Column<BreakdownRow>[] => [
  { key: "label", header: groupBy === "tag" ? "Tag" : "Category", render: (r) => r.label },
  groupBy === "tag"
    ? { key: "limit", header: "Limit", align: "right", render: (r) => r.markerLabel?.replace("Limit ", "") ?? "" }
    : { key: "share", header: "Share", align: "right", render: (r) => r.share ?? "" },
  { key: "amount", header: "Amount", align: "right", render: (r) => r.amount },
];

/**
 * "Where the money went" (class diagram 2d, 04-S01, 04-S03): the "Category | Tag" tabs as links
 * that keep the month and currency, the headline or the tag note as the frame's summary, the
 * not-filed or untagged line, the BarList, and "Show as table" with the same figures.
 */
export function SpendingBreakdown({ view, groupBy, params }: { view: BreakdownView; groupBy: GroupBy; params: Record<string, string> }) {
  const href = (g: GroupBy) => `/dashboard?${new URLSearchParams({ ...params, groupBy: g }).toString()}`;
  const tabs = (
    <div className="mb-3">
      <Tabs label="Group by" basePath="/dashboard" current={groupBy} items={[{ label: "Category", value: "category", href: href("category") }, { label: "Tag", value: "tag", href: href("tag") }]} />
    </div>
  );
  const all = [...view.rows, ...(view.tail?.rows ?? []), ...view.after];
  if (view.empty) {
    return (
      <section className="rounded-[8px] border border-border bg-surface p-4" aria-label="Where the money went">
        <h3 className="text-base font-semibold">Where the money went</h3>
        <p className="mt-1 mb-3 text-sm text-text-secondary">{view.headline}</p>
        {tabs}
      </section>
    );
  }
  return (
    <ChartFrame title="Where the money went" summary={view.headline} columns={columns(groupBy)} rows={all} rowKey={(r) => r.key}>
      {tabs}
      {view.notFiled ? (
        <p className="mb-3 text-sm">
          <Link href="/review" className="text-accent underline-offset-2 hover:underline">
            {view.notFiled}
          </Link>
        </p>
      ) : null}
      {view.untagged ? <p className="mb-3 text-sm text-text-secondary">{view.untagged}</p> : null}
      <BarList rows={view.rows} tail={view.tail} after={view.after} />
    </ChartFrame>
  );
}
