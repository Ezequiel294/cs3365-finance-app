"use client";
import { ErrorState } from "@/app/ui/ErrorState";
export default function ConnectionsError({ reset }: { error: Error; reset: () => void }) {
  return <ErrorState retry={reset} />;
}
