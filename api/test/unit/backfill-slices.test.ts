import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, QueryCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { mockClient } from "aws-sdk-client-mock";
import { beforeEach, describe, expect, it } from "vitest";
import { backfillSlices } from "../../scripts/backfill-slices";
import { tagsetKey } from "../../src/rollups/slice-key";

const ddb = mockClient(DynamoDBDocumentClient);
type Item = Record<string, unknown>;
let table: Item[];
let aggregates: Map<string, Item>;
const client = () => DynamoDBDocumentClient.from(new DynamoDBClient({ region: "us-east-2" }));

beforeEach(() => {
  ddb.reset();
  aggregates = new Map();
  table = [
    { PK: "USER#u1", SK: "TXN#2026-11-10#a", localDate: "2026-11-10", kind: "purchase", currency: "CRC", amountMinor: 1000, categoryId: "groceries", tagIds: ["uni", "home"] },
    { PK: "USER#u1", SK: "TXN#2026-11-10#b", localDate: "2026-11-10", kind: "sinpe_sent", currency: "CRC", amountMinor: 500, categoryId: "groceries", tagIds: ["home", "uni"] },
    { PK: "USER#u1", SK: "TXN#2026-11-10#c", localDate: "2026-11-10", kind: "refund", currency: "CRC", amountMinor: 200, categoryId: "groceries", tagIds: ["uni", "home"] },
    { PK: "USER#u1", SK: "TXN#2026-11-11#d", localDate: "2026-11-11", kind: "transfer", currency: "CRC", amountMinor: 9999 },
    { PK: "USER#u1", SK: "TXN#2026-11-11#e", localDate: "2026-11-11", kind: "income", currency: "CRC", amountMinor: 9999 },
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

describe("backfill-slices (003 research R3)", () => {
  it("groups spending into slices with their totals, skips income and excluded flows, and puts each slice", async () => {
    const result = await backfillSlices(client(), { transactionsTable: "Transactions", aggregatesTable: "Aggregates" });
    expect(result).toEqual({ scanned: 7, transactions: 4, slices: 2 });
    const key = tagsetKey(["home", "uni"]);
    expect(aggregates.get(`USER#u1|SLICE#2026-11-10#CRC#groceries#${key}`)).toEqual({ PK: "USER#u1", SK: `SLICE#2026-11-10#CRC#groceries#${key}`, localDate: "2026-11-10", currency: "CRC", categoryId: "groceries", tagIds: ["home", "uni"], tagsetKey: key, spentMinor: 1300, count: 3 });
    expect(aggregates.get("USER#u2|SLICE#2026-10-01#USD#-#-")).toMatchObject({ spentMinor: 4000, count: 1, tagIds: [] });
    for (const c of ddb.commandCalls(PutCommand)) expect(c.args[0].input.TableName).toBe("Aggregates");
  });

  it("gives the same items on a second run (put, not ADD)", async () => {
    await backfillSlices(client(), { transactionsTable: "Transactions", aggregatesTable: "Aggregates" });
    const first = structuredClone([...aggregates.entries()]);
    await backfillSlices(client(), { transactionsTable: "Transactions", aggregatesTable: "Aggregates" });
    expect([...aggregates.entries()]).toEqual(first);
    for (const c of ddb.commandCalls(PutCommand)) expect(JSON.stringify(c.args[0].input)).not.toContain("ADD");
  });

  it("with a user, queries that partition only and never scans", async () => {
    const result = await backfillSlices(client(), { transactionsTable: "Transactions", aggregatesTable: "Aggregates", user: "u2" });
    expect(ddb.commandCalls(ScanCommand)).toHaveLength(0);
    expect(result.slices).toBe(1);
    expect([...aggregates.keys()]).toEqual(["USER#u2|SLICE#2026-10-01#USD#-#-"]);
  });
});
