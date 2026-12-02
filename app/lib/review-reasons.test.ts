import { describe, expect, it } from "vitest";
import { reasonText } from "@/app/(app)/review/reasons";

describe("reasonText (T153, FR-024)", () => {
  it("words each reason code", () => {
    expect(reasonText("UNKNOWN_CARD:1111")).toBe("Card ending 1111 isn't linked to an account. Add the card to an account, then try again.");
  });

  it("tolerates an entry with no reason", () => {
    expect(reasonText(undefined)).toBe("This email could not be read.");
  });
});
