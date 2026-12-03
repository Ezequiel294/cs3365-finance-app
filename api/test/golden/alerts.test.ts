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

// 005 T040: a test beside the golden tests, not one of them (research R8): the BAC sample with
// only its amount line changed to "Monto: USD 12.00" (S3.5, FR-016).
describe("a dollar alert on a colones card (005 S3.5, FR-016)", () => {
  it("parses to a $12.00 purchase in USD, card 1111", async () => {
    const mime = new Uint8Array(readFileSync(join(__dirname, "fixtures", "bac-card-alert-usd.eml")));
    const template = TemplateRegistry.match("NotificacionBAC@baccredomatic.cr", "Notificación de transacción FM ESC AVENIDA ESCAZU 10-11-2026 - 12:18");
    const p = await EmailTemplateParser.parse(mime, template!);
    expect(p).toMatchObject({ cardLast4: "1111", currency: "USD", amountMinor: 1200, kind: "purchase", merchantRaw: "FM ESC AVENIDA ESCAZU" });
  });

  it("is recorded on BAC colones in dollars, not converted and not refused", async () => {
    const { IngestPipeline } = await import("../../src/ingest/ingest-pipeline");
    const { TransactionService } = await import("../../src/services/transaction-service");
    const { account, FakeReference } = await import("../helpers/fake-reference");
    const { FakeIngestion } = await import("../helpers/fake-ingestion");
    const { FakeRawStore } = await import("../helpers/fake-raw-store");
    const { FakeTransactions } = await import("../helpers/fake-transactions");
    const ref = new FakeReference();
    ref.seed("user-1", account({ id: "bac-crc", name: "BAC colones", bank: "BAC", currency: "CRC", cardLast4s: ["1111"] }));
    const txns = new FakeTransactions();
    const ingestion = new FakeIngestion();
    const messages = new Map<string, unknown>();
    Object.assign(ingestion, {
      claimMessage: async (_u: string, id: string) => (messages.has(id) ? false : (messages.set(id, { status: "processing" }), true)),
      releaseMessage: async () => {},
      updateMessage: async (_u: string, m: { messageId: string }) => messages.set(m.messageId, m),
      putUnparsed: async () => {},
      deleteUnparsed: async () => {},
    });
    const raw = new FakeRawStore();
    raw.put("raw/user-1/msg-usd.eml", new Uint8Array(readFileSync(join(__dirname, "fixtures", "bac-card-alert-usd.eml"))));
    const clock = { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" };
    const service = new TransactionService({ reference: ref, transactions: txns, store: { async transactWrite(i: unknown[]) { txns.apply(i); ref.apply(i); } }, clock, newId: () => "t-usd" });
    const pipeline = new IngestPipeline({ ingestion, reference: ref, raw, transactions: service, clock, dkim: { verify: async () => true }, senders: () => ["notificacionbac@baccredomatic.cr"] });
    const result = await pipeline.processEmail("user-1", "msg-usd", "raw/user-1/msg-usd.eml", { sender: "NotificacionBAC@baccredomatic.cr", subject: "Notificación de transacción FM ESC AVENIDA ESCAZU 10-11-2026 - 12:18", receivedAt: "2026-11-10T18:18:49.000Z" });
    expect(result.status).toBe("imported");
    const saved = [...txns.items.get("user-1")!.values()];
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ accountId: "bac-crc", currency: "USD", amountMinor: 1200, kind: "purchase" });
  });
});
