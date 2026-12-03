import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, QueryCommand, ScanCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { mockClient } from "aws-sdk-client-mock";
import { beforeEach, describe, expect, it } from "vitest";
import { backfillCurrencyCounts } from "../../scripts/backfill-currency-counts";

// 005 T021: the one-time backfill of the CURRENCY# counts (research R7).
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
    { PK: "USER#u1", SK: "TXN#2026-11-10#a", localDate: "2026-11-10", kind: "purchase", currency: "CRC", amountMinor: 1000 },
    { PK: "USER#u1", SK: "TXN#2026-11-11#b", localDate: "2026-11-11", kind: "transfer", currency: "CRC", amountMinor: 9999 },
    { PK: "USER#u1", SK: "TXN#2026-11-12#c", localDate: "2026-11-12", kind: "card_payment", currency: "USD", amountMinor: 5000 },
    { PK: "USER#u1", SK: "TXN#2026-11-13#d", localDate: "2026-11-13", kind: "income", currency: "USD", amountMinor: 7000 },
    { PK: "USER#u1", SK: "ACCOUNT#x", currency: "EUR" },
    { PK: "USER#u2", SK: "TXN#2026-10-01#f", localDate: "2026-10-01", kind: "refund", currency: "USD", amountMinor: 4000 },
  ];
  ddb.on(ScanCommand).callsFake((input) => {
    const start = input.ExclusiveStartKey ? 3 : 0;
    return { Items: table.slice(start, start + 3).map((i) => ({ ...i })), LastEvaluatedKey: start === 0 ? { PK: "p", SK: "s" } : undefined };
  });
  ddb.on(QueryCommand).callsFake((input) => ({ Items: table.filter((i) => i.PK === input.ExpressionAttributeValues[":pk"] && String(i.SK).startsWith("TXN#")) }));
  ddb.on(PutCommand).callsFake((input) => {
    aggregates.set(`${input.Item.PK}|${input.Item.SK}`, input.Item);
    return {};
  });
});

describe("backfill-currency-counts (005 research R7)", () => {
  it("counts every transaction by currency, of every kind, and puts each CURRENCY# item", async () => {
    const result = await backfillCurrencyCounts(client(), options);
    expect(result).toMatchObject({ scanned: 6, transactions: 5, counts: 3 });
    expect(aggregates.get("USER#u1|CURRENCY#CRC")).toEqual({ PK: "USER#u1", SK: "CURRENCY#CRC", currency: "CRC", count: 2 });
    expect(aggregates.get("USER#u1|CURRENCY#USD")).toEqual({ PK: "USER#u1", SK: "CURRENCY#USD", currency: "USD", count: 2 });
    expect(aggregates.get("USER#u2|CURRENCY#USD")).toEqual({ PK: "USER#u2", SK: "CURRENCY#USD", currency: "USD", count: 1 });
    for (const c of ddb.commandCalls(PutCommand)) expect(c.args[0].input.TableName).toBe("Aggregates");
    expect(ddb.commandCalls(UpdateCommand)).toHaveLength(0);
  });

  it("gives the same items on a second run (put, not ADD)", async () => {
    await backfillCurrencyCounts(client(), options);
    const first = structuredClone([...aggregates.entries()]);
    await backfillCurrencyCounts(client(), options);
    expect([...aggregates.entries()]).toEqual(first);
    for (const c of ddb.commandCalls(PutCommand)) expect(JSON.stringify(c.args[0].input)).not.toContain("ADD");
  });

  it("with a user, queries that partition only and never scans", async () => {
    await backfillCurrencyCounts(client(), { ...options, user: "u2" });
    expect(ddb.commandCalls(ScanCommand)).toHaveLength(0);
    expect([...aggregates.keys()]).toEqual(["USER#u2|CURRENCY#USD"]);
    for (const c of ddb.commandCalls(QueryCommand)) expect(c.args[0].input.ExpressionAttributeValues?.[":pk"]).toBe("USER#u2");
  });
});
