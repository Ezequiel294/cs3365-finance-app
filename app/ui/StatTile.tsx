import type { ReactNode } from "react";

/** One headline number (class diagram 2b). */
export function StatTile({ label, value, caption }: { label: string; value: ReactNode; caption?: ReactNode }) {
  return (
    <div className="rounded-[8px] border border-border bg-surface p-4">
      <div className="text-sm text-text-secondary">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {caption ? <div className="mt-1 text-xs text-text-secondary">{caption}</div> : null}
    </div>
  );
}
