import type { ReactNode } from "react";

/** One per page or section with no data: what is missing, what fills it, and one or two actions. */
export function EmptyState({ title, body, actions }: { title: string; body: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-[8px] border border-border bg-surface px-4 py-10 text-center">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="max-w-md text-sm text-text-secondary">{body}</p>
      {actions ? <div className="mt-2 flex flex-wrap justify-center gap-2">{actions}</div> : null}
    </div>
  );
}
