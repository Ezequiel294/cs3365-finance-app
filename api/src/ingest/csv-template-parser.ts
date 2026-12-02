import type { Account } from "@shared/types";
import { AmountParser } from "./amount-parser";
import { CsvReader } from "./csv-reader";
import { DateParser } from "./date-parser";
import type { CsvTemplate, ParsedTransaction, RawRow, StatementData, StatementMeta } from "./types";

/** Reads a statement's layout into rows, the preamble, and the printed totals (bank-formats.md). */
export const CsvTemplateParser = {
  extract(lines: string[], template: CsvTemplate): StatementData {
    return template.layout === "sectioned" ? extractSectioned(lines, template) : extractTable(lines, template);
  },

  parseRow(row: RawRow, template: CsvTemplate, meta: StatementMeta, account: Account): ParsedTransaction {
    const get = (col: string) => row.fields[col] ?? "";
    const debit = AmountParser.parse(get(template.columns.debit));
    const credit = AmountParser.parse(get(template.columns.credit));
    if ((debit > 0) === (credit > 0)) {
      throw new RowError(row.line, "A row must have exactly one of a debit or a credit.");
    }
    const direction = debit > 0 ? "out" : "in";
    const amountMinor = debit > 0 ? debit : credit;
    const description = get(template.columns.description).trim();
    const merchantRaw = template.merchant === "beforeLastSlash" ? beforeLastSlash(description) : description;
    let localDate: string;
    try {
      localDate = DateParser.dmy(get(template.columns.date));
    } catch {
      throw new RowError(row.line, "The date could not be read.");
    }
    const currency = template.currencySource === "preamble" ? meta.currency! : account.currency;
    return {
      accountId: account.id,
      localDate,
      direction,
      kind: direction === "out" ? "purchase" : "income",
      currency,
      amountMinor,
      merchantRaw,
      statementRef: get(template.columns.ref) || undefined,
      bankCode: template.columns.code ? get(template.columns.code) || undefined : undefined,
      source: "csv",
      sourceRef: get(template.columns.ref),
      line: row.line,
    };
  },
};

/** A row that cannot be read; carries the file line number and a reason (FR-014). */
export class RowError extends Error {
  constructor(readonly line: number | undefined, message: string) {
    super(message);
    this.name = "RowError";
  }
}

function beforeLastSlash(text: string): string {
  const i = text.lastIndexOf("/");
  return (i === -1 ? text : text.slice(0, i)).trim();
}

function rowFromFields(header: string[], values: string[], line: number): RawRow {
  const fields: Record<string, string> = {};
  header.forEach((h, i) => {
    fields[h] = values[i] ?? "";
  });
  return { fields, line };
}

function extractTable(lines: string[], template: CsvTemplate): StatementData {
  const rows: RawRow[] = [];
  let checksum: StatementData["checksum"];
  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim()) continue;
    const values = dropTrailingEmpty(CsvReader.split(line, template.delimiter));
    const fields = rowFromField(template.header, values);
    const total = template.totalRow;
    const isTotal = total && CsvReader.normalize(fields[total.column] ?? "") === total.value.toLowerCase();
    if (isTotal) {
      checksum = { expectedOutMinor: AmountParser.parse(fields[template.columns.debit]), expectedInMinor: AmountParser.parse(fields[template.columns.credit]) };
      continue;
    }
    if (!fields[template.columns.date]) continue;
    rows.push({ fields, line: i + 1 });
  }
  // The header is line 1, which detection compared with the template already (bank-formats.md §2).
  return { meta: {}, rows, checksum, columnsOk: true };
}

function rowFromField(header: string[], values: string[]): Record<string, string> {
  const fields: Record<string, string> = {};
  header.forEach((h, i) => {
    fields[h] = (values[i] ?? "").trim();
  });
  return fields;
}

function dropTrailingEmpty(values: string[]): string[] {
  const copy = [...values];
  if (copy.length && copy[copy.length - 1] === "") copy.pop();
  return copy;
}

function extractSectioned(lines: string[], template: CsvTemplate): StatementData {
  const header = template.header;
  const meta: StatementMeta = {};
  const rows: RawRow[] = [];
  let checksum: StatementData["checksum"];

  // Preamble: line 2 read with line 1 as its header.
  const preambleHeader = CsvReader.split(lines[0] ?? "", template.delimiter).map(CsvReader.normalize);
  const preambleValues = CsvReader.split(lines[1] ?? "", template.delimiter);
  const pre = template.preamble!;
  const field = (name: string) => {
    const idx = preambleHeader.indexOf(name);
    return idx === -1 ? "" : (preambleValues[idx] ?? "").trim();
  };
  meta.holderName = field(pre.fields.holderName) || undefined;
  meta.iban = field(pre.fields.iban) || undefined;
  meta.currency = (field(pre.fields.currency) || undefined) as StatementMeta["currency"];
  meta.statementDate = field(pre.fields.statementDate) || undefined;

  const markerIdx = lines.findIndex((l) => CsvReader.normalize(l) === template.detailMarker);
  const headerIdx = markerIdx + 1;
  // The line after the marker must be the template's column header (bank-formats.md §3, §5).
  const found = dropTrailingEmpty(CsvReader.split(lines[headerIdx] ?? "", template.delimiter).map(CsvReader.normalize));
  if (markerIdx === -1 || found.length !== header.length || found.some((h, i) => h !== header[i])) {
    return { meta, rows: [], checksum: undefined, columnsOk: false };
  }
  let i = headerIdx + 1;
  for (; i < lines.length; i += 1) {
    if (!lines[i].trim()) break; // first blank line ends the detail section
    const values = CsvReader.split(lines[i], template.delimiter);
    rows.push(rowFromFields(header, values, i + 1));
  }
  // Summary: the line starting with "Total,".
  for (; i < lines.length; i += 1) {
    const values = CsvReader.split(lines[i], template.delimiter);
    if (CsvReader.normalize(values[0] ?? "") === "total") {
      checksum = {
        expectedOutCount: Number((values[1] ?? "").trim()),
        expectedOutMinor: AmountParser.parse(values[2] ?? ""),
        expectedInCount: Number((values[3] ?? "").trim()),
        expectedInMinor: AmountParser.parse(values[4] ?? ""),
      };
      break;
    }
  }
  return { meta, rows, checksum, columnsOk: true };
}
