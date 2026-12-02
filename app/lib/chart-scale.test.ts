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

// 004 T054: ColumnChart arithmetic (class diagram 2c ColumnChart; S4.3).
import { columnHeight, columnPositions, niceTicks, tickLabel } from "../ui/charts/scale";

describe("columnPositions", () => {
  it.each([360, 1200])("places one to twelve months of two columns inside %i px, in order, with a 2 px gap", (width) => {
    for (let n = 1; n <= 12; n++) {
      const groups = columnPositions(n, width);
      expect(groups).toHaveLength(n);
      for (let i = 0; i < n; i++) {
        const [a, b] = groups[i].columns;
        expect(a).toBeGreaterThanOrEqual(0);
        expect(b + groups[i].columnWidth).toBeLessThanOrEqual(width);
        expect(b - (a + groups[i].columnWidth)).toBeCloseTo(2, 5);
        expect(groups[i].columnWidth).toBeGreaterThan(0);
        if (i > 0) expect(a).toBeGreaterThan(groups[i - 1].columns[1] + groups[i].columnWidth);
      }
    }
  });
});

describe("niceTicks and tick labels", () => {
  it("gives four ticks above zero in whole units of the currency, the top at or above the maximum", () => {
    const ticks = niceTicks(240000);
    expect(ticks).toHaveLength(5);
    expect(ticks[0]).toBe(0);
    expect(ticks[4]).toBeGreaterThanOrEqual(240000);
    for (const t of ticks) expect(t % 100).toBe(0);
    expect(niceTicks(0)).toEqual([0, 100, 200, 300, 400]);
  });

  it("labels ticks in whole units: '₡100,000', '$1,000', and zero as '₡0' or '$0'", () => {
    expect(tickLabel(10000000, "CRC")).toBe("₡100,000");
    expect(tickLabel(100000, "USD")).toBe("$1,000");
    expect(tickLabel(0, "CRC")).toBe("₡0");
    expect(tickLabel(0, "USD")).toBe("$0");
  });

  it("draws no column for a zero value", () => {
    expect(columnHeight(0, 1000, 200)).toBe(0);
    expect(columnHeight(500, 1000, 200)).toBe(100);
    expect(columnHeight(-5, 1000, 200)).toBe(0);
  });
});
