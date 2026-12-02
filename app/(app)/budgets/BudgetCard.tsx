import type { BudgetProgress, Catalog } from "@shared/types";
import Link from "next/link";
import { budgetFigures } from "@/app/lib/budget-labels";
import { Badge } from "@/app/ui/Badge";
import { buttonClass } from "@/app/ui/Button";

const PERIOD_LABEL = { MONTHLY: "Monthly" } as const;

/** One budget on the Budgets page (class diagram 2d): name, filters, period, figures, Edit. */
export function BudgetCard({ progress, catalog }: { progress: BudgetProgress; catalog: Catalog }) {
  const b = progress.budget;
  const over = progress.overByMinor > 0;
  const categories = b.categoryIds.map((id) => catalog.categories.find((c) => c.id === id)?.name ?? id);
  const tags = b.tagIds.map((id) => catalog.tags.find((t) => t.id === id)?.name ?? id);
  return (
    <article className="flex flex-col gap-3 rounded-[8px] border border-border bg-surface p-4" aria-labelledby={`budget-${b.id}`}>
      <div className="flex items-start justify-between gap-3">
        <h2 id={`budget-${b.id}`} className="text-base font-semibold break-words">
          {b.name}
        </h2>
        <Link href={`/budgets?edit=${encodeURIComponent(b.id)}`} className={buttonClass("secondary")} aria-label={`Edit ${b.name}`}>
          Edit
        </Link>
      </div>
      <ul className="flex flex-wrap gap-2" aria-label="Counts">
        {categories.length === 0 && tags.length === 0 ? (
          <li>
            <Badge tone="muted">All spending in {b.currency}</Badge>
          </li>
        ) : null}
        {categories.map((name) => (
          <li key={`c-${name}`}>
            <Badge>{name}</Badge>
          </li>
        ))}
        {tags.map((name) => (
          <li key={`t-${name}`}>
            <Badge tone="muted">#{name}</Badge>
          </li>
        ))}
      </ul>
      <p className="text-sm text-text-secondary">{PERIOD_LABEL[b.period]}</p>
      <p className={`text-sm font-medium ${over ? "text-negative" : "text-text"}`}>
        {over ? <span aria-hidden="true">▲ </span> : null}
        {budgetFigures(progress)}
      </p>
    </article>
  );
}
