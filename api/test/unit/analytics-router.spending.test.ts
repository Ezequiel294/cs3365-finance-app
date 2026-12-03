import { describe, expect, it } from "vitest";
import { createApp } from "../../src/handlers/api";
import { AppLogger } from "../../src/logger";
import { SpendingAnalyticsService } from "../../src/services/spending-analytics-service";
import { httpEvent, lambdaContext, parseBody } from "../helpers/events";
import { FakeAggregates } from "../helpers/fake-aggregates";
import { FakeReference } from "../helpers/fake-reference";
import { FakeTransactions, transaction } from "../helpers/fake-transactions";
import { TestFactory } from "../helpers/test-factory";

// 004 T011: GET /api/analytics/spending, range shape (contracts/api.md "Spending").
const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });

export async function callSpending(query: Record<string, string>, deps: { aggs?: FakeAggregates; ref?: FakeReference; txns?: FakeTransactions } = {}, sub?: string | null) {
  const service = new SpendingAnalyticsService({ aggregates: deps.aggs ?? new FakeAggregates(), transactions: deps.txns ?? new FakeTransactions(), reference: deps.ref ?? new FakeReference() });
  const app = createApp(new TestFactory({ spendingAnalyticsService: service }), silent);
  const result = await app.resolve(httpEvent({ path: "/api/analytics/spending", query, ...(sub !== undefined ? { sub } : {}) }), lambdaContext);
  return { status: result.statusCode, body: parseBody(result) as any };
}

describe("GET /api/analytics/spending?from&to (contracts/api.md 'Spending')", () => {
  it("200 SpendingSummary for the caller", async () => {
    const aggs = new FakeAggregates();
    aggs.seedMonth("user-1", { month: "2026-12", dimension: "TOTAL", currency: "CRC", incomeMinor: 10, expenseMinor: 5, count: 2 });
    const txns = new FakeTransactions();
    txns.seed("user-1", transaction({ id: "a", localDate: "2026-12-01" }));
    const { status, body } = await callSpending({ from: "2026-01", to: "2026-12" }, { aggs, txns });
    expect(status).toBe(200);
    expect(body.months).toHaveLength(24);
    expect(body.months[23]).toEqual({ month: "2026-12", currency: "USD", incomeMinor: 0, expenseMinor: 0, count: 0 });
    expect(body.months[22]).toEqual({ month: "2026-12", currency: "CRC", incomeMinor: 10, expenseMinor: 5, count: 2 });
    expect(body).toMatchObject({ firstMonth: "2026-12", accountCurrencies: [], latestEarlierMonth: null });
  });

  it("400 fields.from and fields.to for a bad format, from after to, or more than 12 months", async () => {
    const bad = await callSpending({ from: "2026-1", to: "2026-13" });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.fields ?? {})).toEqual(expect.arrayContaining(["from", "to"]));
    const order = await callSpending({ from: "2026-12", to: "2026-01" });
    expect(order.status).toBe(400);
    expect(order.body.fields).toHaveProperty("to");
    const long = await callSpending({ from: "2025-12", to: "2026-12" });
    expect(long.status).toBe(400);
    expect(long.body.fields).toHaveProperty("from");
  });

  it("400 for a query that mixes the two shapes or has neither", async () => {
    expect((await callSpending({ from: "2026-01", to: "2026-12", month: "2026-12" })).status).toBe(400);
    expect((await callSpending({})).status).toBe(400);
  });

  it("401 without a signed-in user", async () => {
    expect((await callSpending({ from: "2026-01", to: "2026-12" }, {}, null)).status).toBe(401);
  });
});

// 004 T029: the month shape with groupBy=category.
describe("GET /api/analytics/spending?month&currency&groupBy=category", () => {
  it("200 CategoryBreakdown with the uncategorized row", async () => {
    const aggs = new FakeAggregates();
    aggs.seedMonth("user-1", { month: "2026-10", dimension: "TOTAL", currency: "CRC", incomeMinor: 0, expenseMinor: 1500, count: 2 });
    aggs.seedMonth("user-1", { month: "2026-10", dimension: "CAT", dimensionId: "groceries", currency: "CRC", incomeMinor: 0, expenseMinor: 1000, count: 1 });
    const ref = new FakeReference();
    ref.seedGlobal({ id: "groceries", name: "Groceries", scope: "global" });
    const { status, body } = await callSpending({ month: "2026-10", currency: "CRC", groupBy: "category" }, { aggs, ref });
    expect(status).toBe(200);
    expect(body.spentMinor).toBe(1500);
    expect(body.rows).toEqual(expect.arrayContaining([{ categoryId: "groceries", name: "Groceries", expenseMinor: 1000, shareBps: 6667 }, { categoryId: null, name: "Uncategorized", expenseMinor: 500, shareBps: 3333 }]));
  });

  it("400 fields.month, fields.currency, fields.groupBy", async () => {
    const r = await callSpending({ month: "2026-1", currency: "EUR", groupBy: "x" });
    expect(r.status).toBe(400);
    expect(Object.keys(r.body.fields)).toEqual(expect.arrayContaining(["month", "currency", "groupBy"]));
  });
});

// 004 T042: the month shape with groupBy=tag.
describe("GET /api/analytics/spending?month&currency&groupBy=tag", () => {
  it("200 TagBreakdown", async () => {
    const aggs = new FakeAggregates();
    aggs.seedMonth("user-1", { month: "2026-10", dimension: "TAG", dimensionId: "uni", currency: "USD", incomeMinor: 0, expenseMinor: 28600, count: 2 });
    aggs.seedMonth("user-1", { month: "2026-10", dimension: "UNTAGGED", currency: "USD", incomeMinor: 0, expenseMinor: 4000, count: 1 });
    const ref = new FakeReference();
    ref.seedTags("user-1", { id: "uni", name: "University", scope: "user" });
    const { status, body } = await callSpending({ month: "2026-10", currency: "USD", groupBy: "tag" }, { aggs, ref });
    expect(status).toBe(200);
    expect(body).toEqual({ month: "2026-10", currency: "USD", rows: [{ tagId: "uni", name: "University", expenseMinor: 28600 }], untaggedMinor: 4000 });
  });
});
