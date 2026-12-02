import type { RuleInput } from "@shared/schemas/rule";
import type { Rule } from "@shared/types";
import type { Clock } from "../clock";
import { Normalizer } from "../categorize/normalizer";
import { ValidationError } from "../errors";
import type { RuleStore } from "../repositories/reference-repository";
import type { CatalogLookup } from "./transaction-service";

export interface RuleServiceDeps {
  rules: RuleStore;
  catalog: CatalogLookup;
  transactions: { fileWaiting(userId: string, rule: Rule): Promise<number> };
  clock: Clock;
}

/** "Always" for a merchant (02-S05, research R6): one rule per merchant, then the waiting ones. */
export class RuleService {
  constructor(private readonly deps: RuleServiceDeps) {}

  async upsert(userId: string, merchantKey: string, input: RuleInput): Promise<{ rule: Rule; filed: number }> {
    if (!merchantKey || Normalizer.normalize(merchantKey) !== merchantKey) {
      throw new ValidationError("This merchant is not in its normalized form.", { merchantKey: "This merchant is not in its normalized form." });
    }
    const fields: Record<string, string> = {};
    if (input.categoryId && (await this.deps.catalog.getCategories(userId, [input.categoryId])).length !== 1) fields.categoryId = "Choose a category from the list.";
    if (input.tagIds.length && (await this.deps.catalog.getTags(userId, input.tagIds)).length !== new Set(input.tagIds).size) fields.tagIds = "Choose tags from the list.";
    if (Object.keys(fields).length) throw new ValidationError("Check the highlighted fields.", fields);

    const rule: Rule = {
      merchantKey,
      ...(input.categoryId ? { categoryId: input.categoryId } : {}),
      tagIds: [...input.tagIds],
      ...(input.kind ? { kind: input.kind } : {}),
      updatedAt: this.deps.clock.now().toISOString(),
    };
    // Replaces any earlier rule for this merchant (FR-017).
    await this.deps.rules.putRule(userId, rule);
    const filed = await this.deps.transactions.fileWaiting(userId, rule);
    return { rule, filed };
  }
}
