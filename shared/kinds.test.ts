import { describe, expect, it } from "vitest";
import { isKindAllowed, KINDS_BY_DIRECTION } from "./kinds";

describe("Kinds per direction (data-model.md, S4.10)", () => {
  it("offers five types for money out", () => {
    expect(KINDS_BY_DIRECTION.out).toEqual(["purchase", "sinpe_sent", "payment_sent", "transfer", "card_payment"]);
  });

  it("offers four types for money in", () => {
    expect(KINDS_BY_DIRECTION.in).toEqual(["income", "sinpe_received", "refund", "transfer"]);
  });

  it("checks a kind against a direction", () => {
    expect(isKindAllowed("out", "card_payment")).toBe(true);
    expect(isKindAllowed("in", "card_payment")).toBe(false);
    expect(isKindAllowed("out", "refund")).toBe(false);
    expect(isKindAllowed("in", "transfer")).toBe(true);
  });
});
