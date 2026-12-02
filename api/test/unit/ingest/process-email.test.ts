import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { IngestPipeline } from "../../../src/ingest/ingest-pipeline";
import { ServiceUnavailableError } from "../../../src/errors";
import { ReviewService } from "../../../src/services/review-service";
import { TransactionService } from "../../../src/services/transaction-service";
import { account, FakeReference } from "../../helpers/fake-reference";
import { FakeIngestion } from "../../helpers/fake-ingestion";
import { FakeRawStore } from "../../helpers/fake-raw-store";
import { FakeTransactions } from "../../helpers/fake-transactions";

const SAMPLES = join(__dirname, "..", "..", "..", "..", "docs", "samples");
const USER = "user-1";

function setup(withCard1111 = true) {
  const ref = new FakeReference();
  const seeds = [account({ id: "bn-crc", name: "BN colones", bank: "BN", currency: "CRC", iban: undefined, cardLast4s: ["2222"] })];
  if (withCard1111) seeds.unshift(account({ id: "bac-crc", name: "BAC colones", bank: "BAC", currency: "CRC", cardLast4s: ["1111"] }));
  ref.seed(USER, ...seeds);
  const txns = new FakeTransactions();
  const ingestion = new FakeIngestion();
  const raw = new FakeRawStore();
  const messages = new Map<string, any>();
  const unparsed = new Map<string, any>();
  (ingestion as any).claimMessage = async (u: string, id: string) => { if (messages.has(id)) return false; messages.set(id, { status: "processing", receivedAt: "2026-11-10T18:18:49.000Z" }); return true; };
  (ingestion as any).releaseMessage = async (u: string, id: string) => { if (messages.get(id)?.status === "processing") messages.delete(id); };
  (ingestion as any).getMessage = async (u: string, id: string) => messages.get(id);
  (ingestion as any).updateMessage = async (u: string, m: any) => messages.set(m.messageId, m);
  (ingestion as any).putUnparsed = async (u: string, e: any) => unparsed.set(e.messageId, e);
  (ingestion as any).deleteUnparsed = async (u: string, e: any) => unparsed.delete(e.messageId);
  const dkim: { verify: (mime: Uint8Array, domain: string) => Promise<boolean> } = { verify: async () => true };
  const failures = { next: 0 };
  const store = { async transactWrite(items: unknown[]) { if (failures.next > 0) { failures.next -= 1; throw new Error("ServiceUnavailable"); } txns.apply(items); ref.apply(items); } };
  const txnService = new TransactionService({ reference: ref, transactions: txns, store, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" }, newId: (() => { let n = 0; return () => `t-${++n}`; })() });
  const pipeline = new IngestPipeline({ ingestion, reference: ref, raw, transactions: txnService, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" }, dkim, senders: () => ["notificacionbac@baccredomatic.cr", "bncontacto@bncr.fi.cr"] });
  return { ref, txns, ingestion, raw, pipeline, messages, unparsed, failures, dkim };
}

function eml(file: string) {
  return new Uint8Array(readFileSync(join(SAMPLES, file)));
}

describe("IngestPipeline.processEmail (01-S08)", () => {
  let ctx: ReturnType<typeof setup>;
  beforeEach(() => {
    ctx = setup();
    ctx.raw.put("raw/user-1/msg-bac.eml", eml("bac-card-alert.eml"));
    ctx.raw.put("raw/user-1/msg-bn.eml", eml("bn-voucher-digital.eml"));
  });

  it("records the BAC alert on the account holding card 1111", async () => {
    const result = await ctx.pipeline.processEmail(USER, "msg-bac", "raw/user-1/msg-bac.eml", { sender: "NotificacionBAC@baccredomatic.cr", subject: "Notificación de transacción x", receivedAt: "2026-11-10T18:18:49.000Z" });
    expect(result.status).toBe("imported");
    const saved = [...ctx.txns.items.get(USER)!.values()];
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ accountId: "bac-crc", amountMinor: 200000, kind: "purchase", sources: ["gmail"] });
  });

  it("does not record the same Message-ID twice, even after its transaction was deleted (FR-036)", async () => {
    await ctx.pipeline.processEmail(USER, "msg-bac", "raw/user-1/msg-bac.eml", { sender: "NotificacionBAC@baccredomatic.cr", subject: "Notificación de transacción x", receivedAt: "2026-11-10T18:18:49.000Z" });
    ctx.txns.items.get(USER)!.clear();
    const again = await ctx.pipeline.processEmail(USER, "msg-bac", "raw/user-1/msg-bac.eml", { sender: "NotificacionBAC@baccredomatic.cr", subject: "Notificación de transacción x", receivedAt: "2026-11-10T18:18:49.000Z" });
    expect(again.status).toBe("duplicate");
    expect(ctx.txns.items.get(USER)?.size ?? 0).toBe(0);
  });

  it("rejects a sender that is not an allowlisted bank", async () => {
    const result = await ctx.pipeline.processEmail(USER, "msg-x", "raw/user-1/msg-bac.eml", { sender: "phish@example.com", subject: "Notificación de transacción x", receivedAt: "2026-11-10T18:18:49.000Z" });
    expect(result.status).toBe("rejected");
    expect(ctx.txns.items.get(USER)?.size ?? 0).toBe(0);
  });

  it("stores an alert whose card is on no account as unparsed with an UNPARSED# entry", async () => {
    const noCard = setup(false);
    noCard.raw.put("raw/user-1/msg-bac.eml", eml("bac-card-alert.eml"));
    const result = await noCard.pipeline.processEmail(USER, "msg-bac", "raw/user-1/msg-bac.eml", { sender: "NotificacionBAC@baccredomatic.cr", subject: "Notificación de transacción x", receivedAt: "2026-11-10T18:18:49.000Z" });
    expect(result.status).toBe("unparsed");
    expect(result.reason).toBe("UNKNOWN_CARD:1111");
    expect(noCard.unparsed.has("msg-bac")).toBe(true);
  });
});

describe("IngestPipeline.processEmail — a failure does not lose the alert (T154, FR-021, US6/AC10)", () => {
  it("releases the claim when processing throws, so the script's resend is recorded and not a duplicate", async () => {
    const ctx = setup();
    ctx.raw.put("raw/user-1/msg-bac.eml", eml("bac-card-alert.eml"));
    const meta = { sender: "NotificacionBAC@baccredomatic.cr", subject: "Notificación de transacción x", receivedAt: "2026-11-10T18:18:49.000Z" };
    ctx.failures.next = 1;
    await expect(ctx.pipeline.processEmail(USER, "msg-bac", "raw/user-1/msg-bac.eml", meta)).rejects.toThrow();
    expect(ctx.messages.has("msg-bac")).toBe(false);
    const again = await ctx.pipeline.processEmail(USER, "msg-bac", "raw/user-1/msg-bac.eml", meta);
    expect(again.status).toBe("imported");
    expect(ctx.txns.items.get(USER)!.size).toBe(1);
  });
});

describe("IngestPipeline.processEmail transaction id (T172, contracts/gmail-ingest.md, data-model.md MessageClaim)", () => {
  it("returns the saved transaction's id and keeps it on the MSG# claim", async () => {
    const ctx = setup();
    ctx.raw.put("raw/user-1/msg-bac.eml", eml("bac-card-alert.eml"));
    const result = await ctx.pipeline.processEmail(USER, "msg-bac", "raw/user-1/msg-bac.eml", { sender: "NotificacionBAC@baccredomatic.cr", subject: "Notificación de transacción x", receivedAt: "2026-11-10T18:18:49.000Z" });
    const [saved] = [...ctx.txns.items.get(USER)!.values()];
    expect(result).toMatchObject({ status: "imported", transactionId: saved.id });
    expect(ctx.messages.get("msg-bac")).toMatchObject({ status: "imported", transactionId: saved.id });
  });
});

describe("IngestPipeline.processEmail with the user's rule (02-S03, research R3)", () => {
  it("files an alert from a covered merchant by the rule, including its kind (S5.1)", async () => {
    const ctx = setup();
    ctx.raw.put("raw/user-1/msg-bac.eml", eml("bac-card-alert.eml"));
    await ctx.ref.putRule(USER, { merchantKey: "fm esc avenida escazu", categoryId: "groceries", tagIds: ["home"], kind: "sinpe_sent", updatedAt: "x" });
    await ctx.pipeline.processEmail(USER, "msg-bac", "raw/user-1/msg-bac.eml", { sender: "NotificacionBAC@baccredomatic.cr", subject: "Notificación de transacción x", receivedAt: "2026-11-10T18:18:49.000Z" });
    const [saved] = [...ctx.txns.items.get(USER)!.values()];
    expect(saved).toMatchObject({ categoryId: "groceries", tagIds: ["home"], categorizedBy: "rule", kind: "sinpe_sent" });
    expect(saved.uncatPK).toBeUndefined();
  });

  it("leaves an uncovered alert waiting, and reads the rule of the connection's user only (FR-025)", async () => {
    const ctx = setup();
    ctx.raw.put("raw/user-1/msg-bac.eml", eml("bac-card-alert.eml"));
    await ctx.ref.putRule("user-2", { merchantKey: "fm esc avenida escazu", categoryId: "groceries", tagIds: [], updatedAt: "x" });
    await ctx.pipeline.processEmail(USER, "msg-bac", "raw/user-1/msg-bac.eml", { sender: "NotificacionBAC@baccredomatic.cr", subject: "Notificación de transacción x", receivedAt: "2026-11-10T18:18:49.000Z" });
    const [saved] = [...ctx.txns.items.get(USER)!.values()];
    expect(saved.categoryId).toBeUndefined();
    expect(saved.uncatPK).toBe(`USER#${USER}`);
  });
});

describe("Retrying an email that was not understood when reprocessing throws (T179, analyze 2026-12-02 I6, T154)", () => {
  const RECEIVED = "2026-11-10T18:18:49.000Z";

  function unparsedCtx() {
    const ctx = setup();
    ctx.raw.put("raw/user-1/msg-bac.eml", eml("bac-card-alert.eml"));
    ctx.messages.set("msg-bac", { messageId: "msg-bac", status: "unparsed", reason: "UNKNOWN_CARD:1111", receivedAt: RECEIVED });
    ctx.unparsed.set("msg-bac", { messageId: "msg-bac", reason: "UNKNOWN_CARD:1111", receivedAt: RECEIVED });
    const review = new ReviewService({ ingestion: ctx.ingestion as never, pipeline: ctx.pipeline });
    return { ...ctx, review };
  }

  it("reprocessFromStore does not release a claim it did not take", async () => {
    const ctx = unparsedCtx();
    ctx.messages.set("msg-bac", { messageId: "msg-bac", status: "processing", reason: "UNKNOWN_CARD:1111", receivedAt: RECEIVED });
    ctx.failures.next = 1;
    await expect(ctx.pipeline.reprocessFromStore(USER, "msg-bac")).rejects.toThrow("ServiceUnavailable");
    expect(ctx.messages.get("msg-bac")).toMatchObject({ status: "processing", reason: "UNKNOWN_CARD:1111" });
  });

  it("a failed save leaves the email unparsed with its reason and listed; the second retry records it", async () => {
    const ctx = unparsedCtx();
    ctx.failures.next = 1;
    await expect(ctx.review.retry(USER, "msg-bac")).rejects.toThrow("ServiceUnavailable");
    expect(ctx.messages.get("msg-bac")).toMatchObject({ status: "unparsed", reason: "UNKNOWN_CARD:1111", receivedAt: RECEIVED });
    expect(ctx.unparsed.get("msg-bac")).toMatchObject({ reason: "UNKNOWN_CARD:1111" });

    const again = await ctx.review.retry(USER, "msg-bac");
    expect(again.status).toBe("imported");
    expect(ctx.unparsed.has("msg-bac")).toBe(false);
    expect(ctx.messages.get("msg-bac")).toMatchObject({ status: "imported", transactionId: again.transactionId });
    expect(ctx.txns.items.get(USER)!.size).toBe(1);
  });

  it("a DKIM 503 on the retry leaves the email retryable", async () => {
    const ctx = unparsedCtx();
    ctx.dkim.verify = async () => { throw new ServiceUnavailableError(); };
    await expect(ctx.review.retry(USER, "msg-bac")).rejects.toBeInstanceOf(ServiceUnavailableError);
    expect(ctx.messages.get("msg-bac")).toMatchObject({ status: "unparsed", reason: "UNKNOWN_CARD:1111" });
    expect(ctx.unparsed.has("msg-bac")).toBe(true);

    ctx.dkim.verify = async () => true;
    expect((await ctx.review.retry(USER, "msg-bac")).status).toBe("imported");
    expect(ctx.unparsed.has("msg-bac")).toBe(false);
  });

  it("a retry that still cannot route the card keeps the entry with its reason", async () => {
    const ctx = setup(false);
    ctx.raw.put("raw/user-1/msg-bac.eml", eml("bac-card-alert.eml"));
    ctx.messages.set("msg-bac", { messageId: "msg-bac", status: "unparsed", reason: "UNKNOWN_CARD:1111", receivedAt: RECEIVED });
    ctx.unparsed.set("msg-bac", { messageId: "msg-bac", reason: "UNKNOWN_CARD:1111", receivedAt: RECEIVED });
    const review = new ReviewService({ ingestion: ctx.ingestion as never, pipeline: ctx.pipeline });
    const result = await review.retry(USER, "msg-bac");
    expect(result).toMatchObject({ status: "unparsed", reason: "UNKNOWN_CARD:1111" });
    expect(ctx.unparsed.get("msg-bac")).toMatchObject({ reason: "UNKNOWN_CARD:1111", receivedAt: RECEIVED });
  });
});
