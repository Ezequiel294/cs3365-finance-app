import Link from "next/link";
import type { BreakdownRow, BreakdownView } from "@/app/lib/breakdown";
import { BarList } from "@/app/ui/charts/BarList";
import { ChartFrame } from "@/app/ui/charts/ChartFrame";
import type { Column } from "@/app/ui/DataTable";

const COLUMNS: Column<BreakdownRow>[] = [
  { key: "label", header: "Category", render: (r) => r.label },
  { key: "share", header: "Share", align: "right", render: (r) => r.share ?? "" },
  { key: "amount", header: "Amount", align: "right", render: (r) => r.amount },
];

/**
 * "Where the money went" (class diagram 2d, 04-S01): the headline as the frame's summary, the
 * not-filed line linking to Review, the BarList, and "Show as table" with the same figures.
 */
export function SpendingBreakdown({ view }: { view: BreakdownView }) {
  const all = [...view.rows, ...(view.tail?.rows ?? []), ...view.after];
  if (view.empty) {
    return (
      <section className="rounded-[8px] border border-border bg-surface p-4" aria-label="Where the money went">
        <h3 className="text-base font-semibold">Where the money went</h3>
        <p className="mt-1 text-sm text-text-secondary">{view.headline}</p>
      </section>
    );
  }
  return (
    <ChartFrame title="Where the money went" summary={view.headline} columns={COLUMNS} rows={all} rowKey={(r) => r.key}>
      {view.notFiled ? (
        <p className="-mt-2 mb-3 text-sm">
          <Link href="/review" className="text-accent underline-offset-2 hover:underline">
            {view.notFiled}
          </Link>
        </p>
      ) : null}
      <BarList rows={view.rows} tail={view.tail} after={view.after} />
    </ChartFrame>
  );
}
