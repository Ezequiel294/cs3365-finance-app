import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EmailTemplateParser } from "../../src/ingest/email-template-parser";
import { TemplateRegistry } from "../../src/ingest/template-registry";

const SAMPLES = join(__dirname, "..", "..", "..", "docs", "samples");

describe("alert golden tests (bank-formats.md §6c)", () => {
  it("BAC sample → ₡2,000.00 purchase at FM ESC AVENIDA ESCAZU, card 1111", async () => {
    const mime = new Uint8Array(readFileSync(join(SAMPLES, "bac-card-alert.eml")));
    const template = TemplateRegistry.match("NotificacionBAC@baccredomatic.cr", "Notificación de transacción FM ESC AVENIDA ESCAZU 10-11-2026 - 12:18");
    expect(template?.id).toBe("bac-notificacion");
    const p = await EmailTemplateParser.parse(mime, template!);
    expect(p).toMatchObject({ merchantRaw: "FM ESC AVENIDA ESCAZU", occurredAt: "2026-11-10T12:18:00-06:00", localDate: "2026-11-10", cardLast4: "1111", currency: "CRC", amountMinor: 200000, statementRef: "15723379", kind: "purchase" });
  });

  it("BN sample → ₡113.00 purchase at TRANSPORTES JACO CENTRAL CR, card 2222", async () => {
    const mime = new Uint8Array(readFileSync(join(SAMPLES, "bn-voucher-digital.eml")));
    const template = TemplateRegistry.match("bncontacto@bncr.fi.cr", "Voucher Digital");
    expect(template?.id).toBe("bn-voucher-digital");
    const p = await EmailTemplateParser.parse(mime, template!);
    expect(p).toMatchObject({ merchantRaw: "TRANSPORTES JACO CENTRAL CR", occurredAt: "2026-08-31T10:42:00-06:00", localDate: "2026-08-31", cardLast4: "2222", currency: "CRC", amountMinor: 11300, statementRef: "624316493500", kind: "purchase" });
  });
});
