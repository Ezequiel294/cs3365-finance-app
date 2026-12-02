import { describe, expect, it } from "vitest";
import { rememberQuestion, ruleSavedToast } from "./remember-prompt";

describe("remember wording (research R10, class diagram 2d)", () => {
  it("asks about the category, the type, or both", () => {
    expect(rememberQuestion({ merchant: "Spotify", category: "Subscriptions" })).toBe("Always file Spotify as Subscriptions?");
    expect(rememberQuestion({ merchant: "DTR:inversiones_hapi_VT", type: "Between my own accounts" })).toBe("Always record DTR:inversiones_hapi_VT as Between my own accounts?");
    expect(rememberQuestion({ merchant: "Spotify", category: "Subscriptions", type: "Purchase" })).toBe("Always file Spotify as Subscriptions, recorded as Purchase?");
  });

  it("confirms a saved rule, with how many waiting transactions it filed", () => {
    expect(ruleSavedToast({ merchant: "Automercado", filed: 0, typeOnly: false })).toBe("Rule saved.");
    expect(ruleSavedToast({ merchant: "Automercado", filed: 4, typeOnly: false })).toBe("Rule saved. Filed 4 more from Automercado.");
    expect(ruleSavedToast({ merchant: "DTR:inversiones_hapi_VT", filed: 2, typeOnly: true })).toBe("Rule saved. 2 more from DTR:inversiones_hapi_VT no longer need a category.");
  });
});
