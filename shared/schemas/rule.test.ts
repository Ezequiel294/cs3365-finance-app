import { describe, expect, it } from "vitest";
import { fieldErrors } from "./errors";
import { RuleInput } from "./rule";

describe("RuleInput (data-model.md Rule.categoryId, Rule.tagIds, Rule.kind)", () => {
  it("needs a category or a type", () => {
    expect(RuleInput.safeParse({ tagIds: ["a"] }).success).toBe(false);
    expect(RuleInput.safeParse({ categoryId: "groceries", tagIds: [] }).success).toBe(true);
    expect(RuleInput.safeParse({ kind: "transfer", tagIds: [] }).success).toBe(true);
  });

  it("defaults tagIds to [] and allows at most 20", () => {
    expect(RuleInput.parse({ categoryId: "groceries" }).tagIds).toEqual([]);
    const r = RuleInput.safeParse({ categoryId: "groceries", tagIds: Array.from({ length: 21 }, (_, i) => `t${i}`) });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error).tagIds).toBe("A transaction can have up to 20 tags.");
  });

  it("allows only known kinds", () => {
    expect(RuleInput.safeParse({ kind: "gift" }).success).toBe(false);
  });
});
