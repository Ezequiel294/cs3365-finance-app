import type { Currency } from "@shared/types";
import { CURRENCY_LABELS } from "@/app/lib/dashboard-labels";
import { Tabs } from "@/app/ui/Tabs";

/**
 * "Colones | Dollars" (FR-028a): server-rendered links on 001's Tabs, keeping the page's other
 * parameters in the address; the page renders it only for a user with both currencies.
 */
export function CurrencySwitch({ currency, basePath, params = {} }: { currency: Currency; basePath: string; params?: Record<string, string | undefined> }) {
  const href = (c: Currency) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && k !== "currency") q.set(k, v);
    q.set("currency", c);
    return `${basePath}?${q.toString()}`;
  };
  return (
    <Tabs
      label="Currency"
      basePath={basePath}
      current={currency}
      items={(["CRC", "USD"] as const).map((c) => ({ label: CURRENCY_LABELS[c], value: c, href: href(c) }))}
    />
  );
}
