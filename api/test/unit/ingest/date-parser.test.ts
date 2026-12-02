import { describe, expect, it } from "vitest";
import { DateParser } from "../../../src/ingest/date-parser";

describe("DateParser (bank-formats.md §1)", () => {
  it("reads dd/mm/yyyy", () => {
    expect(DateParser.dmy("01/10/2026")).toBe("2026-10-01");
    expect(DateParser.dmy("31/12/2026")).toBe("2026-12-31");
  });

  it("maps three-letter months in Spanish or English", () => {
    expect(DateParser.month("ene")).toBe(1);
    expect(DateParser.month("Jan")).toBe(1);
    expect(DateParser.month("Nov")).toBe(11);
    expect(DateParser.month("Ago")).toBe(8);
    expect(DateParser.month("aug")).toBe(8);
    expect(DateParser.month("set")).toBe(9);
    expect(DateParser.month("dic")).toBe(12);
  });

  it("reads 24-hour and 12-hour times", () => {
    expect(DateParser.time(12, 18)).toBe("12:18");
    expect(DateParser.time(10, 42, "a")).toBe("10:42");
    expect(DateParser.time(12, 5, "a")).toBe("00:05");
    expect(DateParser.time(1, 0, "p")).toBe("13:00");
    expect(DateParser.time(12, 0, "p")).toBe("12:00");
  });
});

describe("DateParser.dmy impossible dates (T165, FR-014, US4/AC3)", () => {
  it("refuses a day or month that does not exist", () => {
    expect(() => DateParser.dmy("31/02/2026")).toThrow();
    expect(() => DateParser.dmy("00/10/2026")).toThrow();
    expect(() => DateParser.dmy("15/13/2026")).toThrow();
    expect(DateParser.dmy("29/02/2028")).toBe("2028-02-29");
  });
});
