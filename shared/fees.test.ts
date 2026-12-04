import { describe, expect, it } from "vitest";
import { explain, fee, grossUp, parsePercent, suggest } from "./fees";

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

// 007 T051: the suggestion, its explanation, and percentages typed as text
// (S3.2, FR-023, FR-024, FR-026, SC-002; research R5).
const zero = { flatCents: 0, percentBps: 0 };
const HAPI = {
  name: "Hapi",
  fees: {
    deposit: { flatCents: 0, percentBps: 155 },
    withdrawal: { flatCents: 2_500, percentBps: 0 },
    buy: { security: { flatCents: 15, percentBps: 0 }, crypto: { flatCents: 0, percentBps: 100 } },
    sell: { security: { flatCents: 15, percentBps: 0 }, crypto: { flatCents: 0, percentBps: 100 } },
  },
};

describe("suggest and explain", () => {
  it("picks the fee for the type and asset class", () => {
    expect(suggest(HAPI, "BUY", "CRYPTO", 20_000)).toEqual({ commissionCents: 200, explanation: "Hapi buy fee, crypto: 1% of $200.00 = $2.00" });
    expect(suggest(HAPI, "BUY", "SECURITY", 10_122)).toEqual({ commissionCents: 15, explanation: "Hapi buy fee, stocks and ETFs: $0.15 flat" });
    expect(suggest(HAPI, "SELL", "CRYPTO", 30_000)).toMatchObject({ commissionCents: 300 });
    expect(suggest(HAPI, "DEPOSIT", undefined, 30_000)).toEqual({ commissionCents: 465, explanation: "Hapi deposit fee: 1.55% of $300.00 = $4.65" });
    expect(suggest(HAPI, "WITHDRAWAL", undefined, 50_000)).toEqual({ commissionCents: 2_500, explanation: "Hapi withdrawal fee: $25.00 flat" });
  });

  it("explains a flat part plus a percentage, and no fee", () => {
    expect(explain("Test", "WITHDRAWAL", undefined, { flatCents: 500, percentBps: 100 }, 10_000)).toBe("Test withdrawal fee: $5.00 flat + 1% of $100.00 = $6.00");
    expect(explain("Test", "BUY", "SECURITY", zero, 10_000)).toBe("Test buy fee, stocks and ETFs: none");
  });
});

describe("parsePercent", () => {
  it("parses decimal text to basis points, at most two decimals, 0 to 99.99", () => {
    expect(parsePercent("1.55")).toBe(155);
    expect(parsePercent("1")).toBe(100);
    expect(parsePercent("0")).toBe(0);
    expect(parsePercent(" 99.99 ")).toBe(9_999);
    expect(parsePercent("")).toBe(0);
    expect(parsePercent("100")).toBeNull();
    expect(parsePercent("1.555")).toBeNull();
    expect(parsePercent("-1")).toBeNull();
    expect(parsePercent("abc")).toBeNull();
  });
});

// 007 T062: a deposit entered as the amount that arrived (S4.2, FR-027, SC-002; research R5).
describe("grossUp", () => {
  it("works out the amount sent and the fee from what arrived", () => {
    expect(grossUp({ flatCents: 0, percentBps: 155 }, 29_535)).toEqual({ sentCents: 30_000, feeCents: 465 });
    expect(fee({ flatCents: 0, percentBps: 155 }, 30_000)).toBe(465);
  });

  it("adds the flat part before grossing up", () => {
    // (1000 + 25) × 10000 ÷ 9900 = 1035.35 → 1035; its fee 25 + 10.35 → 35; 1035 − 35 = 1000.
    expect(grossUp({ flatCents: 25, percentBps: 100 }, 1_000)).toEqual({ sentCents: 1_035, feeCents: 35 });
    expect(grossUp({ flatCents: 500, percentBps: 0 }, 1_000)).toEqual({ sentCents: 1_500, feeCents: 500 });
    expect(grossUp({ flatCents: 0, percentBps: 0 }, 1_000)).toEqual({ sentCents: 1_000, feeCents: 0 });
  });
});
