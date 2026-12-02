import type { Currency } from "@shared/types";
import { Tabs } from "@/app/ui/Tabs";

/** "Spending | Money in and out" between the two pages, keeping the currency (FR-018, research R9). */
export function PageTabs({ current, currency }: { current: "spending" | "cashflow"; currency?: Currency }) {
  const q = currency ? `?currency=${currency}` : "";
  return (
    <Tabs
      label="Dashboard views"
      basePath="/dashboard"
      current={current}
      items={[
        { label: "Spending", value: "spending", href: `/dashboard${q}` },
        { label: "Money in and out", value: "cashflow", href: `/cashflow${q}` },
      ]}
    />
  );
}
