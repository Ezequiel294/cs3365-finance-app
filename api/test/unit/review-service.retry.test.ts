import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError, GoneError, MissingObjectError, NotFoundError, ServiceUnavailableError } from "../../src/errors";
import { ReviewService } from "../../src/services/review-service";

const USER = "user-1";
const DAY = 24 * 60 * 60 * 1000;

function iso(msAgo: number) {
  return new Date(Date.now() - msAgo).toISOString();
}

/** Ingestion store with messages and unparsed entries. */
class FakeStore {
  messages = new Map<string, any>();
  unparsed = new Map<string, any>();
  async getMessage(u: string, id: string) { return this.messages.get(id); }
  async updateMessage(u: string, m: any) { this.messages.set(m.messageId, { ...this.messages.get(m.messageId), ...m }); }
  async deleteUnparsed(u: string, e: any) { this.unparsed.delete(e.messageId); }
  async listUnparsed(u: string) { return [...this.unparsed.values()].filter((e) => Date.now() - new Date(e.receivedAt).getTime() < 30 * DAY); }
}

let store: FakeStore;
let reprocessed: string[];
let pipeline: { reprocessFromStore: (u: string, id: string, receivedAt?: string) => Promise<{ status: string; reason?: string }> };
let service: ReviewService;
let nextResult: { status: string; reason?: string };
let nextError: Error | undefined;
let seen: { status: string; receivedAt?: string }[];

beforeEach(() => {
  store = new FakeStore();
  reprocessed = [];
  nextResult = { status: "imported" };
  nextError = undefined;
  seen = [];
  pipeline = {
    reprocessFromStore: async (u, id, receivedAt) => {
      reprocessed.push(id);
      seen.push({ status: store.messages.get(id)?.status, receivedAt });
      if (nextError) throw nextError;
      return nextResult;
    },
  };
  service = new ReviewService({ ingestion: store as never, pipeline: pipeline as never });
});

