import { describe, expect, it } from "vitest";
import { barFraction, barMaximum } from "../ui/charts/scale";

// 004 T031: the bar arithmetic of BarList (class diagram 2c).
describe("barMaximum and barFraction (class diagram 2c BarList)", () => {
  it("takes the largest value as the maximum", () => {
    expect(barMaximum([{ valueMinor: 100 }, { valueMinor: 400 }, { valueMinor: 250 }])).toBe(400);
  });

  it("is at least the largest marker, so a marker is never outside the track", () => {
    expect(barMaximum([{ valueMinor: 28600, markerMinor: 30000 }, { valueMinor: 1000 }])).toBe(30000);
    expect(barMaximum([{ valueMinor: 50000, markerMinor: 30000 }])).toBe(50000);
  });

  it("gives a bar length of value ÷ maximum, never below 0 or above 1", () => {
    expect(barFraction(100, 400)).toBe(0.25);
    expect(barFraction(400, 400)).toBe(1);
    expect(barFraction(-50, 400)).toBe(0);
    expect(barFraction(5, 0)).toBe(0);
  });

  it("ignores rows below zero for the maximum", () => {
    expect(barMaximum([{ valueMinor: -900 }, { valueMinor: 300 }])).toBe(300);
    expect(barMaximum([])).toBe(0);
  });
});
