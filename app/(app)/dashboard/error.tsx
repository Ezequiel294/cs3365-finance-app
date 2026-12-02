"use client";

import { ErrorState } from "@/app/ui/ErrorState";

/** FR-027: no partial or zeroed figure, only the message and "Try again" (research R9). */
export default function DashboardError({ retry }: { error: Error; retry: () => void }) {
  return <ErrorState title="Your figures couldn't be loaded." retry={retry} />;
}
