import Link from "next/link";

function shift(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function label(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

const ARROW = "min-h-11 min-w-11 inline-flex items-center justify-center rounded-[6px] border border-border";

/**
 * "‹ Oct 2026 ›" (class diagram 2b): the next arrow is disabled on the current month and the
 * previous one on `earliestMonth` when given. `params` are the page's other search parameters,
 * kept in both links (004 FR-003).
 */
export function MonthPicker({ month, currentMonth, basePath, earliestMonth, params = {} }: { month: string; currentMonth: string; basePath: string; earliestMonth?: string | null; params?: Record<string, string | undefined> }) {
  const prev = shift(month, -1);
  const next = shift(month, 1);
  const atCurrent = month >= currentMonth;
  const atEarliest = earliestMonth ? month <= earliestMonth : false;
  const href = (m: string) => {
    const q = new URLSearchParams();
    q.set("month", m);
    for (const [k, v] of Object.entries(params)) if (v !== undefined && k !== "month") q.set(k, v);
    return `${basePath}?${q.toString()}`;
  };
  return (
    <div className="inline-flex items-center gap-2 text-sm">
      {atEarliest ? (
        <span aria-disabled className={`${ARROW} text-axis`} aria-label="Previous month">
          ‹
        </span>
      ) : (
        <Link href={href(prev)} className={ARROW} aria-label={`Previous month, ${label(prev)}`}>
          ‹
        </Link>
      )}
      <span className="min-w-28 text-center font-medium">{label(month)}</span>
      {atCurrent ? (
        <span aria-disabled className={`${ARROW} text-axis`} aria-label="Next month">
          ›
        </span>
      ) : (
        <Link href={href(next)} className={ARROW} aria-label={`Next month, ${label(next)}`}>
          ›
        </Link>
      )}
    </div>
  );
}
