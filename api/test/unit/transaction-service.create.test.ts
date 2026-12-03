import { beforeEach, describe, expect, it } from "vitest";
import { NotFoundError } from "../../src/errors";
import { TransactionService } from "../../src/services/transaction-service";
import { account, FakeReference } from "../helpers/fake-reference";
import { FakeTransactions } from "../helpers/fake-transactions";

const USER = "user-1";
let ref: FakeReference;
let txns: FakeTransactions;
let service: TransactionService;
let written: unknown[];

beforeEach(() => {
  ref = new FakeReference();
  txns = new FakeTransactions();
  written = [];
  ref.seed(USER, account({ id: "acc-1", currency: "CRC" }));
  service = new TransactionService({
    reference: ref,
    transactions: txns,
    store: { async transactWrite(items: unknown[]) { written = items; txns.apply(items); ref.apply(items); } },
    clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" },
    newId: (() => { let n = 0; return () => `txn-${++n}`; })(),
  });
});

describe("TransactionService.create (manual, 01-S03)", () => {
  it("saves money out as a purchase, manual source, today, in the account currency", async () => {
    const t = await service.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 500000, currency: "CRC", localDate: "2026-12-01" });
    expect(t).toMatchObject({ kind: "purchase", direction: "out", currency: "CRC", amountMinor: 500000, sources: ["manual"], localDate: "2026-12-01", version: 1 });
    expect(t.createdAt).toBe("2026-12-01T18:00:00.000Z");
    expect(await txns.get(USER, t.id)).toBeTruthy();
  });

  it("records a typed description in userSetFields", async () => {
    const t = await service.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 1000, currency: "CRC", localDate: "2026-12-01", merchantRaw: "Café" });
    expect(t.merchantRaw).toBe("Café");
    expect(t.userSetFields).toContain("merchantRaw");
  });

  it("writes the TXN item and the account counter increment in one transactWrite", async () => {
    await service.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 1000, currency: "CRC", localDate: "2026-12-01" });
    expect(written).toHaveLength(2);
    expect((await ref.getAccount(USER, "acc-1"))!.transactionCount).toBe(1);
  });

  it("rejects an unknown account with NotFoundError and writes nothing", async () => {
    await expect(service.create(USER, { accountId: "missing", direction: "out", amountMinor: 1000, currency: "CRC", localDate: "2026-12-01" })).rejects.toBeInstanceOf(NotFoundError);
    expect(written).toHaveLength(0);
  });
});

describe("TransactionService.create (money in, 01-S05)", () => {
  it("saves money in as income", async () => {
    const t = await service.create(USER, { accountId: "acc-1", direction: "in", amountMinor: 25000, currency: "CRC", localDate: "2026-11-07" });
    expect(t.kind).toBe("income");
    expect(t.direction).toBe("in");
  });

  it("keeps a currency other than the account's as entered (FR-008)", async () => {
    const t = await service.create(USER, { accountId: "acc-1", direction: "in", amountMinor: 25000, currency: "USD", localDate: "2026-11-07" });
    expect(t.currency).toBe("USD");
  });

  it("stores the entered date unchanged (FR-009)", async () => {
    const t = await service.create(USER, { accountId: "acc-1", direction: "in", amountMinor: 25000, currency: "USD", localDate: "2026-11-07" });
    expect(t.localDate).toBe("2026-11-07");
  });
});

