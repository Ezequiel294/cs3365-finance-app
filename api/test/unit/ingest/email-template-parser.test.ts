import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EmailTemplateParser } from "../../../src/ingest/email-template-parser";
import { bacNotificacion, bnVoucherDigital } from "../../../src/ingest/templates/email-templates";

const SAMPLES = join(__dirname, "..", "..", "..", "..", "docs", "samples");

async function parse(file: string, template: Parameters<typeof EmailTemplateParser.parse>[1]) {
  const mime = new Uint8Array(readFileSync(join(SAMPLES, file)));
  return EmailTemplateParser.parse(mime, template);
}

describe("EmailTemplateParser (bank-formats.md §6)", () => {
  it("reads the BAC alert fields", async () => {
    const p = await parse("bac-card-alert.eml", bacNotificacion);
    expect(p).toMatchObject({ merchantRaw: "FM ESC AVENIDA ESCAZU", cardLast4: "1111", currency: "CRC", amountMinor: 200000, statementRef: "15723379", kind: "purchase", direction: "out" });
    expect(p.occurredAt).toBe("2026-11-10T12:18:00-06:00");
    expect(p.localDate).toBe("2026-11-10");
  });

  it("reads the BN alert with its decimal comma and 12-hour time", async () => {
    const p = await parse("bn-voucher-digital.eml", bnVoucherDigital);
    expect(p).toMatchObject({ merchantRaw: "TRANSPORTES JACO CENTRAL CR", cardLast4: "2222", currency: "CRC", amountMinor: 11300, statementRef: "624316493500", kind: "purchase" });
    expect(p.occurredAt).toBe("2026-08-31T10:42:00-06:00");
  });

  it("maps a BAC DEVOLUCION to a refund", async () => {
    const html = baseBacText().replace("Tipo de Transacción: COMPRA", "Tipo de Transacción: DEVOLUCION");
    const p = EmailTemplateParser.parseText(html, bacNotificacion);
    expect(p.kind).toBe("refund");
  });

  it("reports a missing field", () => {
    expect(() => EmailTemplateParser.parseText("Hola, nothing here", bacNotificacion)).toThrow(/FIELD_MISSING/);
  });

  it("reports an unknown transaction type", () => {
    const html = baseBacText().replace("Tipo de Transacción: COMPRA", "Tipo de Transacción: RETIRO");
    expect(() => EmailTemplateParser.parseText(html, bacNotificacion)).toThrow(/UNKNOWN_TYPE:RETIRO/);
  });
});

function baseBacText(): string {
  return "Hola ANA MARIA PRUEBA SOLANO Comercio: FM ESC AVENIDA ESCAZU Ciudad y país: SAN JOSE, Costa Rica Fecha: Nov 10, 2026, 12:18 MASTER: ************1111 Autorización: 001818 Referencia: 15723379 Tipo de Transacción: COMPRA Monto: CRC 2,000.00 fin";
}
