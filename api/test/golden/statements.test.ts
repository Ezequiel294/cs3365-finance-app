import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CsvReader } from "../../src/ingest/csv-reader";
import { CsvTemplateParser } from "../../src/ingest/csv-template-parser";
import { KindResolver } from "../../src/ingest/kind-resolver";
import { TemplateRegistry } from "../../src/ingest/template-registry";
import { ParsedRowSchema } from "../../src/ingest/parsed-row-schema";
import type { Account } from "@shared/types";

const SAMPLES = join(__dirname, "..", "..", "..", "docs", "samples");

const ACCOUNTS: Account[] = [
  { id: "bac-usd", name: "BAC dólares", bank: "BAC", currency: "USD", iban: "CR00010200001234567890", cardLast4s: [], transactionCount: 0, version: 1 },
  { id: "bac-crc", name: "BAC colones", bank: "BAC", currency: "CRC", iban: "CR00010200000123456781", cardLast4s: ["1111"], transactionCount: 0, version: 1 },
  { id: "bn-usd", name: "BN dólares", bank: "BN", currency: "USD", cardLast4s: [], transactionCount: 0, version: 1 },
  { id: "bn-crc", name: "BN colones", bank: "BN", currency: "CRC", cardLast4s: ["2222"], transactionCount: 0, version: 1 },
];

const ownIbans = ACCOUNTS.map((a) => a.iban).filter(Boolean) as string[];

function parseSample(file: string, account: Account) {
  const bytes = new Uint8Array(readFileSync(join(SAMPLES, file)));
  const lines = CsvReader.decode(bytes);
  const template = TemplateRegistry.detect(lines);
  if (!template) throw new Error("no template");
  const data = CsvTemplateParser.extract(lines, template);
  const rows = data.rows.map((row) => {
    const parsed = CsvTemplateParser.parseRow(row, template, data.meta, account);
    ParsedRowSchema.parse(parsed);
    parsed.kind = KindResolver.resolve(parsed, template.kindRules, ownIbans, data.meta.holderName ?? "");
    return parsed;
  });
  return { template, data, rows };
}

function counts(rows: { kind: string }[]) {
  const out: Record<string, number> = {};
  for (const r of rows) out[r.kind] = (out[r.kind] ?? 0) + 1;
  return out;
}

describe("BAC statement (bank-formats.md §5)", () => {
  const { template, data, rows } = parseSample("bac-statement-usd.csv", ACCOUNTS[0]);

  it("detects the BAC template and reads the preamble", () => {
    expect(template.id).toBe("bac-transacciones-mes");
    expect(data.meta.currency).toBe("USD");
    expect(data.meta.iban).toBe("CR00010200001234567890");
    expect(data.meta.holderName).toBe("ANA MARIA PRUEBA SOLANO");
  });

  it("reads 65 rows", () => {
    expect(rows).toHaveLength(65);
  });

  it("splits the rows into out and in with the printed totals", () => {
    const out = rows.filter((r) => r.direction === "out");
    const inn = rows.filter((r) => r.direction === "in");
    expect(out).toHaveLength(61);
    expect(inn).toHaveLength(4);
    expect(out.reduce((s, r) => s + r.amountMinor, 0)).toBe(203243);
    expect(inn.reduce((s, r) => s + r.amountMinor, 0)).toBe(191367);
    expect(data.checksum).toMatchObject({ expectedOutMinor: 203243, expectedInMinor: 191367 });
  });

  it("assigns the kinds of §5", () => {
    expect(counts(rows)).toEqual({ transfer: 58, payment_sent: 2, sinpe_sent: 2, purchase: 1, sinpe_received: 1, income: 1 });
  });

  it("matches the selected rows field by field", () => {
    const byRef = new Map(rows.map((r) => [r.statementRef, r]));
    expect(byRef.get("406477115")).toMatchObject({ localDate: "2026-10-01", merchantRaw: "TEF A : 123456781", direction: "out", amountMinor: 1549, kind: "transfer", currency: "USD" });
    expect(byRef.get("958480982")).toMatchObject({ localDate: "2026-10-05", merchantRaw: "SINPE MOVIL Gasolina_______", direction: "out", amountMinor: 1111, kind: "sinpe_sent" });
    expect(byRef.get("951570525")).toMatchObject({ localDate: "2026-10-10", merchantRaw: "Pago Liberty Móvil (Movistar 8", direction: "out", amountMinor: 2738, kind: "purchase" });
    expect(byRef.get("666456850")).toMatchObject({ localDate: "2026-10-12", merchantRaw: "DTR:inversiones_hapi_VT", direction: "out", amountMinor: 30500, kind: "payment_sent" });
    expect(byRef.get("301433811")).toMatchObject({ localDate: "2026-10-20", merchantRaw: "DTR SINPE ANA_MARIA_PRUEBA_SOL", direction: "in", amountMinor: 100000, kind: "transfer" });
    expect(byRef.get("406457526")).toMatchObject({ localDate: "2026-10-20", merchantRaw: "TEF A : 987654321", direction: "out", amountMinor: 100000, kind: "payment_sent" });
    expect(byRef.get("960482912")).toMatchObject({ localDate: "2026-10-30", merchantRaw: "CD SINPE 213585__", direction: "in", amountMinor: 71336, kind: "sinpe_received" });
    expect(byRef.get("103152278")).toMatchObject({ localDate: "2026-10-31", merchantRaw: "INTERESES", direction: "in", amountMinor: 31, kind: "income" });
  });
});

