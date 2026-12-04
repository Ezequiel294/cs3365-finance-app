import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { BatchWriteCommand, DynamoDBDocumentClient, GetCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { mockClient } from "aws-sdk-client-mock";
import { beforeEach, describe, expect, it } from "vitest";
import { DynamoStore } from "../../src/repositories/dynamo-store";

// 006 T007: the consistent read of a key and the batch delete of held entries (research R2, R5).
const ddb = mockClient(DynamoDBDocumentClient);
const store = () => new DynamoStore(DynamoDBDocumentClient.from(new DynamoDBClient({ region: "us-east-2" })));
const keys = (n: number) => Array.from({ length: n }, (_, i) => ({ PK: "USER#u1", SK: `UNPARSED#${String(i).padStart(3, "0")}` }));

beforeEach(() => ddb.reset());

describe("DynamoStore.get options (006 research R5)", () => {
  it("sends ConsistentRead: true only when asked", async () => {
    ddb.on(GetCommand).resolves({ Item: { PK: "TOKEN#h", SK: "TOKEN" } });
    await store().get("Ingestion", { PK: "TOKEN#h", SK: "TOKEN" }, { consistent: true });
    await store().get("Ingestion", { PK: "TOKEN#h", SK: "TOKEN" });
    const [strong, eventual] = ddb.commandCalls(GetCommand).map((c) => c.args[0].input);
    expect(strong.ConsistentRead).toBe(true);
    expect(eventual.ConsistentRead).toBeUndefined();
  });
});

describe("DynamoStore.batchDelete (006 research R2)", () => {
  it("sends delete requests in batches of 25 and returns no key when all are processed", async () => {
    ddb.on(BatchWriteCommand).resolves({});
    const left = await store().batchDelete("Ingestion", keys(60));
    const batches = ddb.commandCalls(BatchWriteCommand).map((c) => c.args[0].input.RequestItems!.Ingestion);
    expect(batches.map((b) => b.length)).toEqual([25, 25, 10]);
    expect(batches.flat().every((r) => r.DeleteRequest && !r.PutRequest)).toBe(true);
    expect(batches.flat().map((r) => r.DeleteRequest!.Key)).toEqual(keys(60));
    expect(left).toEqual([]);
  });

  it("retries the unprocessed items once and returns the keys still unprocessed", async () => {
    const all = keys(3);
    let call = 0;
    ddb.on(BatchWriteCommand).callsFake((input) => {
      call += 1;
      const req = input.RequestItems.Ingestion as { DeleteRequest: { Key: unknown } }[];
      // First call: two unprocessed. The retry: one of them still unprocessed.
      if (call === 1) return { UnprocessedItems: { Ingestion: req.slice(1) } };
      return { UnprocessedItems: { Ingestion: req.slice(1) } };
    });
    const left = await store().batchDelete("Ingestion", all);
    expect(ddb.commandCalls(BatchWriteCommand)).toHaveLength(2);
    expect(ddb.commandCalls(BatchWriteCommand)[1].args[0].input.RequestItems!.Ingestion).toHaveLength(2);
    expect(left).toEqual([all[2]]);
  });

  it("returns the keys of a batch whose call fails, and goes on with the next batch", async () => {
    let call = 0;
    ddb.on(BatchWriteCommand).callsFake(() => {
      call += 1;
      if (call === 1) throw Object.assign(new Error("throttled"), { name: "ProvisionedThroughputExceededException" });
      return {};
    });
    const all = keys(30);
    const left = await store().batchDelete("Ingestion", all);
    expect(left).toEqual(all.slice(0, 25));
  });

  it("sends nothing for no keys", async () => {
    expect(await store().batchDelete("Ingestion", [])).toEqual([]);
    expect(ddb.commandCalls(BatchWriteCommand)).toHaveLength(0);
  });
});

// 007 T011: the replay reads a holding's trades with a strongly consistent query (research R1).
describe("DynamoStore.query consistent option (007 research R1)", () => {
  it("sends ConsistentRead: true only when asked", async () => {
    ddb.on(QueryCommand).resolves({ Items: [] });
    await store().query("InvestmentTransactions", "PK = :pk", { values: { ":pk": "USER#u1" }, consistent: true });
    await store().query("InvestmentTransactions", "PK = :pk", { values: { ":pk": "USER#u1" } });
    const [strong, eventual] = ddb.commandCalls(QueryCommand).map((c) => c.args[0].input);
    expect(strong.ConsistentRead).toBe(true);
    expect(eventual.ConsistentRead).toBeUndefined();
  });
});
