import type { ReactNode } from "react";

/** Top of every page: one h1, an optional subtitle, tabs or month picker, and at most one primary action. */
export function PageHeader({ title, subtitle, primaryAction, children }: { title: string; subtitle?: ReactNode; primaryAction?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-text-secondary">{subtitle}</p> : null}
        {children ? <div className="mt-3">{children}</div> : null}
      </div>
      {primaryAction ? <div className="shrink-0">{primaryAction}</div> : null}
    </header>
  );
}