describe("TransactionService.create with a matcher (01-S04 near)", () => {
  it("flags a manual entry that is a near match, without merging", async () => {
    const r2 = new FakeReference();
    r2.seed(USER, account({ id: "acc-1" }));
    const t2 = new FakeTransactions();
    const store2 = { async transactWrite(items: unknown[]) { t2.apply(items); r2.apply(items); } };
    const matcher = { findMatch: async () => ({ type: "near" as const, existing: { id: "other" } as never }) };
    const svc = new TransactionService({ reference: r2, transactions: t2, store: store2, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" }, newId: () => "flagged", matcher });
    const txn = await svc.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 200000, currency: "CRC", localDate: "2026-12-01" });
    expect(txn.possibleDuplicateOf).toBe("other");
    expect(txn.reviewSK).toMatch(/^DUPLICATE#2026-12-01#flagged$/);
    expect((await t2.get(USER, "flagged"))!.reviewPK).toBe("USER#user-1");
  });
});

describe("TransactionService.create with a category and tags (S2.6, research R3)", () => {
  it("saves them as set by hand, with their rollup deltas in the same write", async () => {
    const { FakeAggregates } = await import("../helpers/fake-aggregates");
    const { globalCategories } = await import("../helpers/fake-reference");
    ref.seedGlobal(...globalCategories());
    ref.seedTags(USER, { id: "uni", name: "University", scope: "user" });
    const aggs = new FakeAggregates();
    let items: unknown[] = [];
    const svc = new TransactionService({
      reference: ref, catalog: ref, transactions: txns, aggregates: aggs,
      store: { async transactWrite(i: unknown[]) { items = i; txns.apply(i); ref.apply(i); aggs.apply(i); } },
      clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" }, newId: () => "m1",
    });
    const t = await svc.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 1400000, currency: "CRC", localDate: "2026-11-10", categoryId: "groceries", tagIds: ["uni"] });
    expect(t).toMatchObject({ categoryId: "groceries", tagIds: ["uni"], categorizedBy: "user" });
    expect(t.userSetFields).toEqual(expect.arrayContaining(["categoryId", "tagIds"]));
    // TXN#, the account counter, CAT, TAG, (003) the spending slice, (004) the month total, and
    // (005) the currency count.
    expect(items).toHaveLength(7);
    expect(aggs.get(USER, "2026-11", "CAT", "groceries", "CRC")).toEqual({ expenseMinor: 1400000, incomeMinor: 0, count: 1 });
    expect(aggs.get(USER, "2026-11", "TAG", "uni", "CRC").expenseMinor).toBe(1400000);
  });

  it("writes no CAT delta without a category", async () => {
    const { FakeAggregates } = await import("../helpers/fake-aggregates");
    const aggs = new FakeAggregates();
    const svc = new TransactionService({
      reference: ref, catalog: ref, transactions: txns, aggregates: aggs,
      store: { async transactWrite(i: unknown[]) { written = i; txns.apply(i); ref.apply(i); aggs.apply(i); } },
      clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" }, newId: () => "m2",
    });
    const t = await svc.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 1000, currency: "CRC", localDate: "2026-12-01" });
    expect(t.categoryId).toBeUndefined();
    expect(t.tagIds).toEqual([]);
    // No CAT item; only (004) the month total and the month's untagged spending.
    expect([...aggs.totals.keys()].sort()).toEqual([`${USER}|MONTH#2026-12#TOTAL#CRC`, `${USER}|MONTH#2026-12#UNTAGGED#CRC`]);
  });

  it("refuses an unknown category or tag (S2.7)", async () => {
    const svc = new TransactionService({ reference: ref, catalog: ref, transactions: txns, store: { async transactWrite() {} }, clock: { now: () => new Date(), today: () => "2026-12-01" } });
    await expect(svc.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 1000, currency: "CRC", localDate: "2026-12-01", categoryId: "nope" })).rejects.toMatchObject({ fields: { categoryId: expect.any(String) } });
    await expect(svc.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 1000, currency: "CRC", localDate: "2026-12-01", tagIds: ["nope"] })).rejects.toMatchObject({ fields: { tagIds: expect.any(String) } });
  });
});

