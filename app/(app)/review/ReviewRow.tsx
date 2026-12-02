"use client";

import { useState, useTransition, type ReactNode } from "react";
import { retryMessage } from "@/app/actions/review";
import { Button } from "@/app/ui/Button";
import { useToast } from "@/app/ui/Toast";

/**
 * The client part of an "Emails not understood" row: its Try again button. The row's text is
 * rendered on the server; after a retry the action re-renders the page with the new list.
 */
export function ReviewRow({ messageId, children }: { messageId: string; children: ReactNode }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [gone, setGone] = useState(false);

  function retry() {
    start(async () => {
      const result = await retryMessage(messageId);
      if (!result.ok) {
        toast(result.message, "negative");
        if (result.code === "GONE") setGone(true);
        return;
      }
      if (result.data.status === "imported") {
        toast("Recorded", "positive");
        setGone(true);
      } else {
        toast("Still could not be read", "neutral");
      }
    });
  }

  if (gone) return null;
  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">{children}</div>
      <Button variant="secondary" onClick={retry} pending={pending} pendingLabel="Trying…">
        Try again
      </Button>
    </li>
  );
}
