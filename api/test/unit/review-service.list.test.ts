import { describe, expect, it } from "vitest";
import { ReviewService } from "../../src/services/review-service";
import { FakeTransactions, transaction } from "../helpers/fake-transactions";

const USER = "user-1";

function service(txns: FakeTransactions, unparsed: { messageId: string; receivedAt: string; reason: string }[] = []) {
  return new ReviewService({
    ingestion: { listUnparsed: async () => unparsed, getMessage: async () => undefined, updateMessage: async () => {}, deleteUnparsed: async () => {} },
    pipeline: { reprocessFromStore: async () => ({ status: "imported" }) },
    transactions: {
      listReview: (u) => txns.listReview(u),
      listUncategorized: (u) => txns.listUncategorized(u),
      dismissDuplicate: async () => {},
      merge: async () => undefined,
      get: (u, id) => txns.get(u, id),
    },
  });
}

describe("ReviewService.list (02-S06, contracts/api.md 'Review inbox')", () => {
  it("returns uncategorized newest first and counts all three lists (S3.2, SC-006)", async () => {
    const txns = new FakeTransactions();
    txns.seed(
      USER,
      transaction({ id: "old", localDate: "2026-11-01", uncatPK: "USER#user-1", uncatSK: "2026-11-01#old" }),
      transaction({ id: "new", localDate: "2026-11-20", uncatPK: "USER#user-1", uncatSK: "2026-11-20#new" }),
      transaction({ id: "a", possibleDuplicateOf: "b", reviewPK: "USER#user-1", reviewSK: "DUPLICATE#2026-11-02#a", categoryId: "other" }),
      transaction({ id: "b", categoryId: "other" }),
      transaction({ id: "filed", categoryId: "groceries" }),
    );
    const list = await service(txns, [{ messageId: "m1", receivedAt: "2026-11-30T00:00:00Z", reason: "NO_TEMPLATE" }]).list(USER);
    expect(list.uncategorized.map((t) => (t as { id: string }).id)).toEqual(["new", "old"]);
    expect(list.duplicates).toHaveLength(1);
    expect(list.count).toBe(2 + 1 + 1);
  });

  it("no longer lists a deleted transaction", async () => {
    const txns = new FakeTransactions();
    txns.seed(USER, transaction({ id: "x", uncatPK: "USER#user-1", uncatSK: "2026-12-01#x" }));
    txns.items.get(USER)!.delete("x");
    const list = await service(txns).list(USER);
    expect(list.uncategorized).toEqual([]);
    expect(list.count).toBe(0);
  });
});
