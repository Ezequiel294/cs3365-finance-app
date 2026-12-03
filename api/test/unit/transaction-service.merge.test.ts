import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError } from "../../src/errors";
import { TransactionService } from "../../src/services/transaction-service";
import { account, FakeReference } from "../helpers/fake-reference";
import { FakeTransactions, transaction } from "../helpers/fake-transactions";

const USER = "user-1";
let ref: FakeReference;
let txns: FakeTransactions;
let service: TransactionService;

beforeEach(() => {
  ref = new FakeReference();
  ref.seed(USER, account({ id: "acc-1", transactionCount: 2 }));
  txns = new FakeTransactions();
  const store = { async transactWrite(items: unknown[]) { txns.apply(items); ref.apply(items); } };
  service = new TransactionService({ reference: ref, transactions: txns, store, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" }, newId: () => "n" });
});

describe("TransactionService.merge (research R3 'Merged fields')", () => {
  it("keeps one transaction with the union of sources and the richer fields, and drops the other", async () => {
    txns.seed(
      USER,
      transaction({ id: "keep", localDate: "2026-11-10", amountMinor: 200000, sources: ["gmail"], sourceRefs: { gmail: "msg-1" }, occurredAt: "2026-11-10T12:18:00-06:00", merchantRaw: "FM ESC AVENIDA ESCAZU", version: 1, possibleDuplicateOf: "drop", reviewPK: "USER#user-1", reviewSK: "DUPLICATE#2026-11-10#keep" }),
      transaction({ id: "drop", localDate: "2026-11-10", amountMinor: 200000, sources: ["csv"], sourceRefs: { csv: "fp-1" }, statementRef: "15723379", kind: "purchase", merchantRaw: "FM ESC", version: 1, possibleDuplicateOf: "keep" }),
    );
    const merged = await service.merge(USER, "keep", "drop", { keep: 1, drop: 1 });
    expect(merged.sources.sort()).toEqual(["csv", "gmail"]);
    expect(merged.sourceRefs).toEqual({ gmail: "msg-1", csv: "fp-1" });
    expect(merged.statementRef).toBe("15723379");
    expect(merged.occurredAt).toBe("2026-11-10T12:18:00-06:00");
    expect(merged.possibleDuplicateOf).toBeUndefined();
    expect(merged.reviewPK).toBeUndefined();
    expect(await txns.get(USER, "drop")).toBeUndefined();
    expect((await ref.getAccount(USER, "acc-1"))!.transactionCount).toBe(1);
  });

  it("keeps a hand-set merchant over an imported one", async () => {
    txns.seed(
      USER,
      transaction({ id: "keep", localDate: "2026-11-10", amountMinor: 200000, sources: ["manual"], merchantRaw: "Lunch with Ana", userSetFields: ["merchantRaw"], version: 1 }),
      transaction({ id: "drop", localDate: "2026-11-10", amountMinor: 200000, sources: ["gmail"], merchantRaw: "FM ESC AVENIDA ESCAZU", version: 1 }),
    );
    const merged = await service.merge(USER, "keep", "drop", { keep: 1, drop: 1 });
    expect(merged.merchantRaw).toBe("Lunch with Ana");
    expect(merged.userSetFields).toContain("merchantRaw");
  });
});

describe("TransactionService.merge — a stale version (T157, contracts/api.md)", () => {
  it("answers a failed version condition with ConflictError (409), not a 500", async () => {
    txns.seed(USER, transaction({ id: "keep", version: 1 }), transaction({ id: "drop", version: 1, sources: ["csv"] }));
    const failing = new TransactionService({ reference: ref, transactions: txns, store: { async transactWrite() { throw Object.assign(new Error("cancelled"), { name: "TransactionCanceledException", CancellationReasons: [{ Code: "ConditionalCheckFailed" }] }); } }, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" } });
    await expect(failing.merge(USER, "keep", "drop", { keep: 1, drop: 1 })).rejects.toBeInstanceOf(ConflictError);
  });
});

describe("TransactionService exact match of an alert into a statement row (T176, FR-027, plan: R3 merged fields)", () => {
  it("takes the alert's merchant, which the statement may have cut short, and returns the kept id", async () => {
    txns.seed(USER, transaction({ id: "row", localDate: "2026-11-10", amountMinor: 200000, sources: ["csv"], sourceRefs: { csv: "fp-1" }, merchantRaw: "FM ESC", statementRef: "15723379", version: 1 }));
    const existing = (await txns.get(USER, "row"))!;
    const alert = { accountId: "acc-1", localDate: "2026-11-10", occurredAt: "2026-11-10T12:18:00-06:00", direction: "out" as const, kind: "purchase" as const, currency: "CRC" as const, amountMinor: 200000, merchantRaw: "FM ESC AVENIDA ESCAZU", source: "gmail" as const, sourceRef: "msg-1" };
    const result = await service.saveMatched(USER, alert, { type: "exact", existing });
    expect(result).toMatchObject({ status: "merged", transactionId: "row" });
    expect((await txns.get(USER, "row"))!.merchantRaw).toBe("FM ESC AVENIDA ESCAZU");
  });

  it("keeps a merchant the user set by hand", async () => {
    txns.seed(USER, transaction({ id: "m", sources: ["csv"], merchantRaw: "Mine", userSetFields: ["merchantRaw"], version: 1 }));
    const existing = (await txns.get(USER, "m"))!;
    await service.saveMatched(USER, { accountId: "acc-1", localDate: existing.localDate, direction: "out", kind: "purchase", currency: "CRC", amountMinor: existing.amountMinor, merchantRaw: "ALERT NAME", source: "gmail", sourceRef: "msg-2" }, { type: "exact", existing });
    expect((await txns.get(USER, "m"))!.merchantRaw).toBe("Mine");
  });
});

describe("TransactionService.merge of categorized sides (research R7, S5.3, FR-022)", () => {
  async function mergeWith(keep: Partial<Parameters<typeof transaction>[0]>, drop: Partial<Parameters<typeof transaction>[0]>) {
    const { FakeAggregates } = await import("../helpers/fake-aggregates");
    const aggs = new FakeAggregates();
    let items: unknown[] = [];
    const svc = new TransactionService({ reference: ref, transactions: txns, aggregates: aggs, store: { async transactWrite(i: unknown[]) { items = i; txns.apply(i); ref.apply(i); aggs.apply(i); } }, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" } });
    const k = transaction({ id: "keep", version: 1, tagIds: [], ...keep });
    const d = transaction({ id: "drop", version: 1, tagIds: [], ...drop });
    txns.seed(USER, k, d);
    // Both sides' current contributions exist in the totals before the merge.
    const { RollupPlanner } = await import("../../src/rollups/rollup-planner");
    aggs.apply(aggs.addItems(USER, [...RollupPlanner.plan(undefined, k), ...RollupPlanner.plan(undefined, d)]));
    const merged = await svc.merge(USER, "keep", "drop", { keep: 1, drop: 1 });
    return { merged, aggs, items };
  }

  it("keeps a category set by hand on the dropped side", async () => {
    const { merged } = await mergeWith({ categoryId: "other", categorizedBy: "rule" }, { categoryId: "groceries", categorizedBy: "user", userSetFields: ["categoryId"], sources: ["csv"] });
    expect(merged).toMatchObject({ categoryId: "groceries", categorizedBy: "user" });
  });

  it("otherwise takes the side that has a category, the kept side if both do", async () => {
    const one = await mergeWith({}, { categoryId: "groceries", categorizedBy: "rule" });
    expect(one.merged).toMatchObject({ categoryId: "groceries", categorizedBy: "rule" });
  });

  it("prefers the kept side's category when both have one and neither was set by hand", async () => {
    const { merged } = await mergeWith({ categoryId: "fuel", categorizedBy: "rule" }, { categoryId: "groceries", categorizedBy: "rule" });
    expect(merged.categoryId).toBe("fuel");
  });

  it("keeps tags set by hand, else the kept side's then the other's up to 20", async () => {
    const hand = await mergeWith({ tagIds: ["a"] }, { tagIds: ["b"], userSetFields: ["tagIds"] });
    expect(hand.merged.tagIds).toEqual(["b"]);
    txns.items.clear();
    const twenty = (p: string) => Array.from({ length: 20 }, (_, i) => `${p}${i}`);
    const union = await mergeWith({ tagIds: twenty("k") }, { tagIds: twenty("d") });
    expect(union.merged.tagIds).toEqual(twenty("k"));
    txns.items.clear();
    const mixed = await mergeWith({ tagIds: ["a", "b"] }, { tagIds: ["b", "c"] });
    expect(mixed.merged.tagIds).toEqual(["a", "b", "c"]);
  });

  it("keeps a kind set by hand on either side, else 001's rule (the statement row's)", async () => {
    const hand = await mergeWith({ kind: "transfer", userSetFields: ["kind"] }, { kind: "purchase", sources: ["csv"] });
    expect(hand.merged.kind).toBe("transfer");
    txns.items.clear();
    const csv = await mergeWith({ kind: "purchase", sources: ["gmail"] }, { kind: "sinpe_sent", sources: ["csv"] });
    expect(csv.merged.kind).toBe("sinpe_sent");
  });

  it("nets both sides' rollups and the merged one in the write", async () => {
    const { aggs, items } = await mergeWith({ categoryId: "groceries", categorizedBy: "user", userSetFields: ["categoryId"], tagIds: ["uni"] }, { categoryId: "groceries", categorizedBy: "rule", tagIds: ["uni"] });
    // Before: two transactions of 500000; after: one.
    expect(aggs.get(USER, "2026-12", "CAT", "groceries", "CRC")).toEqual({ expenseMinor: 500000, incomeMinor: 0, count: 1 });
    expect(aggs.get(USER, "2026-12", "TAG", "uni", "CRC").count).toBe(1);
    const adds = (items as { kind?: string }[]).filter((i) => i.kind === "add");
    // CAT, TAG, (003) the shared spending slice, (004) the month total, and (005) the currency
    // count, which loses the dropped side, each netted to one item.
    expect(adds).toHaveLength(5);
  });
});

describe("TransactionService exact match of a rule-filed statement row (research R7, S5.3, FR-022)", () => {
  const row = (existing: { localDate: string; amountMinor: number }) => ({ accountId: "acc-1", localDate: existing.localDate, direction: "out" as const, kind: "transfer" as const, currency: "CRC" as const, amountMinor: existing.amountMinor, merchantRaw: "AUTOMERCADO ESCAZU 042", statementRef: "s-1", source: "csv" as const, sourceRef: "fp-9", merchantKey: "automercado escazu", categoryId: "groceries", tagIds: ["b"], categorizedBy: "rule" as const });

  it("gives an uncategorized transaction the row's rule category and adds its tags after the kept ones", async () => {
    txns.seed(USER, transaction({ id: "alert", sources: ["gmail"], kind: "purchase", tagIds: ["a"], version: 1, uncatPK: `USER#${USER}`, uncatSK: "x" } as never));
    const existing = (await txns.get(USER, "alert"))!;
    await service.saveMatched(USER, row(existing), { type: "exact", existing });
    const merged = (await txns.get(USER, "alert"))!;
    expect(merged).toMatchObject({ categoryId: "groceries", categorizedBy: "rule", tagIds: ["a", "b"] });
    expect(merged.uncatPK).toBeUndefined();
  });

  it("keeps the category, tags, and type the user set by hand", async () => {
    txns.seed(USER, transaction({ id: "hand", sources: ["gmail"], kind: "purchase", categoryId: "eating-out", categorizedBy: "user", tagIds: ["mine"], userSetFields: ["categoryId", "tagIds", "kind"], version: 1 }));
    const existing = (await txns.get(USER, "hand"))!;
    await service.saveMatched(USER, row(existing), { type: "exact", existing });
    expect(await txns.get(USER, "hand")).toMatchObject({ categoryId: "eating-out", categorizedBy: "user", tagIds: ["mine"], kind: "purchase" });
  });
});

// 003 T010: the merge moves the spending slices in the same write; worst case at most 68 items.
describe("TransactionService.merge with spending slices (003 research R3)", () => {
  it("plans at most 69 items for two sides with 20 different tags each in different months (005 adds the currency count)", async () => {
    const { FakeAggregates } = await import("../helpers/fake-aggregates");
    const { RollupPlanner } = await import("../../src/rollups/rollup-planner");
    const aggs = new FakeAggregates();
    let items: unknown[] = [];
    const svc = new TransactionService({ reference: ref, transactions: txns, aggregates: aggs, store: { async transactWrite(i: unknown[]) { items = i; txns.apply(i); ref.apply(i); aggs.apply(i); } }, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" } });
    const twenty = (p: string) => Array.from({ length: 20 }, (_, i) => `${p}${i}`);
    const k = transaction({ id: "keep", localDate: "2026-11-30", version: 1, categoryId: "fuel", tagIds: twenty("k") });
    const d = transaction({ id: "drop", localDate: "2026-12-02", version: 1, categoryId: "groceries", userSetFields: ["tagIds"], tagIds: twenty("d") });
    txns.seed(USER, k, d);
    aggs.apply(aggs.addItems(USER, [...RollupPlanner.plan(undefined, k), ...RollupPlanner.plan(undefined, d)]));
    await svc.merge(USER, "keep", "drop", { keep: 1, drop: 1 });
    expect(items.length).toBeLessThanOrEqual(69);
    const dims = (items as Array<{ delta?: { dimension: string } }>).filter((i) => i.delta?.dimension === "SLICE");
    expect(dims.length).toBeGreaterThanOrEqual(2);
    expect(dims.length).toBeLessThanOrEqual(3);
    // Only the merged transaction's slice holds money afterwards.
    const held = [...aggs.slices.values()].filter((s) => s.spentMinor !== 0);
    expect(held).toHaveLength(1);
    expect(held[0].spentMinor).toBe((await txns.get(USER, "keep"))!.amountMinor);
  });
});

// 004 T009: the merge moves the month totals in the same write; worst case at most 71 items with the TOTAL keys.
describe("TransactionService.merge with month totals (004 research R3)", () => {
  it("plans at most 71 items with the TOTAL keys for two 20-tag sides in different months, and keeps every TOTAL equal", async () => {
    const { FakeAggregates } = await import("../helpers/fake-aggregates");
    const { RollupPlanner } = await import("../../src/rollups/rollup-planner");
    const { monthInvariant } = await import("../helpers/month-invariant");
    const aggs = new FakeAggregates();
    let items: unknown[] = [];
    const svc = new TransactionService({ reference: ref, transactions: txns, aggregates: aggs, store: { async transactWrite(i: unknown[]) { items = i; txns.apply(i); ref.apply(i); aggs.apply(i); } }, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" } });
    const twenty = (p: string) => Array.from({ length: 20 }, (_, i) => `${p}${i}`);
    const k = transaction({ id: "keep", localDate: "2026-11-30", version: 1, categoryId: "fuel", tagIds: twenty("k") });
    const d = transaction({ id: "drop", localDate: "2026-12-02", version: 1, categoryId: "groceries", userSetFields: ["tagIds"], tagIds: twenty("d") });
    txns.seed(USER, k, d);
    aggs.apply(aggs.addItems(USER, [...RollupPlanner.plan(undefined, k), ...RollupPlanner.plan(undefined, d)]));
    await svc.merge(USER, "keep", "drop", { keep: 1, drop: 1 });
    const dims = (items as Array<{ delta?: { dimension: string } }>).map((i) => i.delta?.dimension);
    expect(dims).toContain("TOTAL");
    expect(items.length - dims.filter((x) => x === "UNTAGGED").length).toBeLessThanOrEqual(71);
    const { actual, expected } = monthInvariant([...txns.items.get(USER)!.values()], aggs, USER);
    expect(actual).toEqual(expected);
  });
});

// 004 T040: with the UNTAGGED keys the worst-case merge plans at most 74 items (research R3);
// 005 T019 adds the CURRENCY item, so 75 (005 research R7).
describe("TransactionService.merge with untagged spending (004 research R3)", () => {
  it("plans at most 75 items and keeps every UNTAGGED item equal to its transactions", async () => {
    const { FakeAggregates } = await import("../helpers/fake-aggregates");
    const { RollupPlanner } = await import("../../src/rollups/rollup-planner");
    const { monthInvariant } = await import("../helpers/month-invariant");
    const aggs = new FakeAggregates();
    let items: unknown[] = [];
    const svc = new TransactionService({ reference: ref, transactions: txns, aggregates: aggs, store: { async transactWrite(i: unknown[]) { items = i; txns.apply(i); ref.apply(i); aggs.apply(i); } }, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" } });
    const twenty = (p: string) => Array.from({ length: 20 }, (_, i) => `${p}${i}`);
    const k = transaction({ id: "keep", localDate: "2026-11-30", version: 1, categoryId: "fuel", tagIds: twenty("k") });
    const d = transaction({ id: "drop", localDate: "2026-12-02", version: 1, categoryId: "groceries", userSetFields: ["tagIds"], tagIds: twenty("d") });
    txns.seed(USER, k, d);
    aggs.apply(aggs.addItems(USER, [...RollupPlanner.plan(undefined, k), ...RollupPlanner.plan(undefined, d)]));
    await svc.merge(USER, "keep", "drop", { keep: 1, drop: 1 });
    expect(items.length).toBeLessThanOrEqual(75);
    expect((items as Array<{ delta?: { dimension: string } }>).filter((i) => i.delta?.dimension === "CURRENCY")).toHaveLength(1);
    // An untagged side merged into a tagged one moves its UNTAGGED item.
    const a = transaction({ id: "a", localDate: "2026-10-05", version: 1, tagIds: [] });
    const b = transaction({ id: "b", localDate: "2026-10-05", version: 1, tagIds: ["uni"], sources: ["csv"] });
    txns.seed(USER, a, b);
    aggs.apply(aggs.addItems(USER, RollupPlanner.plan(undefined, [a, b])));
    await svc.merge(USER, "a", "b", { keep: 1, drop: 1 });
    for (const dim of ["TOTAL", "UNTAGGED"] as const) {
      const { actual, expected } = monthInvariant([...txns.items.get(USER)!.values()], aggs, USER, dim);
      expect(actual).toEqual(expected);
    }
  });
});

// 005 T019: a merge moves the CURRENCY count of the side it removes (research R7).
import { currencyInvariant } from "../helpers/currency-invariant";
import { FakeAggregates as CurrencyAggregates } from "../helpers/fake-aggregates";

describe("TransactionService.merge with currency counts (005 research R7)", () => {
  it("subtracts the removed side's count in the same write, and keeps each count equal to its transactions", async () => {
    const aggs = new CurrencyAggregates();
    const writes: unknown[][] = [];
    const svc = new TransactionService({
      reference: ref, transactions: txns, aggregates: aggs,
      store: { async transactWrite(i: unknown[]) { writes.push(i); txns.apply(i); ref.apply(i); aggs.apply(i); } },
      clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" },
    });
    txns.seed(USER, transaction({ id: "keep", currency: "USD", amountMinor: 1200, version: 1 }), transaction({ id: "drop", currency: "USD", amountMinor: 1200, sources: ["csv"], sourceRefs: { csv: "fp" }, version: 1 }));
    aggs.currencies.set(`${USER}|CURRENCY#USD`, 2);
    await svc.merge(USER, "keep", "drop", { keep: 1, drop: 1 });
    const deltas = (writes[0] as Array<{ delta?: { dimension: string; count: number } }>).map((w) => w.delta).filter((d) => d?.dimension === "CURRENCY");
    expect(deltas).toEqual([{ dimension: "CURRENCY", currency: "USD", count: -1 }]);
    const { actual, expected } = currencyInvariant([...txns.items.get(USER)!.values()], aggs, USER);
    expect(actual).toEqual(expected);
  });

});
