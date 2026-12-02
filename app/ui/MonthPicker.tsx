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

/** "‹ Oct 2026 ›"; the next arrow is disabled on the current month (class diagram 2b). */
export function MonthPicker({ month, currentMonth, basePath }: { month: string; currentMonth: string; basePath: string }) {
  const prev = shift(month, -1);
  const next = shift(month, 1);
  const atCurrent = month >= currentMonth;
  return (
    <div className="inline-flex items-center gap-2 text-sm">
      <Link href={`${basePath}?month=${prev}`} className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-[6px] border border-border" aria-label={`Previous month, ${label(prev)}`}>
        ‹
      </Link>
      <span className="min-w-28 text-center font-medium">{label(month)}</span>
      {atCurrent ? (
        <span aria-disabled className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-[6px] border border-border text-axis" aria-label="Next month">
          ›
        </span>
      ) : (
        <Link href={`${basePath}?month=${next}`} className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-[6px] border border-border" aria-label={`Next month, ${label(next)}`}>
          ›
        </Link>
      )}
    </div>
  );
}
