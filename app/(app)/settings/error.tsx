"use client";

import { ErrorState } from "@/app/ui/ErrorState";

export default function SettingsError({ reset }: { error: Error; reset: () => void }) {
  return <ErrorState retry={reset} />;
}
