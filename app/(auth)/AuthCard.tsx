import type { ReactNode } from "react";

/** The sign-in pages sit outside the shell, centred in one card at most 400 px wide. */
export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <main className="flex flex-1 items-start justify-center px-4 py-10 sm:items-center">
      <section className="w-full max-w-[400px] rounded-[8px] border border-border bg-surface p-6">
        <p className="mb-4 text-sm font-semibold text-text-secondary">Finance App</p>
        <h1 className="text-xl font-semibold">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-text-secondary">{subtitle}</p> : null}
        <div className="mt-6">{children}</div>
      </section>
    </main>
  );
}
