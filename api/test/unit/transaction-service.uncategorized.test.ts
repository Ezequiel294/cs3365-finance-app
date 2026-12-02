import { beforeEach, describe, expect, it } from "vitest";
import type { Transaction } from "@shared/types";
import { TransactionService } from "../../src/services/transaction-service";
import { FakeAggregates } from "../helpers/fake-aggregates";
import { account, FakeReference, globalCategories } from "../helpers/fake-reference";
import { FakeTransactions, transaction } from "../helpers/fake-transactions";

const USER = "user-1";
let ref: FakeReference;
let txns: FakeTransactions;
let service: TransactionService;
let n: number;

beforeEach(() => {
  ref = new FakeReference();
  ref.seed(USER, account({ id: "acc-1", transactionCount: 10 }));
  ref.seedGlobal(...globalCategories());
  txns = new FakeTransactions();
  const aggs = new FakeAggregates();
  n = 0;
  service = new TransactionService({
    reference: ref, catalog: ref, transactions: txns, aggregates: aggs,
    store: { async transactWrite(items: unknown[]) { txns.apply(items); ref.apply(items); aggs.apply(items); } },
    clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" },
    newId: () => `id-${++n}`, sleep: async () => {},
  });
});

const parsed = (over: Partial<{ kind: Transaction["kind"]; amountMinor: number; localDate: string; direction: "in" | "out" }> = {}) => ({
  accountId: "acc-1", localDate: "2026-11-10", direction: "out" as const, kind: "purchase" as const, currency: "CRC" as const, amountMinor: 1000, merchantRaw: "SHOP", source: "csv" as const, sourceRef: "fp", ...over,
});

/** SC-006: the transactions carrying the index keys are exactly the ones the review list shows. */
async function expectKeysMatchList() {
  const all = await txns.listByDate(USER, "0000-01-01", "9999-12-31");
  const shouldWait = all.filter((t) => !t.categoryId && t.kind !== "transfer" && t.kind !== "card_payment").map((t) => t.id).sort();
  const listed = (await txns.listUncategorized(USER)).map((t) => t.id).sort();
  expect(listed).toEqual(shouldWait);
  for (const t of all) {
    if (shouldWait.includes(t.id)) expect([t.uncatPK, t.uncatSK]).toEqual([`USER#${USER}`, `${t.localDate}#${t.id}`]);
    else expect(t.uncatPK ?? t.uncatSK).toBeUndefined();
  }
}

describe("uncategorized index keys (research R2, FR-013, S3.5, S3.6, SC-006)", () => {
  it("are set on a manual entry with no category and not on one with a category", async () => {
    const a = await service.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 100, currency: "CRC", localDate: "2026-11-10" });
    expect(a).toMatchObject({ uncatPK: "USER#user-1", uncatSK: `2026-11-10#${a.id}` });
    const b = await service.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 100, currency: "CRC", localDate: "2026-11-10", categoryId: "groceries" });
    expect(b.uncatPK).toBeUndefined();
    await expectKeysMatchList();
  });

  it("are set on a saved statement row, but not on a transfer or card payment (S3.6)", async () => {
    await service.saveMatched(USER, parsed(), { type: "none" });
    await service.saveMatched(USER, parsed({ kind: "transfer" }), { type: "none" });
    await service.saveMatched(USER, parsed({ kind: "card_payment" }), { type: "none" });
    expect((await txns.listUncategorized(USER))).toHaveLength(1);
    await expectKeysMatchList();
  });

  it("are removed when the user picks a category, and never come back (S3.3)", async () => {
    const t = await service.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 100, currency: "CRC", localDate: "2026-11-10" });
    await service.update(USER, t.id, { categoryId: "groceries" }, "user");
    expect((await txns.get(USER, t.id))!.uncatPK).toBeUndefined();
    await service.update(USER, t.id, { tagIds: [] }, "user");
    await expectKeysMatchList();
  });

  it("stay while only tags are set (S2.2)", async () => {
    ref.seedTags(USER, { id: "uni", name: "University", scope: "user" });
    const t = await service.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 100, currency: "CRC", localDate: "2026-11-10" });
    await service.update(USER, t.id, { tagIds: ["uni"] }, "user");
    expect((await txns.get(USER, t.id))!.uncatPK).toBe("USER#user-1");
  });

  it("are removed when the kind becomes transfer or card_payment, and set again when it is counted again", async () => {
    const t = await service.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 100, currency: "CRC", localDate: "2026-11-10" });
    await service.update(USER, t.id, { kind: "card_payment" }, "user");
    expect((await txns.get(USER, t.id))!.uncatPK).toBeUndefined();
    await service.update(USER, t.id, { kind: "sinpe_sent" }, "user");
    expect((await txns.get(USER, t.id))!.uncatSK).toBe(`2026-11-10#${t.id}`);
    await expectKeysMatchList();
  });

  it("follow the merged result of a merge and of an exact match at import", async () => {
    txns.seed(USER, transaction({ id: "keep", localDate: "2026-11-10", tagIds: [], uncatPK: "USER#user-1", uncatSK: "2026-11-10#keep" }), transaction({ id: "drop", localDate: "2026-11-10", tagIds: [], categoryId: "groceries", categorizedBy: "user", userSetFields: ["categoryId"], sources: ["csv"] }));
    await service.merge(USER, "keep", "drop", { keep: 1, drop: 1 });
    expect((await txns.get(USER, "keep"))!.uncatPK).toBeUndefined();
    txns.seed(USER, transaction({ id: "row", localDate: "2026-11-11", tagIds: [], sources: ["gmail"], uncatPK: "USER#user-1", uncatSK: "2026-11-11#row" }));
    await service.saveMatched(USER, parsed({ localDate: "2026-11-11", kind: "transfer" }), { type: "exact", existing: (await txns.get(USER, "row"))! });
    expect((await txns.get(USER, "row"))!.uncatPK).toBeUndefined();
    await expectKeysMatchList();
  });

  it("leave the list when the transaction is deleted (spec Edge Cases)", async () => {
    const t = await service.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 100, currency: "CRC", localDate: "2026-11-10" });
    await service.delete(USER, t.id, 1);
    expect(await txns.listUncategorized(USER)).toEqual([]);
    await expectKeysMatchList();
  });
});
