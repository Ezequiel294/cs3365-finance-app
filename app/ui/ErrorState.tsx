"use client";

import { Button } from "./Button";

/** A failed load (error.tsx): the message in plain words and "Try again". */
export function ErrorState({ message, retry }: { message?: string; retry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-[8px] border border-border bg-surface px-4 py-10 text-center">
      <h2 className="text-lg font-semibold">This page could not be loaded</h2>
      <p className="max-w-md text-sm text-text-secondary">{message || "Something went wrong. Try again."}</p>
      <Button variant="primary" onClick={retry}>
        Try again
      </Button>
    </div>
  );
}
