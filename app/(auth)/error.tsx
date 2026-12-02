"use client";

import { ErrorState } from "@/app/ui/ErrorState";

export default function AuthError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex flex-1 items-start justify-center px-4 py-10">
      <div className="w-full max-w-[400px]">
        <ErrorState message={error.message ? "Sign-in is not available right now." : undefined} retry={reset} />
      </div>
    </main>
  );
}
