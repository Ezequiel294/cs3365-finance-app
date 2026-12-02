import type { ReactNode } from "react";

/** Detail not needed at first glance: a native <details> (class diagram 2b). */
export function Disclosure({ summary, children, defaultOpen = false }: { summary: string; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details className="mb-4 rounded-[6px] border border-border" open={defaultOpen || undefined}>
      <summary className="min-h-11 cursor-pointer list-inside px-3 py-2 text-sm font-medium">{summary}</summary>
      <div className="px-3 pb-3">{children}</div>
    </details>
  );
}