describe("TransactionService.create with 'Choose automatically' (S5.1, FR-020, research R3)", () => {
  async function svcWithRule() {
    const { globalCategories } = await import("../helpers/fake-reference");
    ref.seedGlobal(...globalCategories());
    ref.seedTags(USER, { id: "mine", name: "Mine", scope: "user" });
    await ref.putRule(USER, { merchantKey: "spotify", categoryId: "subscriptions", tagIds: ["music"], kind: "card_payment", updatedAt: "x" });
    return new TransactionService({ reference: ref, catalog: ref, transactions: txns, store: { async transactWrite(i: unknown[]) { txns.apply(i); ref.apply(i); } }, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" }, newId: (() => { let k = 0; return () => `r-${++k}`; })() });
  }
  const entry = { accountId: "acc-1", direction: "out" as const, amountMinor: 1000, currency: "CRC" as const, localDate: "2026-12-01" };

  it("files a manual entry by the user's rule, but keeps the form's kind", async () => {
    const svc = await svcWithRule();
    const t = await svc.create(USER, { ...entry, merchantRaw: "SPOTIFY" });
    expect(t).toMatchObject({ categoryId: "subscriptions", tagIds: ["music"], categorizedBy: "rule", kind: "purchase" });
    expect(t.userSetFields).not.toContain("categoryId");
    expect(t.uncatPK).toBeUndefined();
  });

  it("keeps tags set by hand when the rule supplies the category", async () => {
    const svc = await svcWithRule();
    const t = await svc.create(USER, { ...entry, merchantRaw: "Spotify", tagIds: ["mine"] });
    expect(t).toMatchObject({ categoryId: "subscriptions", tagIds: ["mine"], categorizedBy: "rule" });
  });

  it("does not apply the rule when the user chose a category", async () => {
    const svc = await svcWithRule();
    const t = await svc.create(USER, { ...entry, merchantRaw: "Spotify", categoryId: "entertainment" });
    expect(t).toMatchObject({ categoryId: "entertainment", categorizedBy: "user" });
  });

  it("leaves an entry with no rule waiting", async () => {
    const svc = await svcWithRule();
    const t = await svc.create(USER, { ...entry, merchantRaw: "Unknown shop" });
    expect(t.categoryId).toBeUndefined();
    expect(t.uncatPK).toBe(`USER#${USER}`);
  });
});

// 003 T010: every write carries its spending slice in the same transactWrite (S1.7, S1.12).
import { FakeAggregates as SliceAggregates } from "../helpers/fake-aggregates";
import { globalCategories as builtIns } from "../helpers/fake-reference";

describe("TransactionService.create with spending slices (003 research R3)", () => {
  it("writes the slice in the same transactWrite and reads no budget", async () => {
    const aggs = new SliceAggregates();
    ref.seedGlobal(...builtIns());
    ref.seedTags(USER, { id: "hobby", name: "Hobby", scope: "user" });
    const noBudgets = Object.assign(Object.create(ref), {
      listBudgets: () => { throw new Error("a transaction write read budgets"); },
      getBudget: () => { throw new Error("a transaction write read budgets"); },
    });
    let writes = 0;
    const svc = new TransactionService({
      reference: noBudgets, catalog: ref, transactions: txns, aggregates: aggs,
      store: { async transactWrite(i: unknown[]) { writes += 1; written = i; txns.apply(i); ref.apply(i); aggs.apply(i); } },
      clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" },
    });
    await svc.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 800000, currency: "CRC", localDate: "2026-12-01", categoryId: "entertainment", tagIds: ["hobby"] });
    expect(writes).toBe(1);
    const kinds = (written as Array<{ delta?: { dimension: string } }>).map((w) => w.delta?.dimension).filter(Boolean).sort();
    // 005 adds the currency count (research R7).
    expect(kinds).toEqual(["CAT", "CURRENCY", "SLICE", "TAG", "TOTAL"]);
    // S1.2, FR-009: 002's tag total still grows by ₡8,000 alongside the slice.
    expect(aggs.get(USER, "2026-12", "TAG", "hobby", "CRC")).toEqual({ expenseMinor: 800000, incomeMinor: 0, count: 1 });
    expect([...aggs.slices.values()]).toEqual([expect.objectContaining({ localDate: "2026-12-01", categoryId: "entertainment", tagIds: ["hobby"], spentMinor: 800000, count: 1 })]);
  });
});

