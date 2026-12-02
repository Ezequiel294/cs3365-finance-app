"use client";

import { flow } from "@shared/money";
import type { Account, Transaction } from "@shared/types";
import { Badge } from "@/app/ui/Badge";
import { Money } from "@/app/ui/Money";
import { KIND_LABEL } from "./kind-labels";

function dayHeader(localDate: string): string {
  const [y, m, d] = localDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

/** Grouped by day newest first (class diagram 2d "Transactions"), without the USD line. */
export function TransactionTable({ transactions, accounts, onOpen }: { transactions: Transaction[]; accounts: Account[]; onOpen: (t: Transaction) => void }) {
  const byId = new Map(accounts.map((a) => [a.id, a]));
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
                <li key={t.id}>
                  <button type="button" onClick={() => onOpen(t)} className="flex w-full items-start justify-between gap-3 py-3 text-left hover:bg-page">
                    <span className="min-w-0">
                      <span className={`block truncate ${excluded ? "text-text-secondary" : ""}`}>{t.merchantRaw || KIND_LABEL[t.kind]}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-text-secondary">
                        <span>{byId.get(t.accountId)?.name ?? "Account"}</span>
                        <Badge tone={excluded ? "muted" : "neutral"}>{KIND_LABEL[t.kind]}</Badge>
                        {excluded ? <Badge tone="muted">Not counted</Badge> : null}
                      </span>
                    </span>
                    <span className="shrink-0 pt-0.5">
                      {f === "income" || f === "refund" ? (
                        <Money cents={t.amountMinor} currency={t.currency} signed tone="positive" />
                      ) : excluded ? (
                        <Money cents={t.amountMinor} currency={t.currency} tone="muted" />
                      ) : (
                        <Money cents={-t.amountMinor} currency={t.currency} />
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
