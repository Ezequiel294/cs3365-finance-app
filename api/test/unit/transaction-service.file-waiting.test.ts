import { beforeEach, describe, expect, it } from "vitest";
import type { Rule, Transaction } from "@shared/types";
import { TransactionService } from "../../src/services/transaction-service";
import { cancelled, FakeAggregates } from "../helpers/fake-aggregates";
import { account, FakeReference } from "../helpers/fake-reference";
import { FakeTransactions, transaction } from "../helpers/fake-transactions";

const USER = "user-1";
let ref: FakeReference;
let txns: FakeTransactions;
let aggs: FakeAggregates;
let writes: unknown[][];
let failures: Error[];
let service: TransactionService;

beforeEach(() => {
  ref = new FakeReference();
  ref.seed(USER, account({ id: "acc-1" }));
  txns = new FakeTransactions();
  aggs = new FakeAggregates();
  writes = [];
  failures = [];
  service = new TransactionService({
    reference: ref, catalog: ref, transactions: txns, aggregates: aggs, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" }, sleep: async () => {},
    store: { async transactWrite(items: unknown[]) { const f = failures.shift(); if (f) throw f; writes.push(items); txns.apply(items); aggs.apply(items); } },
  });
});

function waiting(id: string, over: Partial<Transaction> = {}): Transaction {
  const t = transaction({ id, localDate: "2026-11-10", merchantRaw: "AUTOMERCADO ESCAZU 042", merchantKey: "automercado escazu", sources: ["csv"], tagIds: [], ...over });
  if (!t.categoryId && t.kind !== "transfer" && t.kind !== "card_payment") Object.assign(t, { uncatPK: `USER#${USER}`, uncatSK: `${t.localDate}#${id}` });
  return t;
}

const rule = (over: Partial<Rule> = {}): Rule => ({ merchantKey: "automercado escazu", categoryId: "groceries", tagIds: ["uni"], updatedAt: "2026-12-01T18:00:00.000Z", ...over });

describe("TransactionService.fileWaiting (research R6, FR-018)", () => {
  it("files every waiting transaction of the merchant with categorizedBy rule and counts them (S4.9)", async () => {
    txns.seed(USER, waiting("a"), waiting("b", { merchantRaw: "Automercado  Escazu 17" }), waiting("c"), waiting("d"), waiting("other", { merchantRaw: "AUTOMERCADO CURRIDABAT 11", merchantKey: "automercado curridabat" }));
    const filed = await service.fileWaiting(USER, rule());
    expect(filed).toBe(4);
    for (const id of ["a", "b", "c", "d"]) {
      const t = (await txns.get(USER, id))!;
      expect(t).toMatchObject({ categoryId: "groceries", categorizedBy: "rule", tagIds: ["uni"] });
      expect(t.uncatPK).toBeUndefined();
    }
    expect((await txns.get(USER, "other"))!.categoryId).toBeUndefined();
    expect(aggs.get(USER, "2026-11", "CAT", "groceries", "CRC")).toEqual({ expenseMinor: 2000000, incomeMinor: 0, count: 4 });
  });

  it("computes merchantKey from merchantRaw for transactions saved before 002", async () => {
    txns.seed(USER, waiting("old", { merchantKey: undefined, merchantRaw: "AUTOMERCADO ESCAZU 99" }));
    expect(await service.fileWaiting(USER, rule())).toBe(1);
    expect((await txns.get(USER, "old"))!.merchantKey).toBe("automercado escazu");
  });

  it("never reads or changes a transaction that already has a category (S4.7)", async () => {
    txns.seed(USER, waiting("filed", { categoryId: "eating-out", categorizedBy: "user", userSetFields: ["categoryId"] }));
    expect(await service.fileWaiting(USER, rule())).toBe(0);
    expect((await txns.get(USER, "filed"))!.categoryId).toBe("eating-out");
    expect(writes).toHaveLength(0);
  });

  it("keeps tags the user set by hand", async () => {
    txns.seed(USER, waiting("t", { tagIds: ["mine"], userSetFields: ["tagIds"] }));
    await service.fileWaiting(USER, rule());
    expect((await txns.get(USER, "t"))!.tagIds).toEqual(["mine"]);
  });

  it("a type-only rule changes the kind only of non-manual, not hand-set kinds, and counts those no longer counted (research R6)", async () => {
    txns.seed(USER, waiting("csv"), waiting("manual", { sources: ["manual"] }), waiting("hand", { userSetFields: ["kind"] }));
    const filed = await service.fileWaiting(USER, rule({ categoryId: undefined, tagIds: [], kind: "transfer" }));
    expect(filed).toBe(1);
    expect((await txns.get(USER, "csv"))!).toMatchObject({ kind: "transfer" });
    expect((await txns.get(USER, "csv"))!.uncatPK).toBeUndefined();
    expect((await txns.get(USER, "manual"))!.kind).toBe("purchase");
    expect((await txns.get(USER, "hand"))!.kind).toBe("purchase");
  });

  it("a type-only rule with a counted kind changes it but files none", async () => {
    txns.seed(USER, waiting("x"));
    expect(await service.fileWaiting(USER, rule({ categoryId: undefined, tagIds: [], kind: "sinpe_sent" }))).toBe(0);
    expect((await txns.get(USER, "x"))!).toMatchObject({ kind: "sinpe_sent", uncatPK: `USER#${USER}` });
  });

  it("keeps every chunk at or under 100 items with a 20-tag rule across months and currencies", async () => {
    const tags = Array.from({ length: 20 }, (_, i) => `t${i}`);
    const many: Transaction[] = [];
    for (let i = 0; i < 30; i++) many.push(waiting(`m${i}`, { localDate: `2026-${String((i % 6) + 1).padStart(2, "0")}-10`, currency: i % 2 ? "USD" : "CRC" }));
    txns.seed(USER, ...many);
    expect(await service.fileWaiting(USER, rule({ tagIds: tags }))).toBe(30);
    expect(writes.length).toBeGreaterThan(1);
    for (const w of writes) expect(w.length).toBeLessThanOrEqual(100);
    expect(aggs.get(USER, "2026-01", "TAG", "t19", "CRC").count).toBe(5);
  });

  it("retries a failed chunk once from a fresh read", async () => {
    txns.seed(USER, waiting("a"), waiting("b"));
    failures.push(cancelled("ConditionalCheckFailed"));
    expect(await service.fileWaiting(USER, rule())).toBe(2);
    expect((await txns.get(USER, "a"))!.categoryId).toBe("groceries");
  });

  it("keeps amount and currency (FR-026)", async () => {
    txns.seed(USER, waiting("u", { currency: "USD", amountMinor: 2740 }));
    await service.fileWaiting(USER, rule());
    expect((await txns.get(USER, "u"))!).toMatchObject({ currency: "USD", amountMinor: 2740 });
  });
});

