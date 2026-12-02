import { beforeEach, describe, expect, it } from "vitest";
import type { Rule } from "@shared/types";
import { ValidationError } from "../../src/errors";
import { RuleService } from "../../src/services/rule-service";
import { FakeReference, globalCategories } from "../helpers/fake-reference";

const USER = "user-1";
let ref: FakeReference;
let filedFor: Rule[];
let service: RuleService;

beforeEach(() => {
  ref = new FakeReference();
  ref.seedGlobal(...globalCategories());
  ref.seedTags(USER, { id: "uni", name: "University", scope: "user" });
  ref.seedTags("user-2", { id: "their-tag", name: "Theirs", scope: "user" });
  ref.seedCategories("user-2", { id: "their-cat", name: "Theirs", scope: "user" });
  filedFor = [];
  service = new RuleService({
    rules: ref,
    catalog: ref,
    transactions: { fileWaiting: async (_u: string, rule: Rule) => { filedFor.push(rule); return 3; } },
    clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" },
  });
});

describe("RuleService.upsert (02-S05, research R6)", () => {
  it("saves the rule, files the waiting transactions, and returns {rule, filed} (S4.3, S4.9)", async () => {
    const result = await service.upsert(USER, "automercado escazu", { categoryId: "groceries", tagIds: ["uni"] });
    expect(result).toEqual({ rule: { merchantKey: "automercado escazu", categoryId: "groceries", tagIds: ["uni"], updatedAt: "2026-12-01T18:00:00.000Z" }, filed: 3 });
    expect(await ref.getRule(USER, "automercado escazu")).toEqual(result.rule);
    expect(filedFor).toEqual([result.rule]);
  });

  it("replaces an existing rule, leaving one per merchant (S4.4, FR-017)", async () => {
    await service.upsert(USER, "spotify", { categoryId: "entertainment", tagIds: ["uni"] });
    await service.upsert(USER, "spotify", { categoryId: "subscriptions", tagIds: [] });
    const rules = await ref.listRules(USER);
    expect(rules).toHaveLength(1);
    expect(rules[0]).toMatchObject({ merchantKey: "spotify", categoryId: "subscriptions", tagIds: [] });
  });

  it("refuses a key that is not in normalized form (data-model.md Rule.merchantKey)", async () => {
    for (const key of ["Spotify", "automercado escazu 042", " spotify", ""]) {
      await expect(service.upsert(USER, key, { categoryId: "groceries", tagIds: [] })).rejects.toBeInstanceOf(ValidationError);
    }
    expect(filedFor).toHaveLength(0);
  });

  it("refuses unknown or another user's ids (FR-012, FR-025)", async () => {
    for (const input of [{ categoryId: "nope", tagIds: [] }, { categoryId: "their-cat", tagIds: [] }, { categoryId: "groceries", tagIds: ["their-tag"] }]) {
      await expect(service.upsert(USER, "spotify", input)).rejects.toBeInstanceOf(ValidationError);
    }
    expect(await ref.listRules(USER)).toEqual([]);
  });

  it("saves a type-only rule (S4.6)", async () => {
    const { rule } = await service.upsert(USER, "dtr inversiones hapi vt", { kind: "transfer", tagIds: [] });
    expect(rule).toMatchObject({ kind: "transfer", tagIds: [] });
    expect(rule.categoryId).toBeUndefined();
  });

  it("keeps one user's rules from another (FR-025)", async () => {
    await service.upsert(USER, "spotify", { categoryId: "subscriptions", tagIds: [] });
    expect(await ref.listRules("user-2")).toEqual([]);
    expect(await ref.getRule("user-2", "spotify")).toBeUndefined();
  });
});
