import { beforeEach, describe, expect, it } from "vitest";
import type { Transaction } from "@shared/types";
import { RollupPlanner } from "../../src/rollups/rollup-planner";
import { SpendingAnalyticsService } from "../../src/services/spending-analytics-service";
import { TransactionService } from "../../src/services/transaction-service";
import { FakeAggregates } from "../helpers/fake-aggregates";
import { account, FakeReference, globalCategories } from "../helpers/fake-reference";
import { FakeTransactions, transaction } from "../helpers/fake-transactions";

// 004 T028: the category breakdown (research R2, R4; FR-008 to FR-012, FR-030).
const USER = "user-1";
const OTHER = "user-2";
let aggs: FakeAggregates;
let txns: FakeTransactions;
let ref: FakeReference;
let service: SpendingAnalyticsService;

beforeEach(() => {
  aggs = new FakeAggregates();
  txns = new FakeTransactions();
  ref = new FakeReference();
  ref.seedGlobal(...globalCategories());
  ref.seedCategories(USER, { id: "own-cat", name: "Hobby cooking", scope: "user" });
  service = new SpendingAnalyticsService({ aggregates: aggs, transactions: txns, reference: ref });
});

/** Records transactions the way the write path does: their rollup deltas, applied. */
function record(userId: string, ...ts: Transaction[]) {
  txns.seed(userId, ...ts);
  aggs.apply(aggs.addItems(userId, RollupPlanner.plan(undefined, ts)));
}

const t = (id: string, over: Partial<Transaction>) => transaction({ id, localDate: "2026-10-10", currency: "CRC", tagIds: [], ...over });

describe("SpendingAnalyticsService.byCategory (004 research R4)", () => {
  it("returns one row per category with spending in that currency, named, and the uncategorized row as total minus categories (S2.2)", async () => {
    record(USER,
      t("a", { amountMinor: 6120000, categoryId: "eating-out" }),
      t("b", { amountMinor: 4000000, categoryId: "groceries" }),
      t("c", { amountMinor: 1800000, categoryId: "transport" }),
      t("d", { amountMinor: 1080000, categoryId: "other" }),
      t("e", { amountMinor: 5000000 }),
      t("f", { amountMinor: 900, currency: "USD", categoryId: "groceries" }),
      t("g", { amountMinor: 30000000, direction: "in", kind: "income", categoryId: "income-interest" }),
    );
    const b = await service.byCategory(USER, "2026-10", "CRC");
    expect(b).toMatchObject({ month: "2026-10", currency: "CRC", spentMinor: 18000000 });
    const byId = Object.fromEntries(b.rows.map((r) => [String(r.categoryId), r]));
    expect(Object.keys(byId).sort()).toEqual(["eating-out", "groceries", "null", "other", "transport"]);
    expect(byId["eating-out"]).toEqual({ categoryId: "eating-out", name: "Eating out", expenseMinor: 6120000, shareBps: 3400 });
    expect(byId["null"]).toEqual({ categoryId: null, name: "Uncategorized", expenseMinor: 5000000, shareBps: 2778 });
    expect(byId["groceries"].shareBps).toBe(2222);
    // Income is in no row (S2.7).
    expect(b.rows.find((r) => r.categoryId === "income-interest")).toBeUndefined();
  });

  it("rounds shareBps half away from zero and leaves it out when spent ≤ 0", async () => {
    record(USER, t("a", { amountMinor: 1, categoryId: "groceries" }), t("b", { amountMinor: 7, categoryId: "transport" }));
    const b = await service.byCategory(USER, "2026-10", "CRC");
    // 1 × 10000 ÷ 8 = 1250; 7 × 10000 ÷ 8 = 8750.
    expect(b.rows.map((r) => r.shareBps).sort()).toEqual([1250, 8750]);
    record(USER, t("r", { amountMinor: 50, direction: "in", kind: "refund", categoryId: "groceries" }));
    const neg = await service.byCategory(USER, "2026-10", "CRC");
    expect(neg.spentMinor).toBe(-42);
    expect(neg.rows.every((r) => r.shareBps === undefined)).toBe(true);
  });

  it("lets a refund reduce its category (S2.7) and names the user's own category", async () => {
    record(USER, t("a", { amountMinor: 500000, categoryId: "own-cat" }), t("r", { amountMinor: 100000, direction: "in", kind: "refund", categoryId: "own-cat" }));
    const b = await service.byCategory(USER, "2026-10", "CRC");
    expect(b.rows).toEqual([{ categoryId: "own-cat", name: "Hobby cooking", expenseMinor: 400000, shareBps: 10000 }]);
  });

  it("never reads or counts another user's CAT and TOTAL items (FR-030)", async () => {
    record(OTHER, t("x", { amountMinor: 999, categoryId: "groceries" }), t("y", { amountMinor: 1000 }));
    record(USER, t("a", { amountMinor: 500, categoryId: "groceries" }));
    aggs.reads.length = 0;
    const b = await service.byCategory(USER, "2026-10", "CRC");
    expect(b.spentMinor).toBe(500);
    expect(b.rows).toHaveLength(1);
    expect(aggs.reads.every((r) => r.userId === USER)).toBe(true);
  });

  it("SC-003: after every write the rows add up to Spent, which equals the month's spending (S2.6, FR-012)", async () => {
    ref.seed(USER, account({ id: "acc-1" }));
    ref.seedTags(USER, { id: "uni", name: "University", scope: "user" });
    const store = { async transactWrite(i: unknown[]) { txns.apply(i); ref.apply(i); aggs.apply(i); } };
    let n = 0;
    const writer = new TransactionService({ reference: ref, catalog: ref, transactions: txns, aggregates: aggs, store, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" }, newId: () => `w${++n}`, sleep: async () => {} });
    const check = async () => {
      const b = await service.byCategory(USER, "2026-10", "CRC");
      const spending = [...txns.items.get(USER)!.values()].filter((x) => x.localDate.startsWith("2026-10") && x.currency === "CRC").reduce((s, x) => s + (x.kind === "refund" ? -x.amountMinor : ["purchase", "sinpe_sent", "payment_sent"].includes(x.kind) ? x.amountMinor : 0), 0);
      expect(b.spentMinor).toBe(spending);
      expect(b.rows.reduce((s, r) => s + r.expenseMinor, 0)).toBe(b.spentMinor);
    };
    const a = await writer.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 300000, currency: "CRC", localDate: "2026-10-05", categoryId: "groceries" });
    await check();
    const b = await writer.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 120000, currency: "CRC", localDate: "2026-10-06" });
    await check();
    await writer.update(USER, b.id, { categoryId: "transport", tagIds: ["uni"] }, "user");
    await check();
    await writer.update(USER, a.id, { categoryId: "eating-out" }, "user");
    await check();
    await writer.update(USER, b.id, { kind: "transfer" }, "user");
    await check();
    const c = await writer.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 300000, currency: "CRC", localDate: "2026-10-05" });
    await writer.merge(USER, a.id, c.id, { keep: (await txns.get(USER, a.id))!.version, drop: 1 });
    await check();
    await writer.delete(USER, a.id, (await txns.get(USER, a.id))!.version);
    await check();
  });
});
