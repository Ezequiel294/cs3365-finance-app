import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { generateStatement } from "../../scripts/generate-statement";
import { Normalizer } from "../../src/categorize/normalizer";
import { CsvReader } from "../../src/ingest/csv-reader";
import { CsvTemplateParser } from "../../src/ingest/csv-template-parser";
import { ParsedRowSchema } from "../../src/ingest/parsed-row-schema";
import { TemplateRegistry } from "../../src/ingest/template-registry";
import type { Account } from "@shared/types";

const BAC_USD: Account = { id: "bac-usd", name: "BAC dólares", bank: "BAC", currency: "USD", iban: "CR00010200001234567890", cardLast4s: [], transactionCount: 0, version: 1 };

/** T142: the SC-004 load file is a BAC export the real parser reads without a row error. */
describe("generate-statement (T142, SC-004)", () => {
  it("writes 5,000 BAC rows under 1 MiB whose totals line matches the rows", () => {
    const bytes = generateStatement({ rows: 5000 });
    expect(bytes.length).toBeLessThan(1024 * 1024);
    const lines = CsvReader.decode(new Uint8Array(bytes));
    const template = TemplateRegistry.detect(lines);
    expect(template?.bank).toBe("BAC");
    const data = CsvTemplateParser.extract(lines, template!);
    expect(data.rows).toHaveLength(5000);
    let out = 0;
    let inn = 0;
    let outCount = 0;
    for (const row of data.rows) {
      const parsed = CsvTemplateParser.parseRow(row, template!, data.meta, BAC_USD);
      ParsedRowSchema.parse(parsed);
      if (parsed.direction === "out") {
        out += parsed.amountMinor;
        outCount += 1;
      } else inn += parsed.amountMinor;
    }
    expect(data.checksum).toEqual({ expectedOutMinor: out, expectedInMinor: inn, expectedOutCount: outCount, expectedInCount: 5000 - outCount });
    expect(data.meta.iban).toBe("CR00010200001234567890");
  });

  it("gives every row its own reference, so no row is taken for an earlier import", () => {
    const lines = CsvReader.decode(new Uint8Array(generateStatement({ rows: 5000 })));
    const template = TemplateRegistry.detect(lines)!;
    const refs = CsvTemplateParser.extract(lines, template).rows.map((r) => r.fields[(template.columns as Record<string, string>).ref]);
    expect(new Set(refs).size).toBe(5000);
  });
});

/** T093: 001's SC-004 re-measured with rows covered by the user's rules (research R8). */
describe("generate-statement with repeated merchants (T093)", () => {
  const MERCHANTS = ["SODA LA ESQUINA", "FARMACIA FISCHEL", "GASOLINERA DELTA", "LIBRERIA LEHMANN"];

  it("spreads the given merchant texts, with store numbers, evenly over every row", () => {
    const bytes = generateStatement({ rows: 5000, merchants: MERCHANTS });
    expect(bytes.length).toBeLessThan(1024 * 1024);
    const lines = CsvReader.decode(new Uint8Array(bytes));
    const template = TemplateRegistry.detect(lines)!;
    const data = CsvTemplateParser.extract(lines, template);
    expect(data.rows).toHaveLength(5000);
    const keys = new Map<string, number>();
    let out = 0;
    let inn = 0;
    for (const row of data.rows) {
      const parsed = CsvTemplateParser.parseRow(row, template, data.meta, BAC_USD);
      ParsedRowSchema.parse(parsed);
      const key = Normalizer.normalize(parsed.merchantRaw)!;
      keys.set(key, (keys.get(key) ?? 0) + 1);
      if (parsed.direction === "out") out += parsed.amountMinor; else inn += parsed.amountMinor;
    }
    expect([...keys.keys()].sort()).toEqual(MERCHANTS.map((m) => m.toLowerCase()).sort());
    for (const n of keys.values()) expect(n).toBe(1250);
    expect(data.checksum).toMatchObject({ expectedOutMinor: out, expectedInMinor: inn });
    // Store numbers differ, so the raw texts are not all the same.
    expect(new Set(data.rows.map((r) => r.fields[(template.columns as Record<string, string>).description])).size).toBeGreaterThan(MERCHANTS.length);
  });

  it("leaves the default file unchanged", () => {
    const hash = (b: Buffer) => createHash("sha256").update(b).digest("hex");
    expect(hash(generateStatement({ rows: 5000, merchants: [] }))).toBe(hash(generateStatement({ rows: 5000 })));
    expect(generateStatement({ rows: 5000 }).length).toBe(423145);
  });
});
