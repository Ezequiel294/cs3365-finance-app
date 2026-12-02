import { describe, expect, it } from "vitest";
import { flow, formatMoney } from "./money";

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
