"use client";

import { PAGE_ERROR } from "@/app/lib/portfolio-labels";
import { ErrorState } from "@/app/ui/ErrorState";

/** "The portfolio could not load." with "Try again"; the navigation stays (FR-022a). */
export default function PortfolioError({ reset }: { error: Error; reset: () => void }) {
  return <ErrorState title={PAGE_ERROR.title} retry={reset} />;
}
