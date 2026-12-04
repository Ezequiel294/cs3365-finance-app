import { describe, expect, it } from "vitest";
import { flow, formatMoney, roundHalfEven } from "./money";

describe("formatMoney (class diagram 2b Money)", () => {
  it("formats CRC with no decimals", () => {
    expect(formatMoney(1_400_000, "CRC")).toBe("₡14,000");
    expect(formatMoney(200_000, "CRC")).toBe("₡2,000");
    expect(formatMoney(11_300, "CRC")).toBe("₡113");
  });

  it("formats USD with two decimals", () => {
    expect(formatMoney(123_456, "USD")).toBe("$1,234.56");
    expect(formatMoney(31, "USD")).toBe("$0.31");
  });

  it("uses a real minus sign for negatives", () => {
    expect(formatMoney(-5_230, "USD")).toBe("−$52.30");
    expect(formatMoney(-200_000, "CRC")).toBe("−₡2,000");
  });

  it("adds a plus sign when signed", () => {
    expect(formatMoney(25_000, "USD", { signed: true })).toBe("+$250.00");
    expect(formatMoney(-25_000, "USD", { signed: true })).toBe("−$250.00");
    expect(formatMoney(0, "USD", { signed: true })).toBe("$0.00");
  });
});

describe("flow (data-model.md Flow)", () => {
  it("maps each kind to its flow", () => {
    expect(flow("purchase")).toBe("expense");
    expect(flow("sinpe_sent")).toBe("expense");
    expect(flow("payment_sent")).toBe("expense");
    expect(flow("refund")).toBe("refund");
    expect(flow("income")).toBe("income");
    expect(flow("sinpe_received")).toBe("income");
    expect(flow("transfer")).toBe("excluded");
    expect(flow("card_payment")).toBe("excluded");
  });
});

// 007 T008: half to even, once (FR-024, SC-002; research R5).
describe("roundHalfEven", () => {
  it("rounds a number's halves to the even neighbour", () => {
    expect(roundHalfEven(2.5)).toBe(2);
    expect(roundHalfEven(3.5)).toBe(4);
    expect(roundHalfEven(2.4)).toBe(2);
    expect(roundHalfEven(2.6)).toBe(3);
    expect(roundHalfEven(-2.5)).toBe(-2);
    expect(roundHalfEven(-3.5)).toBe(-4);
    expect(roundHalfEven(-2.6)).toBe(-3);
    expect(roundHalfEven(7)).toBe(7);
  });

  it("divides BigInts with the quotient rounded half to even", () => {
    expect(roundHalfEven(BigInt(5), BigInt(2))).toBe(BigInt(2));
    expect(roundHalfEven(BigInt(7), BigInt(2))).toBe(BigInt(4));
    expect(roundHalfEven(-BigInt(5), BigInt(2))).toBe(-BigInt(2));
    expect(roundHalfEven(-BigInt(7), BigInt(2))).toBe(-BigInt(4));
    expect(roundHalfEven(BigInt(10), BigInt(3))).toBe(BigInt(3));
    expect(roundHalfEven(BigInt(11), BigInt(3))).toBe(BigInt(4));
    expect(roundHalfEven(-BigInt(11), BigInt(3))).toBe(-BigInt(4));
    // Past 2^53: a cost of $100,000 times 1,000 units in hundred-millionths.
    expect(roundHalfEven(BigInt(10_000_000) * BigInt(100_000_000_000), BigInt(300_000_000_000))).toBe(BigInt(3_333_333));
  });
});
