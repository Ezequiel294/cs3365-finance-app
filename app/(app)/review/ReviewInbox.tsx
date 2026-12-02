import type { Account } from "@shared/types";
import type { ReviewList } from "@/app/actions/review";
import { EmptyState } from "@/app/ui/EmptyState";
import { Section } from "@/app/ui/Section";
import { Tabs } from "@/app/ui/Tabs";
import { reasonText } from "./reasons";
import { DuplicatePairs, type Pair } from "./DuplicatePairs";
import { ReviewRow } from "./ReviewRow";

function receivedLabel(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Costa_Rica" });
}

/**
 * The review inbox (class diagram 2d "Review"), rendered on the server. Only each row's Try
 * again button and each pair's decisions run in the browser (Constitution III).
 */
export function ReviewInbox({ list, tab, accounts }: { list: ReviewList; tab: string; accounts: Account[] }) {
  const emails = list.unparsed;
  const tabs = [
    { label: "Possible duplicates", value: "duplicates", count: list.duplicates.length },
    { label: "Emails not understood", value: "unparsed", count: emails.length },
  ];
  const defaultTab = list.duplicates.length > 0 && emails.length === 0 ? "duplicates" : "unparsed";
  const current = tab === "duplicates" ? "duplicates" : tab === "unparsed" ? "unparsed" : defaultTab;

  if (list.count === 0 && emails.length === 0) {
    return <EmptyState title="All caught up" body="Transactions that look like duplicates, or emails that could not be read, will appear here." />;
  }

  return (
    <div className="flex flex-col gap-4">
      <Tabs items={tabs} current={current} basePath="/review" />
      {current === "unparsed" ? (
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
