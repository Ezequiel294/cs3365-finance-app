import { beforeEach, describe, expect, it } from "vitest";
import { countsAsSpending, flow } from "@shared/money";
import type { Budget, Transaction } from "@shared/types";
import { FixedClock } from "../../src/clock";
import { BudgetAnalyticsService } from "../../src/services/budget-analytics-service";
import { TransactionService } from "../../src/services/transaction-service";
import { FakeAggregates } from "../helpers/fake-aggregates";
import { account, budget, FakeReference, globalCategories } from "../helpers/fake-reference";
import { FakeTransactions, transaction } from "../helpers/fake-transactions";
import { tagsetKey } from "../../src/rollups/slice-key";

const USER = "user-1";
const OTHER = "user-2";
let ref: FakeReference;
let aggs: FakeAggregates;
let analytics: BudgetAnalyticsService;

beforeEach(() => {
  ref = new FakeReference();
  aggs = new FakeAggregates();
  analytics = new BudgetAnalyticsService({ budgets: ref, slices: aggs });
});

const slice = (localDate: string, spentMinor: number, over: { currency?: "CRC" | "USD"; categoryId?: string; tagIds?: string[] } = {}) => ({
  localDate,
  currency: over.currency ?? "CRC",
  ...(over.categoryId ? { categoryId: over.categoryId } : {}),
  tagIds: [...(over.tagIds ?? [])].sort(),
  tagsetKey: tagsetKey(over.tagIds ?? []),
  spentMinor,
  count: 1,
});

describe("BudgetAnalyticsService.progress, monthly (03-S02; research R6)", () => {
  it("sums the matching slices of the current calendar month only", async () => {
    ref.seedBudgets(USER, budget({ id: "uni", name: "University", tagIds: ["uni"], limitMinor: 3000000 }));
    aggs.seedSlice(USER, slice("2026-12-01", 1000000, { tagIds: ["uni"] }));
    aggs.seedSlice(USER, slice("2026-12-31", 400000, { tagIds: ["uni", "hobby"], categoryId: "education" }));
    aggs.seedSlice(USER, slice("2026-11-30", 900000, { tagIds: ["uni"] }));
    aggs.seedSlice(USER, slice("2027-01-01", 900000, { tagIds: ["uni"] }));
    aggs.seedSlice(USER, slice("2026-12-05", 800000, { tagIds: ["hobby"] }));
    const { budgets } = await analytics.progress(USER, "2026-12-10");
    expect(budgets[0]).toMatchObject({ spentMinor: 1400000, limitMinor: 3000000, remainingMinor: 1600000, overByMinor: 0 });
  });

  it("counts uncategorized spending in a budget with no category, in its currency only (S1.6, S1.13)", async () => {
    ref.seedBudgets(USER, budget({ id: "all", currency: "CRC" }));
    aggs.seedSlice(USER, slice("2026-12-02", 500000));
    aggs.seedSlice(USER, slice("2026-12-02", 700000, { categoryId: "groceries", tagIds: ["x"] }));
    aggs.seedSlice(USER, slice("2026-12-02", 4000, { currency: "USD" }));
    const { budgets } = await analytics.progress(USER, "2026-12-02");
    expect(budgets[0].spentMinor).toBe(1200000);
  });

  it("subtracts refunds (negative slices) from spent (S1.8)", async () => {
    ref.seedBudgets(USER, budget({ id: "all" }));
    aggs.seedSlice(USER, slice("2026-12-02", 500000));
    aggs.seedSlice(USER, slice("2026-12-03", -200000, { categoryId: "groceries" }));
    expect((await analytics.progress(USER, "2026-12-03")).budgets[0].spentMinor).toBe(300000);
  });

  it("puts budgets over their limit first and counts onTrack and over (S1.3)", async () => {
    ref.seedBudgets(USER, budget({ id: "a", name: "A", tagIds: ["a"], limitMinor: 1000 }), budget({ id: "b", name: "B", tagIds: ["b"], limitMinor: 1000 }), budget({ id: "c", name: "C", tagIds: ["c"], limitMinor: 1000 }));
    aggs.seedSlice(USER, slice("2026-12-02", 500, { tagIds: ["a"] }));
    aggs.seedSlice(USER, slice("2026-12-02", 1500, { tagIds: ["b"] }));
    aggs.seedSlice(USER, slice("2026-12-02", 1000, { tagIds: ["c"] }));
    const result = await analytics.progress(USER, "2026-12-02");
    expect(result.budgets[0]).toMatchObject({ budget: { id: "b" }, overByMinor: 500, remainingMinor: -500 });
    expect(result.onTrack).toBe(2);
    expect(result.over).toBe(1);
  });

  it("gives no progress entry for a tag no budget targets (S1.2)", async () => {
    aggs.seedSlice(USER, slice("2026-12-02", 800000, { tagIds: ["hobby"] }));
    expect(await analytics.progress(USER, "2026-12-02")).toEqual({ budgets: [], onTrack: 0, over: 0 });
  });

  it("reads Costa Rica's month at 00:30 UTC on 1 December (still 30 November) (FR-023)", async () => {
    ref.seedBudgets(USER, budget({ id: "all" }));
    aggs.seedSlice(USER, slice("2026-11-30", 300000));
    aggs.seedSlice(USER, slice("2026-12-01", 999));
    const today = new FixedClock(new Date("2026-12-01T00:30:00Z")).today();
    expect(today).toBe("2026-11-30");
    expect((await analytics.progress(USER, today)).budgets[0].spentMinor).toBe(300000);
  });

  it("never reads or counts slices under another user's partition (FR-027)", async () => {
    ref.seedBudgets(USER, budget({ id: "all" }));
    aggs.seedSlice(OTHER, slice("2026-12-02", 500000));
    expect((await analytics.progress(USER, "2026-12-02")).budgets[0].spentMinor).toBe(0);
    expect(aggs.queries.every((q) => q.userId === USER)).toBe(true);
  });
});

