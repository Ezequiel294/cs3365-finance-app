import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError, GoneError, NotFoundError } from "../../src/errors";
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
let pipeline: { reprocessFromStore: (u: string, id: string) => Promise<{ status: string; reason?: string }> };
let service: ReviewService;
let nextResult: { status: string; reason?: string };

beforeEach(() => {
  store = new FakeStore();
  reprocessed = [];
  nextResult = { status: "imported" };
  pipeline = { reprocessFromStore: async (u, id) => { reprocessed.push(id); return nextResult; } };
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
