import { simpleParser } from "mailparser";
import { AmountParser } from "./amount-parser";
import { DateParser } from "./date-parser";
import { HtmlText } from "./html-text";
import type { EmailTemplate } from "./templates/email-templates";
import type { ParsedTransaction } from "./types";

/** An alert field that did not match, an unknown type, etc. (bank-formats.md §6). */
export class EmailParseError extends Error {
  constructor(readonly reason: string) {
    super(reason);
    this.name = "EmailParseError";
  }
}

const ACCENTS: Record<string, string> = {};

function stripAccents(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/** Reads an alert email into a ParsedTransaction (bank-formats.md §6). */
export const EmailTemplateParser = {
  async parse(mime: Uint8Array, template: EmailTemplate): Promise<ParsedTransaction> {
    const mail = await simpleParser(Buffer.from(mime));
    const html = typeof mail.html === "string" ? mail.html : mail.textAsHtml ?? "";
    return EmailTemplateParser.parseText(HtmlText.toText(html), template);
  },

  parseText(text: string, template: EmailTemplate): ParsedTransaction {
    const field = (name: string): RegExpMatchArray => {
      const m = text.match(template.fields[name]);
      if (!m) throw new EmailParseError(`FIELD_MISSING:${name}`);
      return m;
    };

    let merchantRaw: string;
    let typeRaw: string;
    if (template.fields.typeAndMerchant) {
      const m = field("typeAndMerchant");
      typeRaw = m[1];
      merchantRaw = m[2].replace(/\s+/g, " ").trim();
    } else {
      merchantRaw = field("merchant")[1].trim();
      typeRaw = field("type")[1].trim();
    }

    const kind = resolveType(typeRaw, template);

    const dt = field("dateTime");
    const [, monthWord, day, year, hour, minute, ampm] = dt;
    const month = DateParser.month(monthWord);
    const localDate = `${year}-${String(month).padStart(2, "0")}-${String(Number(day)).padStart(2, "0")}`;
    const time = DateParser.time(Number(hour), Number(minute), ampm);
    const occurredAt = `${localDate}T${time}:00-06:00`;

    const cardLast4 = field("cardLast4")[1];
    const amountMatch = field("amount");
    const currency = amountMatch[1] as "CRC" | "USD";
    const amountMinor = AmountParser.parse(amountMatch[2]);
    const statementRef = text.match(template.fields.reference)?.[1];

    void ACCENTS;
    return {
      accountId: "",
      localDate,
      occurredAt,
      direction: kind === "refund" ? "in" : "out",
      kind,
      currency,
      amountMinor,
      merchantRaw,
      statementRef,
      cardLast4,
      source: "gmail",
      sourceRef: "",
    };
  },
};

function resolveType(typeRaw: string, template: EmailTemplate): ParsedTransaction["kind"] {
  const normalized = stripAccents(typeRaw).toUpperCase();
  for (const [key, kind] of Object.entries(template.typeMap)) {
    if (stripAccents(key).toUpperCase() === normalized) return kind;
  }
  throw new EmailParseError(`UNKNOWN_TYPE:${typeRaw}`);
}
