import { flow } from "@shared/money";
import type { Account, Catalog, Transaction } from "@shared/types";
import { Badge } from "@/app/ui/Badge";
import { Money } from "@/app/ui/Money";
import { rowAmount } from "@/app/lib/transaction-row";
import { KIND_LABEL } from "./kind-labels";
import { TransactionRow } from "./TransactionRow";

function dayHeader(localDate: string): string {
  const [y, m, d] = localDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

/**
 * Grouped by day newest first (class diagram 2d "Transactions"), without the USD line. A server
 * component: only each row's detail trigger (TransactionRow) runs in the browser (Constitution III).
 */
export function TransactionTable({ transactions, accounts, catalog }: { transactions: Transaction[]; accounts: Account[]; catalog: Catalog }) {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const categoryName = new Map(catalog.categories.map((c) => [c.id, c.name]));
  const tagName = new Map(catalog.tags.map((t) => [t.id, t.name]));
  const groups = new Map<string, Transaction[]>();
  for (const t of transactions) {
    const g = groups.get(t.localDate) ?? [];
    g.push(t);
    groups.set(t.localDate, g);
  }
  const days = [...groups.keys()].sort().reverse();

  return (
    <div className="flex flex-col gap-4">
      {days.map((day) => (
        <div key={day}>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-secondary">{dayHeader(day)}</h3>
          <ul className="flex flex-col divide-y divide-border">
            {groups.get(day)!.map((t) => {
              const f = flow(t.kind);
              const excluded = f === "excluded";
              return (
                <TransactionRow key={t.id} transaction={t} account={byId.get(t.accountId)} catalog={catalog}>
                    <span className="min-w-0">
                      <span className={`block truncate ${excluded ? "text-text-secondary" : ""}`}>{t.merchantRaw || KIND_LABEL[t.kind]}</span>
                      {/* The category, or "Needs a category", and every tag follow the merchant (FR-009). */}
                      <span className="mt-1 flex flex-wrap items-center gap-1">
                        {t.categoryId ? <Badge>{categoryName.get(t.categoryId) ?? "Category"}</Badge> : <Badge tone="warning">Needs a category</Badge>}
                        {(t.tagIds ?? []).map((id) => (
                          <Badge key={id}>{tagName.get(id) ?? "Tag"}</Badge>
                        ))}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-text-secondary">
                        <span>{byId.get(t.accountId)?.name ?? "Account"}</span>
                        <Badge tone={excluded ? "muted" : "neutral"}>{KIND_LABEL[t.kind]}</Badge>
                        {excluded ? <Badge tone="muted">Not counted</Badge> : null}
                      </span>
                    </span>
                    <span className="shrink-0 pt-0.5">
                      {/* A transfer is muted but signed, so it still says money in or out (FR-040). */}
                      <Money {...rowAmount(t)} currency={t.currency} />
                    </span>
                </TransactionRow>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
