import type { CategoryBreakdown, Currency, SpendingSummary, TagBreakdown } from "@shared/types";
import { loaded } from "./load";
import { api } from "./server-api";

/**
 * AnalyticsLoader (class diagram 2a): the server-side reads of the dashboard and "Money in and
 * out". Each call goes to the API with the signed-in user's token; ApiClient sends every request
 * with `cache: "no-store"`, so no figure is kept in the Next.js cache (research R9). A failed
 * call throws a LoadError, so the page's error.tsx renders instead of a zeroed figure.
 */
export const AnalyticsLoader = {
  async monthlyTotals(from: string, to: string): Promise<SpendingSummary> {
    const { client, token } = await api();
    return loaded(await client.get<SpendingSummary>(`/api/analytics/spending?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, token));
  },

  async spendingByCategory(month: string, currency: Currency): Promise<CategoryBreakdown> {
    const { client, token } = await api();
    return loaded(await client.get<CategoryBreakdown>(`/api/analytics/spending?month=${encodeURIComponent(month)}&currency=${currency}&groupBy=category`, token));
  },

  async spendingByTag(month: string, currency: Currency): Promise<TagBreakdown> {
    const { client, token } = await api();
    return loaded(await client.get<TagBreakdown>(`/api/analytics/spending?month=${encodeURIComponent(month)}&currency=${currency}&groupBy=tag`, token));
  },
};
