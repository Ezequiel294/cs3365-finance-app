import { CsvReader } from "./csv-reader";
import { bacTransaccionesMes } from "./templates/bac-transacciones-mes";
import { bnConsultaSaldos } from "./templates/bn-consulta-saldos";
import type { CsvTemplate } from "./types";

const CSV_TEMPLATES: CsvTemplate[] = [bnConsultaSaldos, bacTransaccionesMes];

/** Picks the CSV template whose detection rule matches the file's first lines. */
export const TemplateRegistry = {
  detect(lines: string[]): CsvTemplate | undefined {
    for (const template of CSV_TEMPLATES) {
      if (matches(lines, template)) return template;
    }
    return undefined;
  },
};

function matches(lines: string[], template: CsvTemplate): boolean {
  const first = lines[0] ?? "";
  const fields = CsvReader.split(first, template.delimiter).map(CsvReader.normalize).filter((f) => f.length > 0);
  if (template.layout === "table") {
    return template.header.every((h, i) => fields[i] === h);
  }
  // sectioned (BAC): line 1 starts with the preamble header, and a detail marker appears.
  const preambleOk = template.preamble!.header.every((h, i) => fields[i] === h);
  const hasDetail = lines.some((l) => CsvReader.normalize(l) === template.detailMarker);
  return preambleOk && hasDetail;
}
