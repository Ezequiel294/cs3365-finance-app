import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError, NotFoundError } from "../../src/errors";
import { ReviewService } from "../../src/services/review-service";
import { FakeTransactions, transaction } from "../helpers/fake-transactions";

const USER = "user-1";

class FakeStore {
  unparsed: any[] = [];
  async listUnparsed() { return this.unparsed; }
  async getMessage() { return undefined; }
  async updateMessage() {}
  async deleteUnparsed() {}
}

let txns: FakeTransactions;
let store: FakeStore;
let service: ReviewService;
let dismissed: { id: string; version: number }[];

beforeEach(() => {
  txns = new FakeTransactions();
  store = new FakeStore();
  dismissed = [];
  service = new ReviewService({
    ingestion: store as never,
    pipeline: { reprocessFromStore: async () => ({ status: "imported" }) } as never,
    transactions: {
      listReview: async (u: string) => txns.listReview(u),
      dismissDuplicate: async (u: string, id: string, version: number) => { dismissed.push({ id, version }); },
    } as never,
  });
});

describe("ReviewService duplicates (01-S04)", () => {
  it("lists possible-duplicate pairs from the review index", async () => {
    txns.seed(
      USER,
      transaction({ id: "a", possibleDuplicateOf: "b", reviewPK: "USER#user-1", reviewSK: "DUPLICATE#2026-11-10#a" }),
      transaction({ id: "b", possibleDuplicateOf: "a", reviewPK: "USER#user-1", reviewSK: "DUPLICATE#2026-11-10#b" }),
    );
    const list = await service.list(USER);
    expect(list.duplicates).toHaveLength(1);
    expect(list.count).toBe(1);
  });

  it("dismiss records the declined ids on both and leaves the list", async () => {
    await service.dismiss(USER, "a", 1);
    expect(dismissed).toEqual([{ id: "a", version: 1 }]);
  });
});

describe("ReviewService.listDuplicates without a partner (T155, plan: R5)", () => {
  it("skips a flagged transaction whose partner no longer exists", async () => {
    txns.seed(USER, transaction({ id: "a", possibleDuplicateOf: "gone", reviewPK: "USER#user-1", reviewSK: "DUPLICATE#2026-11-10#a" }));
    const list = await service.list(USER);
    expect(list.duplicates).toEqual([]);
    expect(list.count).toBe(0);
  });
});

describe("ReviewService.dismiss — a stale version (T157, contracts/api.md)", () => {
  it("answers a failed version condition with ConflictError (409)", async () => {
    const s = new ReviewService({
      ingestion: store as never,
      pipeline: { reprocessFromStore: async () => ({ status: "imported" }) } as never,
      transactions: { listReview: async () => [], dismissDuplicate: async () => { throw Object.assign(new Error("cancelled"), { name: "TransactionCanceledException", CancellationReasons: [{ Code: "ConditionalCheckFailed" }] }); }, merge: async () => undefined } as never,
    });
    await expect(s.dismiss(USER, "a", 1)).rejects.toBeInstanceOf(ConflictError);
  });
});

describe("ReviewService.dismiss unknown transaction (T173, contracts/api.md)", () => {
  it("answers 404 when the transaction does not exist", async () => {
    const s = new ReviewService({
      ingestion: store as never,
      pipeline: { reprocessFromStore: async () => ({ status: "imported" }) } as never,
      transactions: { listReview: async () => [], dismissDuplicate: async () => undefined, merge: async () => undefined, get: async () => undefined } as never,
    });
    await expect(s.dismiss(USER, "nope", 1)).rejects.toBeInstanceOf(NotFoundError);
  });
});
