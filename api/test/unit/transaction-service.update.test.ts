import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError, NotFoundError, ValidationError } from "../../src/errors";
import { TransactionService } from "../../src/services/transaction-service";
import { cancelled, FakeAggregates } from "../helpers/fake-aggregates";
import { account, FakeReference, globalCategories } from "../helpers/fake-reference";
import { FakeTransactions, transaction } from "../helpers/fake-transactions";

const USER = "user-1";
const OTHER = "user-2";
const clock = { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" };
let ref: FakeReference;
let txns: FakeTransactions;
let aggs: FakeAggregates;
let writes: unknown[][];
let failures: Error[];
let service: TransactionService;

function build(): TransactionService {
  const store = {
    async transactWrite(items: unknown[]) {
      const failure = failures.shift();
      if (failure) throw failure;
      writes.push(items);
      txns.apply(items);
      ref.apply(items);
      aggs.apply(items);
    },
  };
  return new TransactionService({ reference: ref, catalog: ref, transactions: txns, store, aggregates: aggs, clock, sleep: async () => {} });
}

beforeEach(() => {
  ref = new FakeReference();
  ref.seed(USER, account({ id: "acc-1" }));
  ref.seedGlobal(...globalCategories());
  ref.seedCategories(USER, { id: "own-cat", name: "Hobby cooking", scope: "user" });
  ref.seedTags(USER, { id: "uni", name: "University", scope: "user" }, { id: "hobby", name: "Hobby", scope: "user" });
  ref.seedCategories(OTHER, { id: "their-cat", name: "Theirs", scope: "user" });
  ref.seedTags(OTHER, { id: "their-tag", name: "Theirs", scope: "user" });
  txns = new FakeTransactions();
  aggs = new FakeAggregates();
  writes = [];
  failures = [];
  txns.seed(USER, transaction({ id: "t1", localDate: "2026-11-10", amountMinor: 1400000, currency: "CRC", tagIds: [], version: 1 }));
  service = build();
});

const total = (dim: "CAT" | "TAG", id: string) => aggs.get(USER, "2026-11", dim, id, "CRC").expenseMinor;

describe("TransactionService.update (02-S02, research R5)", () => {
  it("sets the category and tags independently and reports offerRule null (S2.1)", async () => {
    const { transaction: t, offerRule } = await service.update(USER, "t1", { categoryId: "groceries", tagIds: ["uni"] }, "user");
    expect(t).toMatchObject({ categoryId: "groceries", tagIds: ["uni"], categorizedBy: "user", version: 2 });
    expect(t.userSetFields).toEqual(expect.arrayContaining(["categoryId", "tagIds"]));
    expect(offerRule).toBeNull();
    expect(total("CAT", "groceries")).toBe(1400000);
    expect(total("TAG", "uni")).toBe(1400000);
  });

  it("saves tags without a category, and a category without tags (S2.2)", async () => {
    const tagsOnly = await service.update(USER, "t1", { tagIds: ["uni"] }, "user");
    expect(tagsOnly.transaction.categoryId).toBeUndefined();
    expect(tagsOnly.transaction.categorizedBy).toBeUndefined();
    const catOnly = await service.update(USER, "t1", { categoryId: "groceries", tagIds: [] }, "user");
    expect(catOnly.transaction).toMatchObject({ categoryId: "groceries", tagIds: [] });
  });

  it("moves every total when the category and tags change (S2.3)", async () => {
    await service.update(USER, "t1", { categoryId: "groceries", tagIds: ["uni", "hobby"] }, "user");
    await service.update(USER, "t1", { categoryId: "eating-out", tagIds: ["uni"] }, "user");
    expect(total("CAT", "groceries")).toBe(0);
    expect(total("CAT", "eating-out")).toBe(1400000);
    expect(total("TAG", "hobby")).toBe(0);
    expect(total("TAG", "uni")).toBe(1400000);
  });

  it("writes the transaction and its netted rollup deltas in one transactWrite", async () => {
    await service.update(USER, "t1", { categoryId: "groceries", tagIds: ["uni"] }, "user");
    expect(writes).toHaveLength(1);
    // TXN#, CAT, TAG, (003) the old slice out and the new slice in, and (004) the first tag
    // moving the amount out of the month's UNTAGGED item.
    expect(writes[0]).toHaveLength(6);
  });

  it("refuses to remove a category once set (S2.8)", async () => {
    await service.update(USER, "t1", { categoryId: "groceries" }, "user");
    const e = await service.update(USER, "t1", { categoryId: null as never }, "user").catch((x) => x);
    expect(e).toBeInstanceOf(ValidationError);
    expect(e.fields.categoryId).toBe("A category can be changed but not removed.");
  });

  it("lets tags be removed down to none (S2.8)", async () => {
    await service.update(USER, "t1", { categoryId: "groceries", tagIds: ["uni"] }, "user");
    const { transaction: t } = await service.update(USER, "t1", { tagIds: [] }, "user");
    expect(t.tagIds).toEqual([]);
    expect(t.categoryId).toBe("groceries");
  });

  it("refuses a kind outside the direction (S4.10)", async () => {
    const e = await service.update(USER, "t1", { kind: "income" }, "user").catch((x) => x);
    expect(e).toBeInstanceOf(ValidationError);
    expect(e.fields).toHaveProperty("kind");
    const ok = await service.update(USER, "t1", { kind: "transfer" }, "user");
    expect(ok.transaction.kind).toBe("transfer");
    expect(ok.transaction.userSetFields).toContain("kind");
  });

  it("refuses an unknown or another user's category or tag, and changes nothing (S2.7, FR-012)", async () => {
    for (const changes of [{ categoryId: "nope" }, { categoryId: "their-cat" }, { tagIds: ["their-tag"] }, { tagIds: ["uni", "nope"] }]) {
      const e = await service.update(USER, "t1", changes, "user").catch((x) => x);
      expect(e).toBeInstanceOf(ValidationError);
    }
    expect(writes).toHaveLength(0);
    expect((await txns.get(USER, "t1"))!.version).toBe(1);
  });

  it("accepts a built-in category id and the user's own category", async () => {
    await expect(service.update(USER, "t1", { categoryId: "groceries" }, "user")).resolves.toBeTruthy();
    await expect(service.update(USER, "t1", { categoryId: "own-cat" }, "user")).resolves.toBeTruthy();
  });

  it("never changes the amount or currency (FR-026)", async () => {
    const { transaction: t } = await service.update(USER, "t1", { categoryId: "groceries", kind: "sinpe_sent" }, "user");
    expect(t).toMatchObject({ amountMinor: 1400000, currency: "CRC" });
  });

  it("re-reads and applies the changes once when the version condition fails (spec Edge Cases)", async () => {
    failures.push(cancelled("ConditionalCheckFailed"));
    const { transaction: t } = await service.update(USER, "t1", { categoryId: "groceries" }, "user");
    expect(t.categoryId).toBe("groceries");
    expect(writes).toHaveLength(1);
  });

  it("answers a second version failure with ConflictError", async () => {
    failures.push(cancelled("ConditionalCheckFailed"), cancelled("ConditionalCheckFailed"));
    const e = await service.update(USER, "t1", { categoryId: "groceries" }, "user").catch((x) => x);
    expect(e).toBeInstanceOf(ConflictError);
    expect(e.message).toBe("This transaction changed while you were saving. Reload and try again.");
  });

  it("answers a missing transaction with NotFoundError", async () => {
    const e = await service.update(USER, "missing", { categoryId: "groceries" }, "user").catch((x) => x);
    expect(e).toBeInstanceOf(NotFoundError);
    expect(e.message).toBe("This transaction no longer exists. Reload the page.");
  });

  it("retries a TransactionConflict cancellation up to 5 times (research R8)", async () => {
    for (let i = 0; i < 5; i++) failures.push(cancelled("None", "TransactionConflict"));
    const { transaction: t } = await service.update(USER, "t1", { categoryId: "groceries" }, "user");
    expect(t.categoryId).toBe("groceries");
    for (let i = 0; i < 6; i++) failures.push(cancelled("None", "TransactionConflict"));
    await expect(service.update(USER, "t1", { categoryId: "eating-out" }, "user")).rejects.toThrow();
  });
});

describe("TransactionService.update offerRule and merchantKey (02-S05, FR-016)", () => {
  beforeEach(() => {
    txns.seed(USER, transaction({ id: "sp", localDate: "2026-11-10", merchantRaw: "SPOTIFY P1", tagIds: [], version: 1 }), transaction({ id: "none", localDate: "2026-11-10", tagIds: [], version: 1 }));
  });

  it("offers a rule when the category changed and there is a merchant (S4.1)", async () => {
    const { offerRule, transaction: t } = await service.update(USER, "sp", { categoryId: "subscriptions" }, "user");
    expect(offerRule).toEqual({ merchantKey: "spotify p" });
    expect(t.merchantKey).toBe("spotify p");
  });

  it("offers a rule when the kind changed (S4.6)", async () => {
    expect((await service.update(USER, "sp", { kind: "transfer" }, "user")).offerRule).toEqual({ merchantKey: "spotify p" });
  });

  it("offers none when only tags changed, or with no merchant (spec Edge Cases)", async () => {
    expect((await service.update(USER, "sp", { tagIds: ["uni"] }, "user")).offerRule).toBeNull();
    expect((await service.update(USER, "none", { categoryId: "groceries" }, "user")).offerRule).toBeNull();
  });

  it("writes merchantKey on create and on save", async () => {
    const created = await service.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 100, currency: "CRC", localDate: "2026-11-10", merchantRaw: "Automercado Escazu 17" });
    expect(created.merchantKey).toBe("automercado escazu");
    const saved = await service.saveMatched(USER, { accountId: "acc-1", localDate: "2026-11-10", direction: "out", kind: "purchase", currency: "CRC", amountMinor: 1, merchantRaw: "TEF A : 987654321", source: "csv", sourceRef: "x" }, { type: "none" });
    expect((await txns.get(USER, saved.transactionId))!.merchantKey).toBe("tef a 987654321");
  });
});

