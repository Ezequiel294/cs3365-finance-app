import type { ReactNode } from "react";
import { DataTable, type Column } from "../DataTable";
import { Disclosure } from "../Disclosure";

/**
 * Every chart (class diagram 2c): an h3 title, a one-sentence summary that states what the
 * chart shows, the chart, and "Show as table" with the same numbers.
 */
export function ChartFrame<Row>({ title, summary, children, columns, rows, rowKey }: { title: string; summary: string; children: ReactNode; columns: Column<Row>[]; rows: Row[]; rowKey: (row: Row) => string }) {
  return (
    <section className="rounded-[8px] border border-border bg-surface p-4" aria-label={title}>
      <h3 className="text-base font-semibold">{title}</h3>
      <p className="mt-1 mb-3 text-sm text-text-secondary">{summary}</p>
      {children}
      <div className="mt-3">
        <Disclosure summary="Show as table">
          <DataTable columns={columns} rows={rows} rowKey={rowKey} caption={title} />
        </Disclosure>
      </div>
    </section>
  );
}
