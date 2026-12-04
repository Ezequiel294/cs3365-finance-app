import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { mockClient } from "aws-sdk-client-mock";
import { beforeEach, describe, expect, it } from "vitest";
import { AggregateRepository } from "../../src/repositories/aggregate-repository";
import { DynamoStore } from "../../src/repositories/dynamo-store";

// 007 T013: holdings, broker cash, investment months, and prices in Aggregates
// (research R3, R4, R7; data-model.md Holding, Broker cash, Investment month, Price).
const ddb = mockClient(DynamoDBDocumentClient);
const repo = () => new AggregateRepository("Aggregates", new DynamoStore(DynamoDBDocumentClient.from(new DynamoDBClient({ region: "us-east-2" }))));
const holding = { brokerId: "b1", ticker: "VT", assetClass: "SECURITY" as const, quantityE8: 65_330_000, costBasisCents: 10_137, realizedGainCents: 0, version: 2 };

beforeEach(() => ddb.reset());

describe("holding items", () => {
  it("holdingItem is a whole Put of HOLDING#<brokerId>#<ticker> conditioned on the stored version", () => {
    const item = repo().holdingItem("u1", holding, 1);
    expect(item.Put).toEqual({
      TableName: "Aggregates",
      Item: { PK: "USER#u1", SK: "HOLDING#b1#VT", ...holding },
      ConditionExpression: "#v = :expected",
      ExpressionAttributeNames: { "#v": "version" },
      ExpressionAttributeValues: { ":expected": 1 },
    });
  });

  it("holdingItem of a first buy is conditioned on no item", () => {
    const item = repo().holdingItem("u1", { ...holding, version: 1 }, null);
    expect(item.Put).toMatchObject({ Item: { PK: "USER#u1", SK: "HOLDING#b1#VT", version: 1 }, ConditionExpression: "attribute_not_exists(SK)" });
  });

  it("deleteHoldingItem deletes the holding with the version condition", () => {
    expect(repo().deleteHoldingItem("u1", "b1", "VT", 4).Delete).toEqual({
      TableName: "Aggregates",
      Key: { PK: "USER#u1", SK: "HOLDING#b1#VT" },
      ConditionExpression: "#v = :expected",
      ExpressionAttributeNames: { "#v": "version" },
      ExpressionAttributeValues: { ":expected": 4 },
    });
  });

  it("getHolding is a consistent read of the one holding", async () => {
    ddb.on(GetCommand).resolves({ Item: { PK: "USER#u1", SK: "HOLDING#b1#VT", ...holding } });
    expect(await repo().getHolding("u1", "b1", "VT")).toEqual(holding);
    expect(ddb.commandCalls(GetCommand)[0].args[0].input).toMatchObject({ Key: { PK: "USER#u1", SK: "HOLDING#b1#VT" }, ConsistentRead: true });
  });
});

