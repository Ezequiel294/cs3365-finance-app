"use client";
import { ErrorState } from "@/app/ui/ErrorState";
export default function ImportError({ reset }: { error: Error; reset: () => void }) {
  return <ErrorState retry={reset} />;
}
