import { describe, expect, it } from "vitest";
import { fee } from "./fees";

// 007 T008: a fee is its flat part plus its percentage of the base, rounded half to even once
// (FR-024, SC-002; research R5; data-model.md Broker.fees).
describe("fee", () => {
  it("adds the flat part and the percentage of the base", () => {
    expect(fee({ flatCents: 0, percentBps: 155 }, 30_000)).toBe(465);
    expect(fee({ flatCents: 15, percentBps: 0 }, 10_122)).toBe(15);
    expect(fee({ flatCents: 0, percentBps: 100 }, 20_000)).toBe(200);
    expect(fee({ flatCents: 25, percentBps: 100 }, 20_000)).toBe(225);
    expect(fee({ flatCents: 0, percentBps: 0 }, 99_999)).toBe(0);
  });

  it("rounds half a cent to even, once", () => {
    // 1% of 50 cents is 0.5 → 0; 1% of 150 cents is 1.5 → 2; 1% of 250 is 2.5 → 2.
    expect(fee({ flatCents: 0, percentBps: 100 }, 50)).toBe(0);
    expect(fee({ flatCents: 0, percentBps: 100 }, 150)).toBe(2);
    expect(fee({ flatCents: 0, percentBps: 100 }, 250)).toBe(2);
    // 1.55% of $1.10 is 1.705 cents → 2.
    expect(fee({ flatCents: 0, percentBps: 155 }, 110)).toBe(2);
  });

  it("is exact for a base past 2^53 ÷ 10,000", () => {
    expect(fee({ flatCents: 0, percentBps: 9_999 }, 9_000_000_000_000_000)).toBe(8_999_100_000_000_000);
  });
});
