import type { BreakdownRow } from "@/app/lib/breakdown";
import { Disclosure } from "../Disclosure";
import { barFraction, barMaximum } from "./scale";

/**
 * One row (class diagram 2c BarRow): label, bar, share, and amount on a CSS grid; under 640 px
 * the bar drops under the label at full width. The figures are always printed, so the bar
 * never carries a number alone. A row below zero has no bar.
 */
function BarRow({ row, maximum }: { row: BreakdownRow; maximum: number }) {
  const fraction = barFraction(row.valueMinor, maximum);
  const marker = row.markerMinor !== undefined ? barFraction(row.markerMinor, maximum) : undefined;
  const fill = row.muted ? "var(--color-axis)" : "var(--color-series-1)";
  const title = `${row.label}: ${row.amount}${row.share ? `, ${row.share}` : ""}${row.markerLabel ? `. ${row.markerLabel}` : ""}`;
  return (
    <li className={`grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1 py-1.5 text-sm sm:grid-cols-[minmax(0,10rem)_minmax(40%,1fr)_auto_auto] ${row.muted ? "text-text-secondary" : ""}`}>
      <span className="min-w-0 truncate">
        {row.label}
        {row.markerLabel ? <span className="block text-xs text-text-secondary">{row.markerLabel}</span> : null}
      </span>
      <span className="col-span-3 row-start-2 sm:col-span-1 sm:row-start-1 sm:col-start-2">
        {row.noBar ? null : (
          <svg className="block h-3 w-full" role="img" aria-label={title} preserveAspectRatio="none" viewBox="0 0 100 12">
            <title>{title}</title>
            <rect x={0} y={0} width={100} height={12} rx={2} fill="var(--color-series-1-track)" />
            <rect x={0} y={0} width={fraction * 100} height={12} rx={2} fill={fill} />
            {marker !== undefined ? <rect x={Math.max(0, marker * 100 - 0.6)} y={0} width={1.2} height={12} fill="var(--color-text)" /> : null}
          </svg>
        )}
      </span>
      <span className="text-right tabular-nums text-text-secondary">{row.share ?? ""}</span>
      <span className="text-right font-medium tabular-nums whitespace-nowrap">{row.amount}</span>
    </li>
  );
}

/**
 * Ranked bars in HTML rows (class diagram 2c BarList), in the order the page gives them: the
 * shown rows, the tail in a Disclosure, then rows below zero and the muted rows.
 */
export function BarList({ rows, tail, after = [] }: { rows: BreakdownRow[]; tail?: { label: string; rows: BreakdownRow[] }; after?: BreakdownRow[] }) {
  const maximum = barMaximum([...rows, ...(tail?.rows ?? []), ...after]);
  return (
    <div>
      <ul>{rows.map((r) => <BarRow key={r.key} row={r} maximum={maximum} />)}</ul>
      {tail ? (
        <div className="mt-2">
          <Disclosure summary={tail.label}>
            <ul>{tail.rows.map((r) => <BarRow key={r.key} row={r} maximum={maximum} />)}</ul>
          </Disclosure>
        </div>
      ) : null}
      {after.length ? <ul className={tail ? "" : "mt-1"}>{after.map((r) => <BarRow key={r.key} row={r} maximum={maximum} />)}</ul> : null}
    </div>
  );
}
