import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, QueryCommand } from "@aws-sdk/lib-dynamodb";
import type { InvestmentTransaction } from "@shared/types";
import { mockClient } from "aws-sdk-client-mock";
import { beforeEach, describe, expect, it } from "vitest";
import { DynamoStore } from "../../src/repositories/dynamo-store";
import { InvestmentTxRepository } from "../../src/repositories/investment-tx-repository";

// 007 T012: items under USER#<sub> with SK = INV#<localDate>#<id>, read with consistent queries
// (research R1; data-model.md InvestmentTransaction.localDate, InvestmentTransaction.version).
const ddb = mockClient(DynamoDBDocumentClient);
const repo = () => new InvestmentTxRepository(new DynamoStore(DynamoDBDocumentClient.from(new DynamoDBClient({ region: "us-east-2" }))), "InvestmentTransactions");

const tx = (over: Partial<InvestmentTransaction> = {}): InvestmentTransaction => ({
  id: "01T1",
  brokerId: "b1",
  type: "BUY",
  localDate: "2026-11-02",
  ticker: "VT",
  assetClass: "SECURITY",
  quantityE8: 65_330_000,
  grossCents: 10_122,
  commissionCents: 15,
  commissionSource: "rule",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  version: 1,
  ...over,
});

beforeEach(() => ddb.reset());

describe("InvestmentTxRepository reads", () => {
  it("listTrades is a consistent query of the user's INV# items filtered to the broker and ticker", async () => {
    ddb.on(QueryCommand).resolves({ Items: [{ PK: "USER#u1", SK: "INV#2026-11-02#01T1", ...tx() }] });
    const trades = await repo().listTrades("u1", "b1", "VT");
    expect(trades).toEqual([tx()]);
    const input = ddb.commandCalls(QueryCommand)[0].args[0].input;
    expect(input.TableName).toBe("InvestmentTransactions");
    expect(input.ConsistentRead).toBe(true);
    expect(input.IndexName).toBeUndefined();
    expect(input.KeyConditionExpression).toBe("PK = :pk AND begins_with(SK, :sk)");
    expect(input.ExpressionAttributeValues).toMatchObject({ ":pk": "USER#u1", ":sk": "INV#", ":b": "b1", ":t": "VT" });
    expect(input.FilterExpression).toContain(":b");
    expect(input.FilterExpression).toContain(":t");
  });

  it("follows every page of the query", async () => {
    ddb.on(QueryCommand).resolvesOnce({ Items: [{ PK: "USER#u1", SK: "INV#a", ...tx() }], LastEvaluatedKey: { PK: "USER#u1", SK: "INV#a" } }).resolvesOnce({ Items: [{ PK: "USER#u1", SK: "INV#b", ...tx({ id: "01T2" }) }] });
    expect((await repo().listTrades("u1", "b1", "VT")).map((t) => t.id)).toEqual(["01T1", "01T2"]);
  });

  it("get is a consistent query of INV# filtered to the id", async () => {
    ddb.on(QueryCommand).resolves({ Items: [{ PK: "USER#u1", SK: "INV#2026-11-02#01T1", ...tx() }] });
    expect(await repo().get("u1", "01T1")).toEqual(tx());
    const input = ddb.commandCalls(QueryCommand)[0].args[0].input;
    expect(input.ConsistentRead).toBe(true);
    expect(input.ExpressionAttributeValues).toMatchObject({ ":pk": "USER#u1", ":sk": "INV#", ":id": "01T1" });
    ddb.reset();
    ddb.on(QueryCommand).resolves({ Items: [] });
    expect(await repo().get("u1", "nope")).toBeUndefined();
  });

  it("listAll returns the user's transactions newest first", async () => {
    ddb.on(QueryCommand).resolves({ Items: [{ PK: "USER#u1", SK: "INV#2026-11-03#01T2", ...tx({ id: "01T2", localDate: "2026-11-03" }) }, { PK: "USER#u1", SK: "INV#2026-11-02#01T1", ...tx() }] });
    expect((await repo().listAll("u1")).map((t) => t.id)).toEqual(["01T2", "01T1"]);
    const input = ddb.commandCalls(QueryCommand)[0].args[0].input;
    expect(input.ScanIndexForward).toBe(false);
    expect(input.ExpressionAttributeValues).toMatchObject({ ":pk": "USER#u1", ":sk": "INV#" });
  });
});

describe("InvestmentTxRepository write items", () => {
  it("putItem puts INV#<localDate>#<id> under USER#<sub> and refuses an existing key", () => {
    const item = repo().putItem("u1", tx());
    expect(item.Put).toMatchObject({ TableName: "InvestmentTransactions", Item: { PK: "USER#u1", SK: "INV#2026-11-02#01T1", id: "01T1", quantityE8: 65_330_000 }, ConditionExpression: "attribute_not_exists(SK)" });
  });

  it("updateItem and deleteItem carry the version condition", () => {
    const update = repo().updateItem("u1", tx({ version: 3, quantityE8: 1 }), 2);
    expect(update.Put).toMatchObject({ Item: { PK: "USER#u1", SK: "INV#2026-11-02#01T1", version: 3, quantityE8: 1 } });
    expect(update.Put!.ConditionExpression).toBe("#v = :expected");
    expect(update.Put!.ExpressionAttributeNames).toEqual({ "#v": "version" });
    expect(update.Put!.ExpressionAttributeValues).toEqual({ ":expected": 2 });
    const del = repo().deleteItem("u1", tx({ version: 2 }), 2);
    expect(del.Delete).toMatchObject({ TableName: "InvestmentTransactions", Key: { PK: "USER#u1", SK: "INV#2026-11-02#01T1" }, ConditionExpression: "#v = :expected", ExpressionAttributeValues: { ":expected": 2 } });
  });

  it("a moved date gives a delete of the old key with the version condition and a put of the new one", () => {
    const [del, put] = repo().moveItems("u1", tx({ version: 1 }), tx({ localDate: "2026-10-30", version: 2 }), 1);
    expect(del.Delete).toMatchObject({ Key: { PK: "USER#u1", SK: "INV#2026-11-02#01T1" }, ConditionExpression: "#v = :expected", ExpressionAttributeValues: { ":expected": 1 } });
    expect(put.Put).toMatchObject({ Item: { PK: "USER#u1", SK: "INV#2026-10-30#01T1", version: 2 }, ConditionExpression: "attribute_not_exists(SK)" });
  });
});

// 007 T091: the transaction list and the breakdowns read what was just written (FR-040, SC-009).
describe("listAll (T091)", () => {
  it("is a consistent query", async () => {
    ddb.on(QueryCommand).resolves({ Items: [] });
    await repo().listAll("u1");
    expect(ddb.commandCalls(QueryCommand)[0].args[0].input.ConsistentRead).toBe(true);
  });
});
