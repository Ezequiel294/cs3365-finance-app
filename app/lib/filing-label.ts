import type { Transaction } from "@shared/types";

/** How a transaction was filed (class diagram 2d "Filed by"; FR-005, FR-009, FR-024). */
export function filingLabel(t: Pick<Transaction, "categoryId" | "categorizedBy" | "merchantRaw" | "tagIds">): string | undefined {
  if (!t.categoryId) return "Needs a category";
  if (t.categorizedBy === "user") return "Filed by you";
  if (t.categorizedBy === "rule") return `Filed by your rule for ${t.merchantRaw ?? ""}`.trim();
  return undefined;
}