describe("SC-002 invariant: every budget's spent equals the sum of its matching transactions", () => {
  let txns: FakeTransactions;
  let service: TransactionService;
  const budgets: Budget[] = [
    budget({ id: "all", name: "All CRC" }),
    budget({ id: "usd", name: "All USD", currency: "USD" }),
    budget({ id: "uni", name: "Uni", tagIds: ["uni"] }),
    budget({ id: "groc-uni", name: "Groceries uni", categoryIds: ["groceries"], tagIds: ["uni", "hobby"] }),
    budget({ id: "eat", name: "Eating out", categoryIds: ["eating-out"] }),
  ];

  const expected = (b: Budget, from: string, to: string) =>
    [...(txns.items.get(USER)?.values() ?? [])]
      .filter((t: Transaction) => countsAsSpending(t.kind) && t.currency === b.currency && t.localDate >= from && t.localDate <= to)
      .filter((t) => b.categoryIds.length === 0 || (t.categoryId !== undefined && b.categoryIds.includes(t.categoryId)))
      .filter((t) => b.tagIds.length === 0 || (t.tagIds ?? []).some((x) => b.tagIds.includes(x)))
      .reduce((n, t) => n + (flow(t.kind) === "refund" ? -t.amountMinor : t.amountMinor), 0);

  async function check(label: string) {
    const { budgets: progress } = await analytics.progress(USER, "2026-12-15");
    for (const p of progress) expect(p.spentMinor, `${label}: ${p.budget.id}`).toBe(expected(p.budget, "2026-12-01", "2026-12-31"));
  }

  beforeEach(() => {
    txns = new FakeTransactions();
    ref.seed(USER, account({ id: "acc-1", currency: "CRC" }));
    ref.seedGlobal(...globalCategories());
    ref.seedTags(USER, { id: "uni", name: "University", scope: "user" }, { id: "hobby", name: "Hobby", scope: "user" });
    ref.seedBudgets(USER, ...budgets);
    let n = 0;
    service = new TransactionService({
      reference: ref, catalog: ref, transactions: txns, aggregates: aggs, clock: { now: () => new Date("2026-12-15T18:00:00Z"), today: () => "2026-12-15" }, sleep: async () => {},
      newId: () => `t${++n}`,
      store: { async transactWrite(items: unknown[]) { txns.apply(items); ref.apply(items); aggs.apply(items); } },
    });
  });

  it("holds after create, save, update, merge, delete, fileWaiting, and a budget edit", async () => {
    const a = await service.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 1400000, currency: "CRC", localDate: "2026-12-02", categoryId: "groceries", tagIds: ["uni"] });
    await service.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 4000, currency: "USD", localDate: "2026-12-03", tagIds: ["uni"] });
    await service.create(USER, { accountId: "acc-1", direction: "in", amountMinor: 200000, currency: "CRC", localDate: "2026-12-04" });
    await check("create");
    await service.saveParsed(USER, { accountId: "acc-1", localDate: "2026-12-05", direction: "out", kind: "purchase", currency: "CRC", amountMinor: 800000, merchantRaw: "AUTOMERCADO ESCAZU", source: "csv", sourceRef: "fp-1" });
    await service.saveParsed(USER, { accountId: "acc-1", localDate: "2026-12-06", direction: "in", kind: "refund", currency: "CRC", amountMinor: 100000, merchantRaw: "AUTOMERCADO ESCAZU", source: "csv", sourceRef: "fp-2", categoryId: "groceries", tagIds: ["hobby"] });
    await check("save");
    await service.update(USER, a.id, { categoryId: "eating-out", tagIds: ["hobby"] }, "user");
    await check("update category and tags");
    await service.update(USER, a.id, { kind: "transfer" }, "user");
    await check("update kind to excluded");
    await service.update(USER, a.id, { kind: "purchase" }, "user");
    await check("update kind back");
    txns.seed(USER, transaction({ id: "k", localDate: "2026-12-07", amountMinor: 300000, categoryId: "groceries", tagIds: ["uni"], version: 1 }), transaction({ id: "d", localDate: "2026-12-07", amountMinor: 300000, version: 1 }));
    aggs.apply(aggs.addItems(USER, (await import("../../src/rollups/rollup-planner")).RollupPlanner.plan(undefined, [(await txns.get(USER, "k"))!, (await txns.get(USER, "d"))!])));
    await check("seeded pair");
    await service.merge(USER, "k", "d", { keep: 1, drop: 1 });
    await check("merge");
    const current = (await txns.get(USER, a.id))!;
    await service.delete(USER, a.id, current.version);
    await check("delete");
    const waiting = transaction({ id: "w", localDate: "2026-12-08", amountMinor: 500000, merchantRaw: "SODA LA U", merchantKey: "soda la u", tagIds: [], uncatPK: `USER#${USER}`, uncatSK: "2026-12-08#w" });
    txns.seed(USER, waiting);
    aggs.apply(aggs.addItems(USER, (await import("../../src/rollups/rollup-planner")).RollupPlanner.plan(undefined, waiting)));
    await service.fileWaiting(USER, { merchantKey: "soda la u", categoryId: "eating-out", tagIds: ["uni"], updatedAt: "2026-12-15T18:00:00.000Z" });
    await check("fileWaiting");
    const edited = (await ref.getBudget(USER, "uni"))!;
    await ref.updateBudget(USER, { ...edited, tagIds: ["hobby"], version: 2 }, 1);
    await check("budget edit");
  });
});