describe("BN statement (bank-formats.md §5)", () => {
  const { template, data, rows } = parseSample("bn-statement-usd.csv", ACCOUNTS[2]);

  it("detects the BN template", () => {
    expect(template.id).toBe("bn-consulta-saldos");
  });

  it("reads 5 rows with the printed totals", () => {
    expect(rows).toHaveLength(5);
    const out = rows.filter((r) => r.direction === "out");
    const inn = rows.filter((r) => r.direction === "in");
    expect(out.reduce((s, r) => s + r.amountMinor, 0)).toBe(130465);
    expect(inn.reduce((s, r) => s + r.amountMinor, 0)).toBe(130500);
    expect(data.checksum).toMatchObject({ expectedOutMinor: 130465, expectedInMinor: 130500 });
  });

  it("assigns 2 purchases and 3 incomes", () => {
    expect(counts(rows)).toEqual({ purchase: 2, income: 3 });
  });

  it("matches the selected rows", () => {
    const byRef = new Map(rows.map((r) => [r.statementRef, r]));
    expect(byRef.get("85365331")).toMatchObject({ localDate: "2026-10-20", merchantRaw: "ABOGADO", direction: "out", amountMinor: 100000, kind: "purchase", currency: "USD" });
    expect(byRef.get("10605622")).toMatchObject({ localDate: "2026-10-12", merchantRaw: "PAGO SPAY 723329", direction: "out", amountMinor: 30465, kind: "purchase" });
    expect(byRef.get("10602201")).toMatchObject({ localDate: "2026-10-12", merchantRaw: "INVERSIONES HAPI VT", direction: "in", amountMinor: 30500, kind: "income" });
  });
});

// 005 T039: every recorded row has the amount printed on its line and the statement's or the
// account's currency, with no currency asked (S3.1–S3.4, FR-014, FR-015, SC-002).
/** The amounts printed on each detail line, read straight from the file (an oracle apart from the parser). */
function printedAmounts(file: string): { cents: number; direction: "out" | "in" }[] {
  const text = CsvReader.decode(new Uint8Array(readFileSync(join(SAMPLES, file))));
  const cents = (s: string) => {
    const t = s.trim().replace(/,/g, "");
    const [whole, frac = ""] = t.split(".");
    return Number(whole) * 100 + Number((frac + "00").slice(0, 2));
  };
  if (file.startsWith("bac")) {
    return text.filter((l) => /^\d{2}\/\d{2}\/\d{4},/.test(l.trim())).map((l) => {
      const f = l.split(",");
      const debit = cents(f[4]);
      return debit > 0 ? { cents: debit, direction: "out" as const } : { cents: cents(f[5]), direction: "in" as const };
    });
  }
  return text.filter((l) => /^\d*;\d{2}\/\d{2}\/\d{4};/.test(l.trim())).map((l) => {
    const f = l.split(";");
    return f[3].trim() ? { cents: cents(f[3]), direction: "out" as const } : { cents: cents(f[4]), direction: "in" as const };
  });
}

describe("05-S06 amounts and currencies equal the files (S3.1–S3.4, SC-002)", () => {
  it.each([["bac-statement-usd.csv", ACCOUNTS[0], 65], ["bn-statement-usd.csv", ACCOUNTS[2], 5]] as const)("%s: every row has its printed amount, to the minor unit, in USD", (file, account, n) => {
    const { rows } = parseSample(file, account);
    const printed = printedAmounts(file);
    expect(printed).toHaveLength(n);
    expect(rows.map((r) => ({ cents: r.amountMinor, direction: r.direction }))).toEqual(printed);
    for (const r of rows) expect(r.currency).toBe("USD");
    for (const r of rows) expect(Object.keys(r).filter((k) => /usd|fx|rate/i.test(k))).toEqual([]);
  });

  it("takes a BAC statement's currency from its Moneda, whatever the account says (S3.1, FR-014)", () => {
    const { data, rows } = parseSample("bac-statement-usd.csv", { ...ACCOUNTS[0], currency: "CRC" });
    expect(data.meta.currency).toBe("USD");
    for (const r of rows) expect(r.currency).toBe("USD");
  });

  it("takes a Banco Nacional statement's currency from the account it is imported into (S3.2, FR-014)", () => {
    expect(parseSample("bn-statement-usd.csv", ACCOUNTS[2]).rows.every((r) => r.currency === "USD")).toBe(true);
    expect(parseSample("bn-statement-usd.csv", { ...ACCOUNTS[2], currency: "CRC" }).rows.every((r) => r.currency === "CRC")).toBe(true);
  });
});
