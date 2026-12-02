import type { ReactNode } from "react";

export interface Column<Row> {
  key: string;
  header: string;
  align?: "left" | "right";
  render: (row: Row) => ReactNode;
}

/**
 * Any list with columns. Text left, numbers right in tabular numerals; under 640 px each row
 * becomes a stacked card whose first column is its title, so nothing scrolls sideways.
 */
export function DataTable<Row>({ columns, rows, caption, rowKey, rowAction }: { columns: Column<Row>[]; rows: Row[]; caption?: string; rowKey: (row: Row) => string; rowAction?: (row: Row) => ReactNode }) {
  const [first, ...rest] = columns;
  return (
    <div>
      <table className="hidden w-full border-collapse text-sm sm:table">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead>
          <tr className="border-b border-border text-text-secondary">
            {columns.map((c) => (
              <th key={c.key} scope="col" className={`py-2 pr-3 font-normal ${c.align === "right" ? "text-right" : "text-left"}`}>
                {c.header}
              </th>
            ))}
            {rowAction ? <th scope="col" className="py-2"><span className="sr-only">Actions</span></th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className="border-b border-border last:border-0">
              {columns.map((c) => (
                <td key={c.key} className={`py-3 pr-3 align-top ${c.align === "right" ? "text-right tabular-nums" : "text-left"}`}>
                  {c.render(row)}
                </td>
              ))}
              {rowAction ? <td className="py-3 text-right">{rowAction(row)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="flex flex-col gap-3 sm:hidden" aria-label={caption}>
        {rows.map((row) => (
          <li key={rowKey(row)} className="rounded-[8px] border border-border p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 font-medium break-words">{first.render(row)}</div>
              {rowAction ? <div className="shrink-0">{rowAction(row)}</div> : null}
            </div>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              {rest.map((c) => (
                <div key={c.key} className="contents">
                  <dt className="text-text-secondary">{c.header}</dt>
                  <dd className={`min-w-0 break-words ${c.align === "right" ? "text-right tabular-nums" : ""}`}>{c.render(row)}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </div>
  );
}
