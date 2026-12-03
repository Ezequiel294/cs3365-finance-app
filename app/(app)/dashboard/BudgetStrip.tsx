import Link from "next/link";
import { budgetFigures } from "@/app/lib/budget-labels";
import type { BudgetStripView } from "@/app/lib/budget-strip";
import { buttonClass } from "@/app/ui/Button";
import { Meter } from "@/app/ui/Meter";

/**
 * The dashboard's Budgets section (class diagram 2d, 04-S03, research R7): 003's Meter and
 * figures for the four fullest running budgets in the currency shown, each opening its details
 * on the Budgets page, under "Each budget shows its current period."
 */
export function BudgetStrip({ view }: { view: BudgetStripView }) {
  return (
    <section className="rounded-[8px] border border-border bg-surface p-4" aria-labelledby="budgets-heading">
      <div className="flex items-start justify-between gap-3">
        <h3 id="budgets-heading" className="text-base font-semibold">
          Budgets
        </h3>
        {view.empty?.body ? null : (
          <Link href="/budgets" className="inline-flex min-h-11 items-center text-sm text-accent underline-offset-2 hover:underline sm:min-h-0">
            All budgets
          </Link>
        )}
      </div>
      {view.empty ? (
        <div className="mt-2">
          <p className="text-sm font-medium">{view.empty.title}</p>
          {view.empty.body ? (
            <>
              <p className="mt-1 text-sm text-text-secondary">{view.empty.body}</p>
              <Link href="/budgets?new=1" className={buttonClass("primary", "mt-3")}>
                Create a budget
              </Link>
            </>
          ) : null}
        </div>
      ) : (
        <>
          <p className="mt-1 mb-3 text-sm text-text-secondary">{view.caption}</p>
          <ul className="flex flex-col gap-3">
            {view.budgets.map((p) => (
              <li key={p.budget.id}>
                <Link href={`/budgets?open=${encodeURIComponent(p.budget.id)}`} className="block rounded-[6px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                  <span className="mb-1 block text-sm font-medium break-words">{p.budget.name}</span>
                  <Meter valueMinor={p.spentMinor} limitMinor={p.limitMinor} figures={budgetFigures(p)} label={p.budget.name} />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
