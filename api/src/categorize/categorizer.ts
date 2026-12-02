import type { TransactionKind } from "@shared/types";
import type { RuleSet } from "./rule-set";

export type Categorization =
  | { categoryId?: string; tagIds: string[]; kind?: TransactionKind; categorizedBy: "rule" }
  | { categorizedBy: null };

/**
 * Files a transaction by the user's rule for its merchant (research R3, FR-020, FR-021). There
 * are no global rules and no fallback: without a rule the transaction stays uncategorized. The
 * rule's kind is applied by the caller, to statement rows and alerts only.
 */
export const Categorizer = {
  categorize(ruleSet: RuleSet, merchantKey: string | undefined): Categorization {
    const rule = ruleSet.get(merchantKey);
    if (!rule) return { categorizedBy: null };
    return {
      ...(rule.categoryId ? { categoryId: rule.categoryId } : {}),
      tagIds: [...rule.tagIds],
      ...(rule.kind ? { kind: rule.kind } : {}),
      categorizedBy: "rule",
    };
  },
};