describe("BudgetAnalyticsService.progress figures (03-S11; research R6)", () => {
  const one = async (limitMinor: number, spent: number[], today = "2026-12-15", currency: "CRC" | "USD" = "CRC") => {
    ref.budgets.clear();
    aggs.slices.clear();
    ref.seedBudgets(USER, budget({ id: "x", limitMinor, currency }));
    spent.forEach((s, i) => aggs.seedSlice(USER, { ...slice(`2026-11-${String(i + 1).padStart(2, "0")}`.replace("2026-11", today.slice(0, 7)), s), currency }));
    return (await analytics.progress(USER, today)).budgets[0];
  };

  it("reads ₡68,000 of ₡45,000 as 151% and ₡23,000 over (S2.2)", async () => {
    expect(await one(4500000, [6800000])).toMatchObject({ percent: 151, overByMinor: 2300000, remainingMinor: -2300000 });
  });

  it("rounds the percentage half away from zero, with no bound either way", async () => {
    expect((await one(200, [1])).percent).toBe(1); // 0.5% → 1
    expect((await one(200, [-1])).percent).toBe(-1); // -0.5% → -1
    expect((await one(1000, [-300])).percent).toBe(-30); // refunds exceed purchases
    expect((await one(100, [1000])).percent).toBe(1000);
  });

  it("reads 0% with nothing spent and 100% at the limit with nothing left (S2.6)", async () => {
    expect(await one(30000, [])).toMatchObject({ percent: 0, spentMinor: 0, remainingMinor: 30000 });
    expect(await one(30000, [30000])).toMatchObject({ percent: 100, remainingMinor: 0, overByMinor: 0 });
  });

  it("gives the period, days left, and expectedMinor = round(limit × elapsed ÷ days)", async () => {
    expect(await one(31000, [], "2026-12-10")).toMatchObject({ periodStart: "2026-12-01", periodEnd: "2026-12-31", daysLeft: 21, expectedMinor: 10000 });
    expect((await one(1000, [], "2026-12-01")).expectedMinor).toBe(32); // 1000 × 1 ÷ 31 = 32.26
  });

  it("is on pace within 5% of the limit, else ahead or under: $300 on day 15 of 30 (S2.4, FR-015)", async () => {
    const at = (s: number) => one(30000, [s], "2026-11-15", "USD");
    expect(await at(15000)).toMatchObject({ expectedMinor: 15000, pace: "on", paceByMinor: 0 });
    expect(await at(16000)).toMatchObject({ pace: "on", paceByMinor: 1000 });
    expect(await at(16500)).toMatchObject({ pace: "on", paceByMinor: 1500 });
    expect(await at(17000)).toMatchObject({ pace: "ahead", paceByMinor: 2000 });
    expect(await at(13000)).toMatchObject({ pace: "under", paceByMinor: 2000 });
  });

  it("orders budgets by percent, highest first", async () => {
    ref.seedBudgets(USER, budget({ id: "a", name: "A", tagIds: ["a"], limitMinor: 1000 }), budget({ id: "b", name: "B", tagIds: ["b"], limitMinor: 1000 }), budget({ id: "c", name: "C", tagIds: ["c"], limitMinor: 1000 }));
    aggs.seedSlice(USER, slice("2026-12-02", 500, { tagIds: ["a"] }));
    aggs.seedSlice(USER, slice("2026-12-02", 1500, { tagIds: ["b"] }));
    aggs.seedSlice(USER, slice("2026-12-02", 900, { tagIds: ["c"] }));
    expect((await analytics.progress(USER, "2026-12-02")).budgets.map((p) => [p.budget.id, p.percent])).toEqual([["b", 150], ["c", 90], ["a", 50]]);
  });

  it("uses a new limit set partway through the period at the next read (spec Edge Cases)", async () => {
    await one(30000, [15000], "2026-11-15", "USD");
    const b = (await ref.getBudget(USER, "x"))!;
    await ref.updateBudget(USER, { ...b, limitMinor: 20000, version: 2 }, 1);
    expect((await analytics.progress(USER, "2026-11-15")).budgets[0]).toMatchObject({ limitMinor: 20000, percent: 75, remainingMinor: 5000, overByMinor: 0, expectedMinor: 10000 });
  });
});

