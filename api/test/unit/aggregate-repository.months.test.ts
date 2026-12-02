import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { BatchGetCommand, DynamoDBDocumentClient, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { mockClient } from "aws-sdk-client-mock";
import { beforeEach, describe, expect, it } from "vitest";
import { AggregateRepository } from "../../src/repositories/aggregate-repository";
import { DynamoStore } from "../../src/repositories/dynamo-store";
import { Keys } from "../../src/repositories/keys";
import { TransactionRepository } from "../../src/repositories/transaction-repository";

// 004 T010/T017: the reads behind the spending summary (research R5; data-model.md "Other tables").
const ddb = mockClient(DynamoDBDocumentClient);
const store = () => new DynamoStore(DynamoDBDocumentClient.from(new DynamoDBClient({ region: "us-east-2" })));

beforeEach(() => ddb.reset());

describe("Keys.month for the month items (004 data-model.md)", () => {
  it("leaves out the id segment for TOTAL", () => {
    expect(Keys.month("2026-11", "TOTAL", undefined, "CRC")).toBe("MONTH#2026-11#TOTAL#CRC");
    expect(Keys.month("2026-11", "CAT", "groceries", "CRC")).toBe("MONTH#2026-11#CAT#groceries#CRC");
  });
});

describe("AggregateRepository.getMonths", () => {
  it("reads the TOTAL keys of both currencies in one BatchGetItem and retries unprocessed keys", async () => {
    let call = 0;
    ddb.on(BatchGetCommand).callsFake((input) => {
      call += 1;
      const keys = input.RequestItems.Aggregates.Keys as { PK: string; SK: string }[];
      if (call === 1) {
        return { Responses: { Aggregates: [{ ...keys[0], month: "2026-11", dimension: "TOTAL", currency: "CRC", incomeMinor: 5, expenseMinor: 3, count: 2 }] }, UnprocessedKeys: { Aggregates: { Keys: keys.slice(3) } } };
      }
      return { Responses: { Aggregates: keys.map((k) => ({ ...k, month: k.SK.split("#")[1], dimension: "TOTAL", currency: k.SK.split("#")[3], incomeMinor: 0, expenseMinor: 1, count: 1 })) } };
    });
    const repo = new AggregateRepository("Aggregates", store());
    const rows = await repo.getMonths("u1", ["2026-11", "2026-12"]);
    const first = ddb.commandCalls(BatchGetCommand)[0].args[0].input.RequestItems!.Aggregates.Keys;
    expect(first).toEqual([
      { PK: "USER#u1", SK: "MONTH#2026-11#TOTAL#CRC" },
      { PK: "USER#u1", SK: "MONTH#2026-11#TOTAL#USD" },
      { PK: "USER#u1", SK: "MONTH#2026-12#TOTAL#CRC" },
      { PK: "USER#u1", SK: "MONTH#2026-12#TOTAL#USD" },
    ]);
    expect(call).toBe(2);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({ month: "2026-11", dimension: "TOTAL", currency: "CRC", incomeMinor: 5, expenseMinor: 3, count: 2 });
  });
});

describe("AggregateRepository.latestMonthBefore", () => {
  it("queries MONTH# keys below the month, descending, across pages, until a TOTAL item has count > 0", async () => {
    ddb.on(QueryCommand).callsFake((input) => {
      if (!input.ExclusiveStartKey) {
        return { Items: [{ SK: "MONTH#2025-12#UNTAGGED#CRC", dimension: "UNTAGGED", month: "2025-12", count: 3 }, { SK: "MONTH#2025-12#TOTAL#CRC", dimension: "TOTAL", month: "2025-12", count: 0 }], LastEvaluatedKey: { PK: "p", SK: "s" } };
      }
      return { Items: [{ SK: "MONTH#2025-08#TOTAL#USD", dimension: "TOTAL", month: "2025-08", count: 2 }, { SK: "MONTH#2025-07#TOTAL#CRC", dimension: "TOTAL", month: "2025-07", count: 9 }] };
    });
    const repo = new AggregateRepository("Aggregates", store());
    expect(await repo.latestMonthBefore("u1", "2026-01")).toBe("2025-08");
    const input = ddb.commandCalls(QueryCommand)[0].args[0].input;
    expect(input.ScanIndexForward).toBe(false);
    expect(input.ExpressionAttributeValues).toMatchObject({ ":pk": "USER#u1", ":lo": "MONTH#", ":hi": "MONTH#2026-01" });
    expect(ddb.commandCalls(QueryCommand)).toHaveLength(2);
  });

  it("returns null when no earlier month has data", async () => {
    ddb.on(QueryCommand).resolves({ Items: [] });
    expect(await new AggregateRepository("Aggregates", store()).latestMonthBefore("u1", "2026-01")).toBeNull();
  });
});

describe("TransactionRepository.firstLocalDate", () => {
  it("reads the earliest TXN# key, ascending, Limit 1", async () => {
    ddb.on(QueryCommand).resolves({ Items: [{ PK: "USER#u1", SK: "TXN#2025-03-04#a", localDate: "2025-03-04" }] });
    expect(await new TransactionRepository(store(), "Transactions").firstLocalDate("u1")).toBe("2025-03-04");
    const input = ddb.commandCalls(QueryCommand)[0].args[0].input;
    expect(input).toMatchObject({ ScanIndexForward: true, Limit: 1 });
    expect(input.ExpressionAttributeValues).toMatchObject({ ":pk": "USER#u1", ":sk": "TXN#" });
  });
});
