import type { ReactNode } from "react";

/** One headline number (class diagram 2b); `dense` is the 72 px phone tile of the dashboard (004 research R9). */
export function StatTile({ label, value, caption, dense = false }: { label: string; value: ReactNode; caption?: ReactNode; dense?: boolean }) {
  return (
    <div className={`rounded-[8px] border border-border bg-surface ${dense ? "p-3 sm:p-4" : "p-4"}`}>
      <div className="text-sm text-text-secondary">{label}</div>
      <div className={`${dense ? "sm:mt-1" : "mt-1"} text-2xl font-semibold tabular-nums`}>{value}</div>
      {caption ? <div className="mt-1 text-xs text-text-secondary">{caption}</div> : null}
    </div>
  );
}
