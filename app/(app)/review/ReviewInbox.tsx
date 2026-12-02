"use client";

import { useState, useTransition } from "react";
import { retryMessage, type ReviewList } from "@/app/actions/review";
import { Button } from "@/app/ui/Button";
import { EmptyState } from "@/app/ui/EmptyState";
import { Section } from "@/app/ui/Section";
import { Tabs } from "@/app/ui/Tabs";
import { useToast } from "@/app/ui/Toast";
import { reasonText } from "./reasons";
import { DuplicatePairs, type Pair } from "./DuplicatePairs";

type UnparsedEmail = ReviewList["unparsed"][number];

function receivedLabel(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Costa_Rica" });
}

/** The review inbox (class diagram 2d "Review"). US7 adds "Emails not understood". */
export function ReviewInbox({ list, tab }: { list: ReviewList; tab: string }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [emails, setEmails] = useState<UnparsedEmail[]>(list.unparsed);
  const tabs = [
    { label: "Possible duplicates", value: "duplicates", count: list.duplicates.length },
    { label: "Emails not understood", value: "unparsed", count: emails.length },
  ];
  const defaultTab = list.duplicates.length > 0 && emails.length === 0 ? "duplicates" : "unparsed";
  const current = tab === "duplicates" ? "duplicates" : tab === "unparsed" ? "unparsed" : defaultTab;

  function retry(messageId: string) {
    start(async () => {
      const result = await retryMessage(messageId);
      if (!result.ok) {
        toast(result.message, "negative");
        if (result.code === "GONE") setEmails((e) => e.filter((m) => m.messageId !== messageId));
        return;
      }
      if (result.data.status === "imported") {
        toast("Recorded", "positive");
        setEmails((e) => e.filter((m) => m.messageId !== messageId));
      } else {
        toast("Still could not be read", "neutral");
        setEmails((e) => e.map((m) => (m.messageId === messageId ? { ...m, reason: result.data.reason ?? m.reason } : m)));
      }
    });
  }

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
                <li key={email.messageId} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm">{reasonText(email.reason)}</p>
                    <p className="mt-1 text-xs text-text-secondary">Received {receivedLabel(email.receivedAt)}</p>
                  </div>
                  <Button variant="secondary" onClick={() => retry(email.messageId)} pending={pending} pendingLabel="Trying…">
                    Try again
                  </Button>
                </li>
              ))}
            </ul>
          </Section>
        )
      ) : (
        <DuplicatePairs pairs={list.duplicates as unknown as Pair[]} />
      )}
    </div>
  );
}
