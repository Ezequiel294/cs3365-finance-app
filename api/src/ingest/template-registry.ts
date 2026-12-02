import { CsvReader } from "./csv-reader";
import { bacTransaccionesMes } from "./templates/bac-transacciones-mes";
import { bnConsultaSaldos } from "./templates/bn-consulta-saldos";
import { EMAIL_TEMPLATES, type EmailTemplate } from "./templates/email-templates";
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

  /** The email template for a sender and subject (bank-formats.md §6). */
  match(sender: string, subject: string): EmailTemplate | undefined {
    const from = sender.toLowerCase();
    return EMAIL_TEMPLATES.find((t) => t.senders.includes(from) && t.subject.test(subject));
  },

  /** Whether a sender is an allowlisted bank alert address. */
  isAllowedSender(sender: string): boolean {
    const from = sender.toLowerCase();
    return EMAIL_TEMPLATES.some((t) => t.senders.includes(from));
  },

  /** Every alert sender, for the Gmail script's search and the config route. */
  senderAllowlist(): string[] {
    return EMAIL_TEMPLATES.flatMap((t) => t.senders);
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
