import { describe, expect, it } from "vitest";
import type { Rule } from "@shared/types";
import { Categorizer } from "../../../src/categorize/categorizer";
import { Normalizer } from "../../../src/categorize/normalizer";
import { RuleSet } from "../../../src/categorize/rule-set";

const rules: Rule[] = [
  { merchantKey: "automercado escazu", categoryId: "groceries", tagIds: ["uni"], updatedAt: "x" },
  { merchantKey: "dtr inversiones hapi vt", tagIds: [], kind: "transfer", updatedAt: "x" },
];

describe("Categorizer.categorize (research R3; FR-020, FR-021, FR-023)", () => {
  const set = RuleSet.from(rules);

  it("gives a covered merchant its rule's category, tags, and kind, filed by rule (S5.1)", () => {
    expect(Categorizer.categorize(set, Normalizer.normalize("AUTOMERCADO ESCAZU 042"))).toEqual({ categoryId: "groceries", tagIds: ["uni"], categorizedBy: "rule" });
    expect(Categorizer.categorize(set, "dtr inversiones hapi vt")).toEqual({ tagIds: [], kind: "transfer", categorizedBy: "rule" });
  });

  it("gives no category and no fallback, not even Other, without a rule (S5.2)", () => {
    expect(Categorizer.categorize(set, "unknown shop")).toEqual({ categorizedBy: null });
    expect(Categorizer.categorize(set, undefined)).toEqual({ categorizedBy: null });
  });

  it("has no global rules: an empty rule set covers nothing (S5.6)", () => {
    expect(Categorizer.categorize(RuleSet.from([]), "automercado escazu")).toEqual({ categorizedBy: null });
  });

  it("gives the same result every time (S5.4)", () => {
    const first = Categorizer.categorize(set, "automercado escazu");
    for (let i = 0; i < 10; i++) expect(Categorizer.categorize(RuleSet.from([...rules].reverse()), "automercado escazu")).toEqual(first);
  });

  it("covers the merchant in both currencies: the result carries no currency (spec Edge Cases)", () => {
    const crc = Categorizer.categorize(set, Normalizer.normalize("Automercado Escazu 17"));
    const usd = Categorizer.categorize(set, Normalizer.normalize("AUTOMERCADO ESCAZU 042"));
    expect(crc).toEqual(usd);
    expect(JSON.stringify(crc)).not.toContain("currency");
  });
});
