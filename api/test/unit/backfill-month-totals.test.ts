import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, QueryCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { mockClient } from "aws-sdk-client-mock";
import { beforeEach, describe, expect, it } from "vitest";
import { backfillMonthTotals } from "../../scripts/backfill-month-totals";

// 004 T012: the one-time backfill of the month totals (research R3).
const ddb = mockClient(DynamoDBDocumentClient);
type Item = Record<string, unknown>;
let table: Item[];
let aggregates: Map<string, Item>;
const client = () => DynamoDBDocumentClient.from(new DynamoDBClient({ region: "us-east-2" }));
const options = { transactionsTable: "Transactions", aggregatesTable: "Aggregates" };

beforeEach(() => {
  ddb.reset();
  aggregates = new Map();
  table = [
    { PK: "USER#u1", SK: "TXN#2026-11-10#a", localDate: "2026-11-10", kind: "purchase", currency: "CRC", amountMinor: 1000, categoryId: "groceries", tagIds: ["uni"] },
    { PK: "USER#u1", SK: "TXN#2026-11-30#b", localDate: "2026-11-30", kind: "sinpe_sent", currency: "CRC", amountMinor: 500, tagIds: [] },
    { PK: "USER#u1", SK: "TXN#2026-11-10#c", localDate: "2026-11-10", kind: "refund", currency: "CRC", amountMinor: 200, categoryId: "groceries", tagIds: [] },
    { PK: "USER#u1", SK: "TXN#2026-11-11#d", localDate: "2026-11-11", kind: "transfer", currency: "CRC", amountMinor: 9999 },
    { PK: "USER#u1", SK: "TXN#2026-11-11#e", localDate: "2026-11-11", kind: "income", currency: "CRC", amountMinor: 7000 },
    { PK: "USER#u1", SK: "ACCOUNT#x" },
    { PK: "USER#u2", SK: "TXN#2026-10-01#f", localDate: "2026-10-01", kind: "purchase", currency: "USD", amountMinor: 4000 },
  ];
  ddb.on(ScanCommand).callsFake((input) => {
    const start = input.ExclusiveStartKey ? 4 : 0;
    return { Items: table.slice(start, start + 4).map((i) => ({ ...i })), LastEvaluatedKey: start === 0 ? { PK: "p", SK: "s" } : undefined };
  });
  ddb.on(QueryCommand).callsFake((input) => ({ Items: table.filter((i) => i.PK === input.ExpressionAttributeValues[":pk"] && String(i.SK).startsWith("TXN#")) }));
  ddb.on(PutCommand).callsFake((input) => {
    aggregates.set(`${input.Item.PK}|${input.Item.SK}`, input.Item);
    return {};
  });
});

describe("backfill-month-totals (004 research R3)", () => {
  it("groups counted transactions by month and currency into TOTAL items, skipping excluded flows", async () => {
    const result = await backfillMonthTotals(client(), options);
    expect(result).toMatchObject({ scanned: 7, transactions: 5, totals: 2 });
    expect(aggregates.get("USER#u1|MONTH#2026-11#TOTAL#CRC")).toEqual({ PK: "USER#u1", SK: "MONTH#2026-11#TOTAL#CRC", month: "2026-11", dimension: "TOTAL", currency: "CRC", incomeMinor: 7000, expenseMinor: 1300, count: 4 });
    expect(aggregates.get("USER#u2|MONTH#2026-10#TOTAL#USD")).toMatchObject({ incomeMinor: 0, expenseMinor: 4000, count: 1 });
    for (const c of ddb.commandCalls(PutCommand)) expect(c.args[0].input.TableName).toBe("Aggregates");
  });

  it("gives the same items on a second run (put, not ADD)", async () => {
    await backfillMonthTotals(client(), options);
    const first = structuredClone([...aggregates.entries()]);
    await backfillMonthTotals(client(), options);
    expect([...aggregates.entries()]).toEqual(first);
    for (const c of ddb.commandCalls(PutCommand)) expect(JSON.stringify(c.args[0].input)).not.toContain("ADD");
  });

  it("with a user, queries that partition only and never scans", async () => {
    await backfillMonthTotals(client(), { ...options, user: "u2" });
    expect(ddb.commandCalls(ScanCommand)).toHaveLength(0);
    expect([...aggregates.keys()].filter((k) => k.includes("#TOTAL#"))).toEqual(["USER#u2|MONTH#2026-10#TOTAL#USD"]);
  });
});

// 004 T040: the backfill also puts the UNTAGGED items (research R3).
describe("backfill-month-totals untagged items", () => {
  it("puts one UNTAGGED item per month and currency for spending without tags", async () => {
    const result = await backfillMonthTotals(client(), options);
    expect(result.untagged).toBe(2);
    expect(aggregates.get("USER#u1|MONTH#2026-11#UNTAGGED#CRC")).toEqual({ PK: "USER#u1", SK: "MONTH#2026-11#UNTAGGED#CRC", month: "2026-11", dimension: "UNTAGGED", currency: "CRC", incomeMinor: 0, expenseMinor: 300, count: 2 });
    expect(aggregates.get("USER#u2|MONTH#2026-10#UNTAGGED#USD")).toMatchObject({ expenseMinor: 4000, count: 1 });
  });
});
