import { beforeEach, describe, expect, it } from "vitest";
import type { Transaction } from "@shared/types";
import { RollupPlanner } from "../../src/rollups/rollup-planner";
import { SpendingAnalyticsService } from "../../src/services/spending-analytics-service";
import { FakeAggregates } from "../helpers/fake-aggregates";
import { budget, FakeReference, globalCategories } from "../helpers/fake-reference";
import { FakeTransactions, transaction } from "../helpers/fake-transactions";

// 004 T041: the tag breakdown and its limits (research R6; FR-013 to FR-015, FR-030).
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
  ref.seedTags(USER, { id: "uni", name: "University", scope: "user" }, { id: "hobby", name: "Hobby", scope: "user" });
  service = new SpendingAnalyticsService({ aggregates: aggs, transactions: txns, reference: ref });
});

function record(userId: string, ...ts: Transaction[]) {
  txns.seed(userId, ...ts);
  aggs.apply(aggs.addItems(userId, RollupPlanner.plan(undefined, ts)));
}
const t = (id: string, over: Partial<Transaction>) => transaction({ id, localDate: "2026-10-10", currency: "USD", tagIds: [], ...over });
const uniBudget = (over: Partial<Parameters<typeof budget>[0]> = {}) => budget({ id: "b-uni", name: "University", currency: "USD", limitMinor: 30000, period: "MONTHLY", categoryIds: [], tagIds: ["uni"], ...over });

describe("SpendingAnalyticsService.byTag (004 research R6)", () => {
  it("returns one row per tag in the currency, a two-tag purchase in both, and untaggedMinor (S3.2)", async () => {
    record(USER,
      t("a", { amountMinor: 20000, tagIds: ["uni"] }),
      t("b", { amountMinor: 8600, tagIds: ["uni", "hobby"] }),
      t("c", { amountMinor: 4000 }),
      t("d", { amountMinor: 99900, currency: "CRC", tagIds: ["uni"] }),
    );
    const b = await service.byTag(USER, "2026-10", "USD");
    expect(b).toMatchObject({ month: "2026-10", currency: "USD", untaggedMinor: 4000 });
    expect(b.rows.sort((x, y) => x.tagId.localeCompare(y.tagId))).toEqual([
      { tagId: "hobby", name: "Hobby", expenseMinor: 8600 },
      { tagId: "uni", name: "University", expenseMinor: 28600 },
    ]);
  });

  it("gives the limit of exactly one monthly budget in the same currency on that tag alone (S3.4)", async () => {
    record(USER, t("a", { amountMinor: 28600, tagIds: ["uni"] }), t("h", { amountMinor: 100, tagIds: ["hobby"] }));
    ref.seedBudgets(USER, uniBudget());
    const b = await service.byTag(USER, "2026-10", "USD");
    expect(b.rows.find((r) => r.tagId === "uni")).toEqual({ tagId: "uni", name: "University", expenseMinor: 28600, limitMinor: 30000, budgetName: "University" });
    expect(b.rows.find((r) => r.tagId === "hobby")).toEqual({ tagId: "hobby", name: "Hobby", expenseMinor: 100 });
  });

  it.each([
    ["a weekly budget", { period: "WEEKLY" as const }],
    ["a multi-tag budget", { tagIds: ["uni", "hobby"] }],
    ["a category-and-tag budget", { categoryIds: ["education"] }],
    ["an other-currency budget", { currency: "CRC" as const }],
  ])("gives no limit for %s (spec Edge Cases)", async (_label, over) => {
    record(USER, t("a", { amountMinor: 28600, tagIds: ["uni"] }));
    ref.seedBudgets(USER, uniBudget(over));
    const row = (await service.byTag(USER, "2026-10", "USD")).rows[0];
    expect(row.limitMinor).toBeUndefined();
    expect(row.budgetName).toBeUndefined();
  });

  it("gives no limit when two budgets qualify (spec Edge Cases)", async () => {
    record(USER, t("a", { amountMinor: 28600, tagIds: ["uni"] }));
    ref.seedBudgets(USER, uniBudget(), uniBudget({ id: "b-2", name: "Uni again" }));
    expect((await service.byTag(USER, "2026-10", "USD")).rows[0].limitMinor).toBeUndefined();
  });

  it("never reads, counts, or takes a limit from another user's items or budgets (FR-030)", async () => {
    record(OTHER, t("x", { amountMinor: 5000, tagIds: ["uni"] }), t("y", { amountMinor: 7000 }));
    ref.seedBudgets(OTHER, uniBudget());
    record(USER, t("a", { amountMinor: 100, tagIds: ["uni"] }));
    aggs.reads.length = 0;
    const b = await service.byTag(USER, "2026-10", "USD");
    expect(b.rows).toEqual([{ tagId: "uni", name: "University", expenseMinor: 100 }]);
    expect(b.untaggedMinor).toBe(0);
    expect(aggs.reads.every((r) => r.userId === USER)).toBe(true);
  });
});