describe("BudgetAnalyticsService.progress across periods (03-S10; research R5, R6)", () => {
  // Wednesday 2 December 2026.
  const TODAY = "2026-12-02";
  beforeEach(() => {
    analytics = new BudgetAnalyticsService({ budgets: ref, slices: aggs, settings: ref });
    ref.seedBudgets(
      USER,
      budget({ id: "groc", name: "Groceries", period: "WEEKLY", categoryIds: ["groceries"], limitMinor: 5000000 }),
      budget({ id: "all", name: "All monthly", limitMinor: 50000000 }),
      budget({ id: "q", name: "Quarter", period: "QUARTERLY", limitMinor: 90000000 }),
      budget({ id: "cloth", name: "Clothing", period: "YEARLY", categoryIds: ["clothing"], limitMinor: 30000000 }),
      budget({ id: "trip", name: "Trip", period: "CUSTOM", startDate: "2026-08-01", endDate: "2026-12-15", limitMinor: 10000000 } as never),
    );
    aggs.seedSlice(USER, slice("2026-11-29", 100000, { categoryId: "groceries" })); // Sunday before the Monday week
    aggs.seedSlice(USER, slice("2026-11-30", 200000, { categoryId: "groceries" })); // Monday
    aggs.seedSlice(USER, slice("2026-12-02", 400000, { categoryId: "groceries" }));
    aggs.seedSlice(USER, slice("2026-10-05", 1000000, { categoryId: "clothing" }));
    aggs.seedSlice(USER, slice("2026-03-05", 700000, { categoryId: "clothing" }));
  });
  const spent = async (weekStartToday = TODAY) => Object.fromEntries((await analytics.progress(USER, weekStartToday)).budgets.map((p) => [p.budget.id, p.spentMinor]));

  it("counts weekly, monthly, quarterly, yearly, and custom budgets over the same slices (S3.3, FR-018)", async () => {
    expect(await spent()).toEqual({ groc: 600000, all: 400000, q: 1700000, cloth: 1700000 + 0, trip: 1700000 });
    const r = (await analytics.progress(USER, TODAY)).budgets.find((p) => p.budget.id === "groc")!;
    expect([r.periodStart, r.periodEnd]).toEqual(["2026-11-30", "2026-12-06"]);
  });

  it("a Groceries purchase counts in Groceries and in all spending but not in Clothing", async () => {
    const before = await spent();
    aggs.seedSlice(USER, slice("2026-12-02", 50000, { categoryId: "groceries", tagIds: ["x"] }));
    const after = await spent();
    expect(after.groc - before.groc).toBe(50000);
    expect(after.all - before.all).toBe(50000);
    expect(after.cloth).toBe(before.cloth);
  });

  it("recounts a budget changed from monthly to weekly at the next read (S3.2, FR-021)", async () => {
    const b = (await ref.getBudget(USER, "all"))!;
    await ref.updateBudget(USER, { ...b, period: "WEEKLY" as never, version: 2 }, 1);
    expect((await spent()).all).toBe(1700000 - 1000000 - 700000 + 600000);
  });

  it("a new week start changes every weekly budget's period and no other's (S3.5)", async () => {
    const before = await spent();
    await ref.putSettings(USER, { weekStart: "SUNDAY", combinedCurrency: "CRC" });
    const after = await spent();
    expect(after.groc).toBe(700000);
    expect({ ...after, groc: 0 }).toEqual({ ...before, groc: 0 });
    const g = (await analytics.progress(USER, TODAY)).budgets.find((p) => p.budget.id === "groc")!;
    expect([g.periodStart, g.periodEnd]).toEqual(["2026-11-29", "2026-12-05"]);
  });

  it("lists an ended range after every running budget even when over, and leaves it out of the header (Clarification 2, S3.8)", async () => {
    ref.seedBudgets(USER, budget({ id: "old", name: "Summer", period: "CUSTOM", startDate: "2026-06-01", endDate: "2026-07-31", limitMinor: 100 } as never));
    aggs.seedSlice(USER, slice("2026-06-10", 5000));
    const r = await analytics.progress(USER, TODAY);
    expect(r.budgets.at(-1)).toMatchObject({ budget: { id: "old" }, state: "ended", spentMinor: 5000, overByMinor: 4900, daysLeft: 0 });
    expect(r.onTrack + r.over).toBe(r.budgets.length - 1);
  });

  it("counts an upcoming range as on track (S3.8)", async () => {
    ref.budgets.clear();
    ref.seedBudgets(USER, budget({ id: "next", name: "Next year", period: "CUSTOM", startDate: "2027-01-01", endDate: "2027-01-31" } as never));
    const r = await analytics.progress(USER, TODAY);
    expect(r.budgets[0]).toMatchObject({ state: "upcoming", spentMinor: 0, expectedMinor: 0 });
    expect([r.onTrack, r.over]).toEqual([1, 0]);
  });
});