// 004 T009: every write carries its month total in the same transactWrite (research R1, SC-003).
import { monthInvariant } from "../helpers/month-invariant";

describe("TransactionService.create with month totals (004 research R1)", () => {
  it("writes the TOTAL delta in the same transactWrite, and each TOTAL item equals its transactions", async () => {
    const aggs = new SliceAggregates();
    ref.seedGlobal(...builtIns());
    ref.seedTags(USER, { id: "hobby", name: "Hobby", scope: "user" });
    const writes: unknown[][] = [];
    let n = 0;
    const svc = new TransactionService({
      reference: ref, catalog: ref, transactions: txns, aggregates: aggs, newId: () => `t${++n}`,
      store: { async transactWrite(i: unknown[]) { writes.push(i); txns.apply(i); ref.apply(i); aggs.apply(i); } },
      clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" },
    });
    await svc.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 800000, currency: "CRC", localDate: "2026-12-01", categoryId: "entertainment", tagIds: ["hobby"] });
    expect(writes).toHaveLength(1);
    const dims = (writes[0] as Array<{ delta?: { dimension: string } }>).map((w) => w.delta?.dimension).filter(Boolean);
    expect(dims).toContain("TOTAL");
    await svc.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 4000, currency: "USD", localDate: "2026-11-30" });
    await svc.create(USER, { accountId: "acc-1", direction: "in", amountMinor: 25000000, currency: "CRC", localDate: "2026-12-01" });
    expect(aggs.month(USER, "2026-12", "TOTAL", "CRC")).toEqual({ expenseMinor: 800000, incomeMinor: 25000000, count: 2 });
    expect(aggs.month(USER, "2026-11", "TOTAL", "USD")).toEqual({ expenseMinor: 4000, incomeMinor: 0, count: 1 });
    const { actual, expected } = monthInvariant([...txns.items.get(USER)!.values()], aggs, USER);
    expect(actual).toEqual(expected);
  });
});

// 005 T019: every write carries its CURRENCY delta in the same transactWrite (research R7).
import { currencyInvariant } from "../helpers/currency-invariant";

describe("TransactionService.create with currency counts (005 research R7)", () => {
  it("adds +1 to CURRENCY#<currency> in the same transactWrite, for every kind", async () => {
    const aggs = new SliceAggregates();
    const writes: unknown[][] = [];
    let n = 0;
    const svc = new TransactionService({
      reference: ref, transactions: txns, aggregates: aggs, newId: () => `c${++n}`,
      store: { async transactWrite(i: unknown[]) { writes.push(i); txns.apply(i); ref.apply(i); aggs.apply(i); } },
      clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" },
    });
    const crc = await svc.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 1400000, currency: "CRC", localDate: "2026-12-01" });
    expect(writes).toHaveLength(1);
    expect((writes[0] as Array<{ delta?: { dimension: string; currency: string; count: number } }>).map((w) => w.delta).filter((d) => d?.dimension === "CURRENCY")).toEqual([{ dimension: "CURRENCY", currency: "CRC", count: 1 }]);
    await svc.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 4000, currency: "USD", localDate: "2026-12-01" });
    const usd = await svc.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 9900, currency: "USD", localDate: "2026-12-01" });
    await svc.update(USER, usd.id, { kind: "transfer" }, "user");
    expect(aggs.currencyCount(USER, "CRC")).toBe(1);
    expect(aggs.currencyCount(USER, "USD")).toBe(2);
    void crc;
    const { actual, expected } = currencyInvariant([...txns.items.get(USER)!.values()], aggs, USER);
    expect(actual).toEqual(expected);
  });
});
