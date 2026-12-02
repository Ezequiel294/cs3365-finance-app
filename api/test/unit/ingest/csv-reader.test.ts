import { describe, expect, it } from "vitest";
import { CsvReader } from "../../../src/ingest/csv-reader";

function bytes(text: string, encoding: "utf-8" | "latin1" = "utf-8"): Uint8Array {
  return new Uint8Array(Buffer.from(text, encoding === "utf-8" ? "utf8" : "latin1"));
}

describe("CsvReader (bank-formats.md §1)", () => {
  it("decodes UTF-8 and splits on CRLF or LF", () => {
    expect(CsvReader.decode(bytes("a\r\nb\nc"))).toEqual(["a", "b", "c"]);
  });

  it("falls back to Windows-1252 when UTF-8 is invalid", () => {
    // 0xF3 is 'ó' in Windows-1252 and an invalid lone byte in UTF-8.
    const latin = bytes("Transacci\u00f3n", "latin1");
    expect(CsvReader.decode(latin)).toEqual(["Transacción"]);
  });

  it("strips a leading BOM", () => {
    const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...bytes("header")]);
    expect(CsvReader.decode(withBom)).toEqual(["header"]);
  });

  it("normalizes accents and case for header and marker comparison", () => {
    expect(CsvReader.normalize("  Código de Transacción ")).toBe("codigo de transaccion");
    expect(CsvReader.normalize("Detalle de Estado Bancario")).toBe("detalle de estado bancario");
  });

  it("splits a line on a delimiter and trims", () => {
    expect(CsvReader.split("a, b , c", ",")).toEqual(["a", "b", "c"]);
    expect(CsvReader.split("x;y;", ";")).toEqual(["x", "y", ""]);
  });
});
