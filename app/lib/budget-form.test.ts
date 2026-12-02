import { describe, expect, it } from "vitest";
import { limitText, parseLimit } from "./budget-form";

describe("budget form limit (S1.9)", () => {
  it("reads whole colones and dollars with cents as minor units", () => {
    expect(parseLimit("45,000", "CRC")).toBe(4500000);
    expect(parseLimit("300", "USD")).toBe(30000);
    expect(parseLimit("$12.5", "USD")).toBe(1250);
  });
  it("refuses text, negative amounts, and colones with decimals", () => {
    expect(parseLimit("", "USD")).toBeUndefined();
    expect(parseLimit("-5", "USD")).toBeUndefined();
    expect(parseLimit("abc", "CRC")).toBeUndefined();
    expect(parseLimit("10.50", "CRC")).toBeUndefined();
  });
  it("shows a stored limit again", () => {
    expect(limitText(4500000)).toBe("45000");
    expect(limitText(1250)).toBe("12.50");
    expect(limitText(undefined)).toBe("");
  });
});
