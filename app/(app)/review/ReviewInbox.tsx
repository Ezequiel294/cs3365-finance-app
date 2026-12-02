import type { Account, Catalog } from "@shared/types";
import type { ReviewList } from "@/app/actions/review";
import { EmptyState } from "@/app/ui/EmptyState";
import { Money } from "@/app/ui/Money";
import { Section } from "@/app/ui/Section";
import { Tabs } from "@/app/ui/Tabs";
import { KIND_LABEL } from "../transactions/kind-labels";
import { reasonText } from "./reasons";
import { DuplicatePairs, type Pair } from "./DuplicatePairs";
import { ReviewRow } from "./ReviewRow";
import { UncategorizedRow } from "./UncategorizedRow";

function receivedLabel(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Costa_Rica" });
}

function dateLabel(localDate: string): string {
  const [y, m, d] = localDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

type Tab = "uncategorized" | "duplicates" | "unparsed";

/**
 * The review inbox (class diagram 2d "Review"), rendered on the server. Only each row's
 * category select, Try again button, and each pair's decisions run in the browser
 * (Constitution III).
 */
export function ReviewInbox({ list, tab, accounts, catalog }: { list: ReviewList; tab: string; accounts: Account[]; catalog: Catalog }) {
  const emails = list.unparsed;
  const waiting = list.uncategorized ?? [];
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const tabs = [
    { label: "To categorize", value: "uncategorized", count: waiting.length },
    { label: "Possible duplicates", value: "duplicates", count: list.duplicates.length },
    { label: "Emails not understood", value: "unparsed", count: emails.length },
  ];
  // Opens on the first tab that has items (class diagram 2d Review row 1).
  const firstWithItems = (tabs.find((t) => t.count > 0)?.value ?? "uncategorized") as Tab;
  const current: Tab = tab === "uncategorized" || tab === "duplicates" || tab === "unparsed" ? tab : firstWithItems;

  if (waiting.length === 0 && list.duplicates.length === 0 && emails.length === 0) {
    return <EmptyState title="All caught up" body="Transactions that need a category, look like duplicates, or could not be read will appear here." />;
  }

  return (
    <div className="flex flex-col gap-4">
      <Tabs items={tabs} current={current} basePath="/review" />
      {current === "uncategorized" ? (
        waiting.length === 0 ? (
          <EmptyState title="All caught up" body="Every transaction has a category." />
        ) : (
          <Section title="To categorize">
            <ul className="flex flex-col divide-y divide-border">
              {waiting.map((t) => {
                const label = t.merchantRaw || KIND_LABEL[t.kind];
                return (
                  <UncategorizedRow key={t.id} id={t.id} label={label} merchant={t.merchantRaw} categories={catalog.categories}>
                    <p className="truncate text-sm font-medium">{label}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-text-secondary">
                      <span>{dateLabel(t.localDate)}</span>
                      <span>{byId.get(t.accountId)?.name ?? "Account"}</span>
                      <Money amountMinor={t.direction === "in" ? t.amountMinor : -t.amountMinor} currency={t.currency} signed={t.direction === "in"} />
                    </p>
                  </UncategorizedRow>
                );
              })}
            </ul>
          </Section>
        )
      ) : current === "unparsed" ? (
        emails.length === 0 ? (
          <EmptyState title="All caught up" body="No emails are waiting to be read." />
        ) : (
          <Section title="Emails not understood">
            <ul className="flex flex-col divide-y divide-border">
              {emails.map((email) => (
                <ReviewRow key={email.messageId} messageId={email.messageId}>
                  <p className="text-sm">{reasonText(email.reason)}</p>
                  <p className="mt-1 text-xs text-text-secondary">Received {receivedLabel(email.receivedAt)}</p>
                </ReviewRow>
              ))}
            </ul>
          </Section>
        )
      ) : (
        <DuplicatePairs pairs={list.duplicates as unknown as Pair[]} accounts={accounts} />
      )}
    </div>
  );
}
