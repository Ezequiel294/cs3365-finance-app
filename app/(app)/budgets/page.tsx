import { listAccounts } from "@/app/actions/accounts";
import { getProgress } from "@/app/actions/budgets";
import { listCatalog } from "@/app/actions/catalog";
import { headerSubtitle, preselectedCurrency } from "@/app/lib/budget-labels";
import { buttonClass } from "@/app/ui/Button";
import { EmptyState } from "@/app/ui/EmptyState";
import { PageHeader } from "@/app/ui/PageHeader";
import Link from "next/link";
import { BudgetCard } from "./BudgetCard";
import { BudgetDialog } from "./BudgetDialog";
import { BurndownSection } from "./BurndownSection";

const EMPTY = "A budget is a limit for a category, a tag, or both. For example, $300 a month for everything tagged University.";

/** Budgets (class diagram 2d, 03-S02): every budget's progress on one page. */
export default async function BudgetsPage({ searchParams }: PageProps<"/budgets">) {
  const params = await searchParams;
  const [overview, catalog, accounts] = await Promise.all([getProgress(), listCatalog(), listAccounts()]);
  const editId = typeof params.edit === "string" ? params.edit : undefined;
  const editing = editId ? overview.budgets.find((p) => p.budget.id === editId)?.budget : undefined;
  const creating = params.new === "1";
  const openId = typeof params.open === "string" ? params.open : undefined;
  const opened = openId ? overview.budgets.find((p) => p.budget.id === openId) : undefined;
  const newButton = (
    <Link href="/budgets?new=1" className={buttonClass("primary")}>
      New budget
    </Link>
  );

  return (
    <>
      <PageHeader title="Budgets" subtitle={overview.budgets.length ? headerSubtitle(overview.onTrack, overview.over) : undefined} primaryAction={overview.budgets.length ? newButton : undefined} />
      {overview.budgets.length === 0 ? (
        <EmptyState title="No budgets yet" body={EMPTY} actions={newButton} />
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {overview.budgets.map((p) => (
            <li key={p.budget.id}>
              <BudgetCard progress={p} catalog={catalog} />
            </li>
          ))}
        </ul>
      )}
      {opened ? <BurndownSection progress={opened} /> : null}
      {creating ? <BudgetDialog key="new" catalog={catalog} preselected={preselectedCurrency(accounts)} /> : null}
      {editing ? <BudgetDialog key={`${editing.id}-${editing.version}`} budget={editing} catalog={catalog} /> : null}
    </>
  );
}
