import { describe, expect, it } from "vitest";
import { combine, parseRate } from "./fx";

// 005 T014: the exact conversion of research R4 (S2.3, S2.4, FR-009, SC-004).
describe("parseRate (research R4: the published text as an exact fraction)", () => {
  it("reads 510.95 as 51095 / 100", () => {
    expect(parseRate("510.95")).toEqual({ numerator: BigInt(51095), scale: BigInt(100) });
  });

  it("keeps every decimal of a rate published with 8", () => {
    expect(parseRate("510.12345678")).toEqual({ numerator: BigInt(51012345678), scale: BigInt(100000000) });
    expect(parseRate("503.1")).toEqual({ numerator: BigInt(5031), scale: BigInt(10) });
    expect(parseRate("503")).toEqual({ numerator: BigInt(503), scale: BigInt(1) });
  });

  it("refuses a rate that is not a positive number", () => {
    for (const bad of ["0", "0.00", "-510.95", "", "abc", "5e2", "510,95", " 510.95", "1.2.3", "NaN"]) {
      expect(() => parseRate(bad), JSON.stringify(bad)).toThrow();
    }
  });
});

describe("combine (research R4: one rounding, half to even)", () => {
  it("₡52,300 and $3,314.91 at 510.95 is ₡1,746,053 in colones", () => {
    expect(combine(5230000, 331491, "510.95", "CRC")).toBe(174605300);
  });

  it("$3,314.91 and ₡52,300 at 510.95 is $3,417.27 in dollars", () => {
    expect(combine(331491, 5230000, "510.95", "USD")).toBe(341727);
  });

  it("rounds a value exactly halfway to the even whole colón", () => {
    expect(combine(50, 0, "1", "CRC")).toBe(0); // ₡0.50 → ₡0 (0 is even)
    expect(combine(150, 0, "1", "CRC")).toBe(200); // ₡1.50 → ₡2
    expect(combine(250, 0, "1", "CRC")).toBe(200); // ₡2.50 → ₡2
    expect(combine(0, 1, "250", "CRC")).toBe(200); // 1 cent at 250 is ₡2.50 → ₡2
    expect(combine(0, 1, "350", "CRC")).toBe(400); // ₡3.50 → ₡4
  });

  it("rounds a value exactly halfway to the even cent", () => {
    expect(combine(0, 1, "2", "USD")).toBe(0); // 0.5 cent → 0
    expect(combine(0, 3, "2", "USD")).toBe(2); // 1.5 cents → 2
    expect(combine(0, 5, "2", "USD")).toBe(2); // 2.5 cents → 2
    expect(combine(1, 1, "2", "USD")).toBe(2); // 1.5 → 2
  });

  it("rounds halves to even below zero too", () => {
    expect(combine(-250, 0, "1", "CRC")).toBe(-200); // −₡2.50 → −₡2
    expect(combine(-350, 0, "1", "CRC")).toBe(-400); // −₡3.50 → −₡4
    expect(combine(0, -5, "2", "USD")).toBe(-2); // −2.5 cents → −2
    expect(combine(0, -3, "2", "USD")).toBe(-2); // −1.5 cents → −2
  });

  it("adds a negative part as it is", () => {
    // Refunds larger than purchases in dollars: −$10.00 at 500 is −₡5,000.
    expect(combine(1000000, -1000, "500", "CRC")).toBe(500000);
    expect(combine(-1000, 1000000, "500", "USD")).toBe(1000);
  });

  it("uses a rate with 8 decimals exactly", () => {
    // 1,000,000 cents × 510.12345678 = 510,123,456.78 céntimos → ₡5,101,235
    expect(combine(0, 1000000, "510.12345678", "CRC")).toBe(510123500);
  });

  it("always gives an integer, a multiple of 100 for colones", () => {
    for (const [own, other] of [[1, 1], [12345, 6789], [-777, 333], [999999, 1]]) {
      const crc = combine(own, other, "503.12", "CRC");
      const usd = combine(own, other, "503.12", "USD");
      expect(Number.isInteger(crc) && crc % 100 === 0, `${own},${other}`).toBe(true);
      expect(Number.isInteger(usd), `${own},${other}`).toBe(true);
    }
  });
});