describe("cash and month deltas", () => {
  it("cashDelta is an ADD of CASH#<brokerId>", () => {
    expect(repo().cashDelta("u1", "b1", -10_137).Update).toEqual({
      TableName: "Aggregates",
      Key: { PK: "USER#u1", SK: "CASH#b1" },
      UpdateExpression: "ADD #bal :d SET #b = :b",
      ExpressionAttributeNames: { "#bal": "balanceCents", "#b": "brokerId" },
      ExpressionAttributeValues: { ":d": -10_137, ":b": "b1" },
    });
  });

  it("investMonthDelta is an ADD of MONTH#<yyyy-mm>#INV with the five sums and no realized gain", () => {
    const item = repo().investMonthDelta("u1", { month: "2026-11", depositedCents: 0, withdrawnCents: 0, boughtCents: 10_122, soldCents: 0, commissionsCents: 15 });
    expect(item.Update).toMatchObject({ TableName: "Aggregates", Key: { PK: "USER#u1", SK: "MONTH#2026-11#INV" } });
    expect(item.Update!.UpdateExpression).toBe("ADD #dep :dep, #wd :wd, #buy :buy, #sold :sold, #com :com SET #m = :m");
    expect(item.Update!.ExpressionAttributeValues).toEqual({ ":dep": 0, ":wd": 0, ":buy": 10_122, ":sold": 0, ":com": 15, ":m": "2026-11" });
    expect(JSON.stringify(item)).not.toContain("realizedGain");
  });

  it("writes only HOLDING#, CASH#, and MONTH#…#INV keys (research R16)", () => {
    const r = repo();
    const sks = [
      r.holdingItem("u1", holding, 1).Put!.Item!.SK,
      r.deleteHoldingItem("u1", "b1", "VT", 1).Delete!.Key!.SK,
      r.cashDelta("u1", "b1", 1).Update!.Key!.SK,
      r.investMonthDelta("u1", { month: "2026-11", depositedCents: 1, withdrawnCents: 0, boughtCents: 0, soldCents: 0, commissionsCents: 0 }).Update!.Key!.SK,
    ] as string[];
    for (const sk of sks) expect(sk).toMatch(/^(HOLDING#|CASH#|MONTH#\d{4}-\d{2}#INV$)/);
  });
});

describe("holding and cash reads", () => {
  it("getHoldings queries the user's HOLDING# items", async () => {
    ddb.on(QueryCommand).resolves({ Items: [{ PK: "USER#u1", SK: "HOLDING#b1#VT", ...holding }] });
    expect(await repo().getHoldings("u1")).toEqual([holding]);
    expect(ddb.commandCalls(QueryCommand)[0].args[0].input.ExpressionAttributeValues).toEqual({ ":pk": "USER#u1", ":sk": "HOLDING#" });
  });

  it("getCash queries the user's CASH# items", async () => {
    ddb.on(QueryCommand).resolves({ Items: [{ PK: "USER#u1", SK: "CASH#b1", brokerId: "b1", balanceCents: -150 }] });
    expect(await repo().getCash("u1")).toEqual([{ brokerId: "b1", balanceCents: -150 }]);
    expect(ddb.commandCalls(QueryCommand)[0].args[0].input.ExpressionAttributeValues).toEqual({ ":pk": "USER#u1", ":sk": "CASH#" });
  });
});

describe("prices (global, research R7)", () => {
  it("getPrice reads PK = PRICE#<ticker>, SK = LATEST", async () => {
    ddb.on(GetCommand).resolves({ Item: { PK: "PRICE#VT", SK: "LATEST", ticker: "VT", priceMicros: 155_000_000 } });
    expect(await repo().getPrice("VT")).toEqual({ ticker: "VT", priceMicros: 155_000_000 });
    expect(ddb.commandCalls(GetCommand)[0].args[0].input.Key).toEqual({ PK: "PRICE#VT", SK: "LATEST" });
  });

  it("putPrice writes the whole item with a ttl 30 days after retrievedAt", async () => {
    ddb.on(PutCommand).resolves({});
    await repo().putPrice({ ticker: "VT", priceMicros: 155_000_000, nativePrice: "155", nativeCurrency: "USD", instrumentType: "ETF", name: "Vanguard", provider: "yahoo", marketTime: "2026-12-01T21:00:00.000Z", retrievedAt: "2026-12-01T22:00:00.000Z", lastAttemptAt: "2026-12-01T22:00:00.000Z" });
    const item = ddb.commandCalls(PutCommand)[0].args[0].input.Item!;
    expect(item).toMatchObject({ PK: "PRICE#VT", SK: "LATEST", ticker: "VT", priceMicros: 155_000_000 });
    expect(item.ttl).toBe(Date.parse("2026-12-01T22:00:00.000Z") / 1000 + 30 * 86_400);
    expect(JSON.stringify(item)).not.toContain("USER#");
  });
});

// 007 T041: the price reads and writes of the valuation (research R7).
describe("price batch, claim, and failure (research R7)", () => {
  it("getPrices is one BatchGet of the PRICE# keys", async () => {
    const { BatchGetCommand } = await import("@aws-sdk/lib-dynamodb");
    ddb.on(BatchGetCommand).resolves({ Responses: { Aggregates: [{ PK: "PRICE#VT", SK: "LATEST", ticker: "VT", priceMicros: 1 }] } });
    expect(await repo().getPrices(["VT", "BTC-USD"])).toEqual([{ ticker: "VT", priceMicros: 1 }]);
    const calls = ddb.commandCalls(BatchGetCommand);
    expect(calls).toHaveLength(1);
    expect(calls[0].args[0].input.RequestItems!.Aggregates.Keys).toEqual([{ PK: "PRICE#VT", SK: "LATEST" }, { PK: "PRICE#BTC-USD", SK: "LATEST" }]);
    expect(await repo().getPrices([])).toEqual([]);
  });

  it("claimPriceRefresh conditionally sets lastAttemptAt and answers false when the condition fails", async () => {
    const { UpdateCommand } = await import("@aws-sdk/lib-dynamodb");
    ddb.on(UpdateCommand).resolvesOnce({}).rejectsOnce(Object.assign(new Error("no"), { name: "ConditionalCheckFailedException" }));
    expect(await repo().claimPriceRefresh("VT", "2026-12-01T22:00:00.000Z")).toBe(true);
    expect(await repo().claimPriceRefresh("VT", "2026-12-01T22:00:00.000Z")).toBe(false);
    const input = ddb.commandCalls(UpdateCommand)[0].args[0].input;
    expect(input.Key).toEqual({ PK: "PRICE#VT", SK: "LATEST" });
    expect(input.UpdateExpression).toBe("SET #a = :now, #t = :ticker");
    expect(input.ConditionExpression).toBe("attribute_not_exists(#a) OR #a < :cutoff");
    expect(input.ExpressionAttributeValues).toEqual({ ":now": "2026-12-01T22:00:00.000Z", ":cutoff": "2026-12-01T21:59:40.000Z", ":ticker": "VT" });
  });

  it("markPriceFailure updates only lastError, lastAttemptAt, and ttl", async () => {
    const { UpdateCommand } = await import("@aws-sdk/lib-dynamodb");
    ddb.on(UpdateCommand).resolves({});
    await repo().markPriceFailure("VT", "UNAVAILABLE", "2026-12-01T22:00:00.000Z");
    const input = ddb.commandCalls(UpdateCommand)[0].args[0].input;
    expect(input.Key).toEqual({ PK: "PRICE#VT", SK: "LATEST" });
    expect(input.UpdateExpression).toBe("SET #e = :e, #a = :a, #ttl = :ttl, #t = :ticker");
    expect(input.ExpressionAttributeNames).toEqual({ "#e": "lastError", "#a": "lastAttemptAt", "#ttl": "ttl", "#t": "ticker" });
    expect(input.ExpressionAttributeValues).toEqual({ ":e": "UNAVAILABLE", ":a": "2026-12-01T22:00:00.000Z", ":ttl": Date.parse("2026-12-01T22:00:00.000Z") / 1000 + 30 * 86_400, ":ticker": "VT" });
  });
});

// 007 T065: the months of the flows chart, in one BatchGet.
describe("getInvestmentMonths", () => {
  it("reads MONTH#<yyyy-mm>#INV of the months asked for in one BatchGet", async () => {
    const { BatchGetCommand } = await import("@aws-sdk/lib-dynamodb");
    ddb.on(BatchGetCommand).resolves({ Responses: { Aggregates: [{ PK: "USER#u1", SK: "MONTH#2026-11#INV", month: "2026-11", depositedCents: 30_000, withdrawnCents: 0, boughtCents: 0, soldCents: 0, commissionsCents: 465 }] } });
    expect(await repo().getInvestmentMonths("u1", ["2026-10", "2026-11"])).toEqual([{ month: "2026-11", depositedCents: 30_000, withdrawnCents: 0, boughtCents: 0, soldCents: 0, commissionsCents: 465 }]);
    const calls = ddb.commandCalls(BatchGetCommand);
    expect(calls).toHaveLength(1);
    expect(calls[0].args[0].input.RequestItems!.Aggregates.Keys).toEqual([{ PK: "USER#u1", SK: "MONTH#2026-10#INV" }, { PK: "USER#u1", SK: "MONTH#2026-11#INV" }]);
  });
});

// 007 T091: the portfolio's reads are consistent, so the next view after a write shows it
// (FR-040, SC-009).
describe("the portfolio's reads are consistent (T091)", () => {
  it("getHoldings and getCash query with ConsistentRead", async () => {
    ddb.on(QueryCommand).resolves({ Items: [] });
    await repo().getHoldings("u1");
    await repo().getCash("u1");
    const calls = ddb.commandCalls(QueryCommand);
    expect(calls).toHaveLength(2);
    for (const c of calls) expect(c.args[0].input.ConsistentRead).toBe(true);
  });

  it("getInvestmentMonths asks the BatchGet for consistent reads", async () => {
    const { BatchGetCommand } = await import("@aws-sdk/lib-dynamodb");
    ddb.on(BatchGetCommand).resolves({ Responses: { Aggregates: [] } });
    await repo().getInvestmentMonths("u1", ["2026-11"]);
    expect(ddb.commandCalls(BatchGetCommand)[0].args[0].input.RequestItems!.Aggregates.ConsistentRead).toBe(true);
  });
});
