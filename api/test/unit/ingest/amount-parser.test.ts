import { describe, expect, it } from "vitest";
import { AmountParser } from "../../../src/ingest/amount-parser";

describe("AmountParser.parse (bank-formats.md §1)", () => {
  it("reads the documented examples", () => {
    expect(AmountParser.parse("1,000.00")).toBe(100000);
    expect(AmountParser.parse("3948.11")).toBe(394811);
    expect(AmountParser.parse("CRC 2,000.00")).toBe(200000);
    expect(AmountParser.parse("CRC 113,00")).toBe(11300);
  });

  it("treats a decimal comma like a decimal point (Banco Nacional)", () => {
    expect(AmountParser.parse("113,00")).toBe(11300);
    expect(AmountParser.parse("1.304,65")).toBe(130465);
  });

  it("reads whole numbers with thousands separators", () => {
    expect(AmountParser.parse("1,000")).toBe(100000);
    expect(AmountParser.parse("1.000")).toBe(100000);
    expect(AmountParser.parse("200")).toBe(20000);
  });

  it("treats empty text and 0.00 as no amount", () => {
    expect(AmountParser.parse("")).toBe(0);
    expect(AmountParser.parse("0.00")).toBe(0);
    expect(AmountParser.parse("   ")).toBe(0);
  });
});
