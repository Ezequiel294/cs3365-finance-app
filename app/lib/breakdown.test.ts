import type { CategoryBreakdown, CategoryShare } from "@shared/types";
import { describe, expect, it } from "vitest";
import { categoryView } from "./breakdown";

// 004 T030: rank, fold, below-zero rows, muted rows, headline, not-filed line (research R4).
const row = (categoryId: string | null, name: string, expenseMinor: number, spent: number): CategoryShare => ({ categoryId, name, expenseMinor, ...(spent > 0 ? { shareBps: Math.round((expenseMinor * 10000) / spent) } : {}) });
function breakdown(rows: [string | null, string, number][]): CategoryBreakdown {
  const spent = rows.reduce((s, [, , v]) => s + v, 0);
  return { month: "2026-10", currency: "CRC", spentMinor: spent, rows: rows.map(([id, n, v]) => row(id, n, v, spent)) };
}
const october = breakdown([["other", "Other", 1080000], [null, "Uncategorized", 5000000], ["transport", "Transport", 1800000], ["eating-out", "Eating out", 6120000], ["groceries", "Groceries", 4000000]]);
const total = (v: ReturnType<typeof categoryView>) => [...v.rows, ...(v.tail?.rows ?? []), ...v.after].reduce((s, r) => s + r.valueMinor, 0);

describe("categoryView (S2.1–S2.6)", () => {
  it("ranks October's sample by share, with Other and Uncategorized muted last, and the headline (S2.1, S2.3)", () => {
    const v = categoryView(october, 4);
    expect(v.headline).toBe("Eating out took 34% of Oct 2026");
    expect(v.rows.map((r) => r.label)).toEqual(["Eating out", "Groceries", "Transport"]);
    expect(v.rows[0]).toMatchObject({ amount: "₡61,200", share: "34%", muted: false });
    expect(v.after.map((r) => [r.label, r.muted])).toEqual([["Other", true], ["Uncategorized", true]]);
    expect(v.tail).toBeUndefined();
  });

  it("writes the not-filed line with the review count (S2.2)", () => {
    expect(categoryView(october, 4).notFiled).toBe("28% of Oct 2026 is not filed yet. Review 4 transactions");
    expect(categoryView(breakdown([["groceries", "Groceries", 100]]), 0).notFiled).toBeUndefined();
  });

  it("never makes Other or Uncategorized the headline, even when largest (S2.4)", () => {
    const v = categoryView(breakdown([["other", "Other", 9000], [null, "Uncategorized", 8000], ["groceries", "Groceries", 1000]]), 1);
    expect(v.headline).toBe("Groceries took 6% of Oct 2026");
  });

  it("folds nine ranked categories into six rows and '3 smaller categories · {amount}' (S2.5)", () => {
    const names = ["A", "B", "C", "D", "E", "F", "G", "H", "I"];
    const v = categoryView(breakdown(names.map((n, i) => [n.toLowerCase(), n, (10 - i) * 10000] as [string, string, number])), 0);
    expect(v.rows.map((r) => r.label)).toEqual(["A", "B", "C", "D", "E", "F"]);
    expect(v.tail?.label).toBe("3 smaller categories · ₡900");
    expect(v.tail?.rows.map((r) => r.label)).toEqual(["G", "H", "I"]);
  });

  it("breaks ties by name", () => {
    const v = categoryView(breakdown([["z", "Zapatos", 500], ["a", "Agua", 500], ["e", "Éxito", 500]]), 0);
    expect(v.rows.map((r) => r.label)).toEqual(["Agua", "Éxito", "Zapatos"]);
  });

  it("puts a row below zero after the ranked rows with no bar, never as the headline (spec Edge Cases)", () => {
    const v = categoryView(breakdown([["groceries", "Groceries", 50000], ["clothing", "Clothing", -20000], ["other", "Other", 1000]]), 0);
    expect(v.headline).toBe("Groceries took 161% of Oct 2026");
    expect(v.after.map((r) => [r.label, r.noBar, r.amount])).toEqual([["Clothing", true, "−₡200"], ["Other", false, "₡10"]]);
  });

  it("says no category stands out when everything is in Other or not filed (spec Edge Cases)", () => {
    const v = categoryView(breakdown([["other", "Other", 1000], [null, "Uncategorized", 2000]]), 3);
    expect(v.headline).toBe("No category stands out in Oct 2026: everything is in Other or not filed yet.");
    expect(v.after.map((r) => r.label)).toEqual(["Other", "Uncategorized"]);
    expect(v.notFiled).toBe("67% of Oct 2026 is not filed yet. Review 3 transactions");
  });

  it("reads 'Nothing spent in {month}.' with no rows when spending is zero or below (S1.9)", () => {
    const zero = categoryView({ month: "2026-10", currency: "CRC", spentMinor: 0, rows: [] }, 0);
    expect(zero).toMatchObject({ headline: "Nothing spent in Oct 2026.", empty: true, rows: [], after: [] });
    const neg = categoryView({ month: "2026-10", currency: "CRC", spentMinor: -500, rows: [{ categoryId: "groceries", name: "Groceries", expenseMinor: -500 }] }, 0);
    expect(neg).toMatchObject({ headline: "Nothing spent in Oct 2026.", empty: true, rows: [] });
  });

  it("adds rows, tail, and below-zero rows up to Spent (S2.6)", () => {
    const names = ["A", "B", "C", "D", "E", "F", "G", "H"];
    const b = breakdown([...names.map((n, i) => [n.toLowerCase(), n, (i + 1) * 1000] as [string, string, number]), ["clothing", "Clothing", -700], ["other", "Other", 300], [null, "Uncategorized", 900]]);
    expect(total(categoryView(b, 0))).toBe(b.spentMinor);
    expect(total(categoryView(october, 0))).toBe(october.spentMinor);
  });
});