describe("ReviewService.retry (01-S08c, research R7)", () => {
  it("reprocesses an unparsed email and removes its entry on success", async () => {
    store.messages.set("m1", { messageId: "m1", status: "unparsed", reason: "UNKNOWN_CARD:1111", receivedAt: iso(DAY) });
    store.unparsed.set("m1", { messageId: "m1", reason: "UNKNOWN_CARD:1111", receivedAt: iso(DAY) });
    const result = await service.retry(USER, "m1");
    expect(result.status).toBe("imported");
    expect(reprocessed).toEqual(["m1"]);
    expect(store.unparsed.has("m1")).toBe(false);
  });

  it("keeps the entry when it still fails, with the new reason", async () => {
    store.messages.set("m1", { messageId: "m1", status: "unparsed", reason: "UNKNOWN_CARD:1111", receivedAt: iso(DAY) });
    store.unparsed.set("m1", { messageId: "m1", reason: "UNKNOWN_CARD:1111", receivedAt: iso(DAY) });
    nextResult = { status: "unparsed", reason: "FIELD_MISSING:amount" };
    const result = await service.retry(USER, "m1");
    expect(result).toMatchObject({ status: "unparsed", reason: "FIELD_MISSING:amount" });
  });

  it("returns 409 when the email is not in the unparsed state", async () => {
    store.messages.set("m1", { messageId: "m1", status: "imported", receivedAt: iso(DAY) });
    await expect(service.retry(USER, "m1")).rejects.toBeInstanceOf(ConflictError);
  });

  it("returns 404 for an unknown email", async () => {
    await expect(service.retry(USER, "none")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("returns 410 and removes the entry when it is older than 30 days", async () => {
    store.messages.set("m1", { messageId: "m1", status: "unparsed", reason: "UNKNOWN_CARD:1111", receivedAt: iso(31 * DAY) });
    store.unparsed.set("m1", { messageId: "m1", receivedAt: iso(31 * DAY) });
    await expect(service.retry(USER, "m1")).rejects.toBeInstanceOf(GoneError);
    expect(store.unparsed.has("m1")).toBe(false);
  });

  it("listUnparsed hides entries older than 30 days", async () => {
    store.unparsed.set("a", { messageId: "a", reason: "NO_TEMPLATE", receivedAt: iso(DAY) });
    store.unparsed.set("b", { messageId: "b", reason: "NO_TEMPLATE", receivedAt: iso(31 * DAY) });
    const list = await service.list(USER);
    expect(list.unparsed.map((e: { messageId: string }) => e.messageId)).toEqual(["a"]);
  });
});

describe("ReviewService.retry when reprocessing fails (T179, analyze 2026-12-02 I6, US7, FR-024, FR-025)", () => {
  function unparsedEmail(receivedAt = iso(DAY)) {
    store.messages.set("m1", { messageId: "m1", status: "unparsed", reason: "UNKNOWN_CARD:1111", receivedAt });
    store.unparsed.set("m1", { messageId: "m1", reason: "UNKNOWN_CARD:1111", receivedAt });
  }

  it("rethrows, puts the record back to unparsed with its reason, and keeps the UNPARSED# entry", async () => {
    unparsedEmail();
    nextError = new ServiceUnavailableError();
    await expect(service.retry(USER, "m1")).rejects.toBeInstanceOf(ServiceUnavailableError);
    expect(store.messages.get("m1")).toMatchObject({ status: "unparsed", reason: "UNKNOWN_CARD:1111" });
    expect(store.unparsed.has("m1")).toBe(true);
    expect((await service.list(USER)).unparsed.map((e) => e.messageId)).toEqual(["m1"]);
  });

  it("lets a second retry run after a failed one, and that success removes the entry", async () => {
    unparsedEmail();
    nextError = new Error("S3 read failed");
    await expect(service.retry(USER, "m1")).rejects.toThrow("S3 read failed");
    nextError = undefined;
    const result = await service.retry(USER, "m1");
    expect(result.status).toBe("imported");
    expect(reprocessed).toEqual(["m1", "m1"]);
    expect(store.unparsed.has("m1")).toBe(false);
  });

  it("reprocesses while the record is processing, with its stored receivedAt", async () => {
    const receivedAt = iso(DAY);
    unparsedEmail(receivedAt);
    await service.retry(USER, "m1");
    expect(seen).toEqual([{ status: "processing", receivedAt }]);
  });

  it("removes the entry when the retry ends rejected", async () => {
    unparsedEmail();
    nextResult = { status: "rejected" };
    await service.retry(USER, "m1");
    expect(store.unparsed.has("m1")).toBe(false);
  });

  it("retries a retry left processing for over a minute (T154 stuck-claim rule)", async () => {
    store.messages.set("m1", { messageId: "m1", status: "processing", reason: "UNKNOWN_CARD:1111", claimedAt: iso(2 * 60 * 1000), receivedAt: iso(DAY) });
    store.unparsed.set("m1", { messageId: "m1", reason: "UNKNOWN_CARD:1111", receivedAt: iso(DAY) });
    const result = await service.retry(USER, "m1");
    expect(result.status).toBe("imported");
    expect(store.unparsed.has("m1")).toBe(false);
  });

  it("returns 409 for a retry still running, or a processing claim that is not a retry's", async () => {
    store.messages.set("m1", { messageId: "m1", status: "processing", reason: "UNKNOWN_CARD:1111", claimedAt: iso(10 * 1000), receivedAt: iso(DAY) });
    await expect(service.retry(USER, "m1")).rejects.toBeInstanceOf(ConflictError);
    store.messages.set("m2", { messageId: "m2", status: "processing", claimedAt: iso(2 * 60 * 1000), receivedAt: iso(DAY) });
    await expect(service.retry(USER, "m2")).rejects.toBeInstanceOf(ConflictError);
    expect(reprocessed).toEqual([]);
  });
});

describe("ReviewService.retry of an email deleted by Disconnect (006 research R2, EC, FR-007)", () => {
  it("deletes the entry and answers 410 when the stored email is missing, leaving the message not processing and not listed", async () => {
    store.messages.set("m1", { messageId: "m1", status: "unparsed", reason: "UNKNOWN_CARD:1111", receivedAt: iso(2 * DAY) });
    store.unparsed.set("m1", { messageId: "m1", reason: "UNKNOWN_CARD:1111", receivedAt: iso(2 * DAY) });
    nextError = new MissingObjectError("raw/user-1/m1.eml");
    const error = await service.retry(USER, "m1").catch((e) => e);
    expect(error).toBeInstanceOf(GoneError);
    expect(error.message).toBe("This email is no longer stored. Add the purchase by hand or import its statement.");
    expect(store.unparsed.has("m1")).toBe(false);
    expect(store.messages.get("m1").status).not.toBe("processing");
    expect((await service.list(USER)).unparsed).toEqual([]);
    // A second retry of the same message is gone too: nothing can bring the email back.
    await expect(service.retry(USER, "m1")).rejects.toBeInstanceOf(GoneError);
  });
});