// 003 T010: fileWaiting chunks count slice keys towards their 100 items (research R3).
describe("TransactionService.fileWaiting with spending slices (003 research R3)", () => {
  it("keeps every chunk within 100 items counting the slice keys, and moves every slice", async () => {
    const { RollupPlanner } = await import("../../src/rollups/rollup-planner");
    const many = Array.from({ length: 60 }, (_, i) => waiting(`w${String(i).padStart(2, "0")}`, { localDate: `2026-11-${String((i % 30) + 1).padStart(2, "0")}`, amountMinor: 1000 + i }));
    txns.seed(USER, ...many);
    for (const t of many) aggs.apply(aggs.addItems(USER, RollupPlanner.plan(undefined, t)));
    const filed = await service.fileWaiting(USER, rule({ tagIds: ["uni"] }));
    expect(filed).toBe(60);
    expect(writes.length).toBeGreaterThan(1);
    for (const w of writes) expect(w.length).toBeLessThanOrEqual(100);
    const held = [...aggs.slices.values()].filter((s) => s.spentMinor !== 0);
    expect(held.every((s) => s.categoryId === "groceries" && s.tagIds.join() === "uni")).toBe(true);
    expect(held.reduce((n, s) => n + s.spentMinor, 0)).toBe(many.reduce((n, t) => n + t.amountMinor, 0));
  });
});

// 004 T009: fileWaiting chunks count the month keys towards their 100 items (research R3, SC-003).
import { RollupPlanner } from "../../src/rollups/rollup-planner";
import { monthInvariant } from "../helpers/month-invariant";

describe("TransactionService.fileWaiting with month totals (004 research R3)", () => {
  it("keeps every chunk within 100 items, writes no TOTAL delta for a filing, and keeps every TOTAL equal", async () => {
    ref.seedGlobal(...(await import("../helpers/fake-reference")).globalCategories());
    ref.seedTags(USER, { id: "uni", name: "University", scope: "user" });
    const many = Array.from({ length: 60 }, (_, i) => waiting(`m${String(i).padStart(2, "0")}`, { localDate: `2026-${i % 2 ? "11" : "10"}-${String((i % 28) + 1).padStart(2, "0")}`, currency: i % 3 ? "CRC" : "USD", amountMinor: 1000 + i }));
    txns.seed(USER, ...many);
    aggs.apply(aggs.addItems(USER, RollupPlanner.plan(undefined, many)));
    const before = monthInvariant([...txns.items.get(USER)!.values()], aggs, USER);
    expect(before.actual).toEqual(before.expected);
    await service.fileWaiting(USER, rule());
    for (const w of writes) {
      expect(w.length).toBeLessThanOrEqual(100);
      expect((w as Array<{ delta?: { dimension: string } }>).some((i) => i.delta?.dimension === "TOTAL")).toBe(false);
    }
    const { actual, expected } = monthInvariant([...txns.items.get(USER)!.values()], aggs, USER);
    expect(actual).toEqual(expected);
    expect(Object.keys(actual).length).toBe(4);
    // 004 T040: the rule's tag moves every filed transaction out of its UNTAGGED item.
    const untagged = monthInvariant([...txns.items.get(USER)!.values()], aggs, USER, "UNTAGGED");
    expect(untagged.actual).toEqual(untagged.expected);
  });
});
