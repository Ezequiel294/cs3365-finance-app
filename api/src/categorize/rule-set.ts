import type { Rule } from "@shared/types";

/** The user's rules by merchant key, loaded once per import (research R3). */
export class RuleSet {
  private constructor(private readonly byKey: Map<string, Rule>) {}

  static from(rules: Rule[]): RuleSet {
    return new RuleSet(new Map(rules.map((r) => [r.merchantKey, r])));
  }

  get(merchantKey: string | undefined): Rule | undefined {
    return merchantKey ? this.byKey.get(merchantKey) : undefined;
  }
}
