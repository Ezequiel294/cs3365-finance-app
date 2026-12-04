import { describe, expect, it } from "vitest";
import { MAX_QUANTITY_E8, formatUnits, parseUnits } from "./units";

// 007 T007: units to 8 decimals, exactly (S1.5, FR-004, SC-008; research R2).
describe("parseUnits", () => {
  it("turns decimal text into hundred-millionths exactly", () => {
    expect(parseUnits("0.6533")).toBe(65_330_000);
    expect(parseUnits("0.00271234")).toBe(271_234);
    expect(parseUnits("1")).toBe(100_000_000);
    expect(parseUnits(" 12.5 ")).toBe(1_250_000_000);
    expect(parseUnits(".5")).toBe(50_000_000);
    expect(parseUnits("0.1")).toBe(10_000_000);
  });

  it("refuses a 9th decimal, a negative, text, and more than 9 × 10¹⁵", () => {
    expect(parseUnits("0.000000001")).toBeNull();
    expect(parseUnits("-1")).toBeNull();
    expect(parseUnits("abc")).toBeNull();
    expect(parseUnits("")).toBeNull();
    expect(parseUnits("1e3")).toBeNull();
    expect(parseUnits("90000000")).toBe(MAX_QUANTITY_E8);
    expect(parseUnits("90000000.00000001")).toBeNull();
    expect(MAX_QUANTITY_E8).toBe(9_000_000_000_000_000);
  });
});

describe("formatUnits", () => {
  it("drops trailing zeros", () => {
    expect(formatUnits(65_330_000)).toBe("0.6533");
    expect(formatUnits(271_234)).toBe("0.00271234");
    expect(formatUnits(100_000_000)).toBe("1");
    expect(formatUnits(1_250_000_000)).toBe("12.5");
    expect(formatUnits(0)).toBe("0");
    expect(formatUnits(MAX_QUANTITY_E8)).toBe("90000000");
  });
});
