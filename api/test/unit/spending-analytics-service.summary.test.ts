import { beforeEach, describe, expect, it } from "vitest";
import { SpendingAnalyticsService } from "../../src/services/spending-analytics-service";
import { FakeAggregates } from "../helpers/fake-aggregates";
import { account, FakeReference } from "../helpers/fake-reference";
import { FakeTransactions, transaction } from "../helpers/fake-transactions";

// 004 T010: the range shape of the spending route (research R5; contracts/api.md "Types").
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
  service = new SpendingAnalyticsService({ aggregates: aggs, transactions: txns, reference: ref });
});

const total = (month: string, currency: "CRC" | "USD", incomeMinor: number, expenseMinor: number, count: number) => ({ month, dimension: "TOTAL" as const, currency, incomeMinor, expenseMinor, count });

describe("SpendingAnalyticsService.summary (004 research R5)", () => {
  it("returns one MonthTotal per month and currency, zero-filled and oldest first", async () => {
    aggs.seedMonth(USER, total("2026-11", "CRC", 25000000, 18000000, 9));
    aggs.seedMonth(USER, total("2026-12", "USD", 0, 4000, 1));
    txns.seed(USER, transaction({ id: "a", localDate: "2026-11-02" }));
    const s = await service.summary(USER, "2026-10", "2026-12");
    expect(s.months).toEqual([
      { month: "2026-10", currency: "CRC", incomeMinor: 0, expenseMinor: 0, count: 0 },
      { month: "2026-10", currency: "USD", incomeMinor: 0, expenseMinor: 0, count: 0 },
      { month: "2026-11", currency: "CRC", incomeMinor: 25000000, expenseMinor: 18000000, count: 9 },
      { month: "2026-11", currency: "USD", incomeMinor: 0, expenseMinor: 0, count: 0 },
      { month: "2026-12", currency: "CRC", incomeMinor: 0, expenseMinor: 0, count: 0 },
      { month: "2026-12", currency: "USD", incomeMinor: 0, expenseMinor: 4000, count: 1 },
    ]);
    expect(s.latestEarlierMonth).toBeNull();
  });

  it("gives firstMonth from the earliest transaction, a transfer-only month included, and null with none (Clarification 2)", async () => {
    txns.seed(USER, transaction({ id: "t", localDate: "2026-03-15", kind: "transfer" }), transaction({ id: "p", localDate: "2026-06-01" }));
    expect((await service.summary(USER, "2026-01", "2026-12")).firstMonth).toBe("2026-03");
    expect((await new SpendingAnalyticsService({ aggregates: aggs, transactions: new FakeTransactions(), reference: ref }).summary(USER, "2026-01", "2026-12")).firstMonth).toBeNull();
  });

  it("lists the currencies of the user's accounts", async () => {
    ref.seed(USER, account({ id: "a1", currency: "CRC" }), account({ id: "a2", currency: "USD" }), account({ id: "a3", currency: "CRC" }));
    expect((await service.summary(USER, "2026-12", "2026-12")).accountCurrencies.sort()).toEqual(["CRC", "USD"]);
  });

  it("looks up latestEarlierMonth only when no month of the range has data", async () => {
    aggs.seedMonth(USER, total("2025-06", "CRC", 0, 5000, 1));
    aggs.seedMonth(USER, total("2025-09", "CRC", 0, 0, 0));
    const empty = await service.summary(USER, "2026-01", "2026-12");
    expect(empty.latestEarlierMonth).toBe("2025-06");
    aggs.seedMonth(USER, total("2026-04", "USD", 100, 0, 1));
    aggs.reads.length = 0;
    const full = await service.summary(USER, "2026-01", "2026-12");
    expect(full.latestEarlierMonth).toBeNull();
    expect(aggs.reads.map((r) => r.op)).not.toContain("latestMonthBefore");
  });

  it("gives latestEarlierMonth null when no earlier month has data", async () => {
    expect((await service.summary(USER, "2026-01", "2026-12")).latestEarlierMonth).toBeNull();
  });

  it("never reads another user's items (FR-030)", async () => {
    aggs.seedMonth(OTHER, total("2026-12", "CRC", 1, 1, 1));
    txns.seed(OTHER, transaction({ id: "x", localDate: "2020-01-01" }));
    ref.seed(OTHER, account({ id: "o", currency: "USD" }));
    const s = await service.summary(USER, "2026-12", "2026-12");
    expect(s.months.every((m) => m.count === 0)).toBe(true);
    expect(s.firstMonth).toBeNull();
    expect(s.accountCurrencies).toEqual([]);
    expect(aggs.reads.every((r) => r.userId === USER)).toBe(true);
  });
});