// 003 T010: an edit moves the spending slice in the same write (S1.7).
describe("TransactionService.update with spending slices (003 research R3)", () => {
  it("moves the amount from the old slice to the new one in one transactWrite", async () => {
    txns.seed(USER, transaction({ id: "t", localDate: "2026-11-10", amountMinor: 1400000, categoryId: "groceries", tagIds: ["uni"] }));
    aggs.apply(aggs.addItems(USER, RollupPlannerForSlices.plan(undefined, (await txns.get(USER, "t"))!)));
    await service.update(USER, "t", { categoryId: "eating-out", tagIds: [] }, "user");
    const spent = [...aggs.slices.values()].map((s) => [s.categoryId, s.tagIds.join(","), s.spentMinor]);
    expect(spent).toEqual([["groceries", "uni", 0], ["eating-out", "", 1400000]]);
  });
});
import { RollupPlanner as RollupPlannerForSlices } from "../../src/rollups/rollup-planner";

// 004 T009: an edit moves the month total only when it changes a counted figure (research R1, SC-003).
import { monthInvariant } from "../helpers/month-invariant";

describe("TransactionService.update with month totals (004 research R1)", () => {
  const seedTotals = async (id: string) => aggs.apply(aggs.addItems(USER, RollupPlannerForSlices.plan(undefined, (await txns.get(USER, id))!)));

  it("writes no TOTAL delta for a category or tag edit, and moves it for a type change, in the same transactWrite", async () => {
    await seedTotals("t1");
    await service.update(USER, "t1", { categoryId: "groceries", tagIds: ["uni"] }, "user");
    const dims = (w: unknown[]) => (w as Array<{ delta?: { dimension: string } }>).map((i) => i.delta?.dimension).filter(Boolean);
    expect(dims(writes[0])).not.toContain("TOTAL");
    txns.seed(USER, transaction({ id: "in1", localDate: "2026-11-20", direction: "in", kind: "income", amountMinor: 300000, tagIds: [], version: 1 }));
    await seedTotals("in1");
    await service.update(USER, "in1", { kind: "refund" }, "user");
    expect(dims(writes[1])).toContain("TOTAL");
    expect(aggs.month(USER, "2026-11", "TOTAL", "CRC")).toEqual({ expenseMinor: 1400000 - 300000, incomeMinor: 0, count: 2 });
    await service.update(USER, "in1", { kind: "transfer" }, "user");
    expect(aggs.month(USER, "2026-11", "TOTAL", "CRC")).toEqual({ expenseMinor: 1400000, incomeMinor: 0, count: 1 });
    for (const dim of ["TOTAL", "UNTAGGED"] as const) {
      const { actual, expected } = monthInvariant([...txns.items.get(USER)!.values()], aggs, USER, dim);
      expect(actual).toEqual(expected);
    }
  });
});
