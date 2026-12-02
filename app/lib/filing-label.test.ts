import { describe, expect, it } from "vitest";
import { filingLabel } from "./filing-label";

describe("filingLabel (FR-005, FR-009, FR-024; class diagram 2d 'Filed by')", () => {
  it("says 'Filed by you' for a category the user chose", () => {
    expect(filingLabel({ categoryId: "groceries", categorizedBy: "user", merchantRaw: "AUTOMERCADO" })).toBe("Filed by you");
  });

  it("says 'Needs a category' without a category, even with tags", () => {
    expect(filingLabel({ tagIds: ["uni"] })).toBe("Needs a category");
    expect(filingLabel({})).toBe("Needs a category");
  });
});

describe("filingLabel for a rule (S5.5, FR-024)", () => {
  it("names the merchant of the rule", () => {
    expect(filingLabel({ categoryId: "groceries", categorizedBy: "rule", merchantRaw: "AUTOMERCADO ESCAZU 042" })).toBe("Filed by your rule for AUTOMERCADO ESCAZU 042");
  });
});
