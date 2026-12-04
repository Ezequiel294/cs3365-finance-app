import { describe, expect, it } from "vitest";
import { centsInput, grossFromPrice, parseCents } from "./investment-form";

// 007 T038: the form's amounts in exact cents (FR-008, FR-042).
describe("investment form amounts", () => {
  it("parses dollars to cents, zero only when allowed", () => {
    expect(parseCents("101.22")).toBe(10_122);
    expect(parseCents("1,000.5")).toBe(100_050);
    expect(parseCents("0")).toBeNull();
    expect(parseCents("0", true)).toBe(0);
    expect(parseCents("-1")).toBeNull();
    expect(parseCents("1.234")).toBeNull();
    expect(centsInput(10_122)).toBe("101.22");
  });

  it("pre-fills the gross from units × price, rounded half to even", () => {
    // 0.6533 units at $154.94 = $101.222302 → $101.22.
    expect(grossFromPrice(65_330_000, 154_940_000)).toBe(10_122);
    // Half a bitcoin at $100,000.
    expect(grossFromPrice(50_000_000, 100_000_000_000)).toBe(5_000_000);
  });
});
