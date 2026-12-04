import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { mockClient } from "aws-sdk-client-mock";
import { beforeEach, describe, expect, it } from "vitest";
import { DynamoStore } from "../../src/repositories/dynamo-store";
import { ReferenceRepository } from "../../src/repositories/reference-repository";

// 007 T014: BROKER#<id> items in the user's Reference partition (S1.1, FR-001, FR-043).
const ddb = mockClient(DynamoDBDocumentClient);
const repo = () => new ReferenceRepository(new DynamoStore(DynamoDBDocumentClient.from(new DynamoDBClient({ region: "us-east-2" }))), "Reference");
const zero = { flatCents: 0, percentBps: 0 };
const fees = { deposit: zero, withdrawal: zero, buy: { security: zero, crypto: zero }, sell: { security: zero, crypto: zero } };
const broker = (id: string, name: string) => ({ id, name, fees, createdAt: "2026-12-01T18:00:00.000Z", updatedAt: "2026-12-01T18:00:00.000Z", version: 1 });

beforeEach(() => ddb.reset());

describe("ReferenceRepository brokers", () => {
  it("putBroker puts BROKER#<id> under USER#<sub>, refusing an existing key", async () => {
    ddb.on(PutCommand).resolves({});
    await repo().putBroker("u1", broker("b1", "Hapi"));
    const input = ddb.commandCalls(PutCommand)[0].args[0].input;
    expect(input).toMatchObject({ TableName: "Reference", Item: { PK: "USER#u1", SK: "BROKER#b1", name: "Hapi", version: 1 }, ConditionExpression: "attribute_not_exists(SK)" });
  });

  it("listBrokers queries only the user's BROKER# items and sorts them by name", async () => {
    ddb.on(QueryCommand).resolves({ Items: [{ PK: "USER#u1", SK: "BROKER#b2", ...broker("b2", "Test") }, { PK: "USER#u1", SK: "BROKER#b1", ...broker("b1", "Hapi") }] });
    expect((await repo().listBrokers("u1")).map((b) => b.name)).toEqual(["Hapi", "Test"]);
    expect(ddb.commandCalls(QueryCommand)[0].args[0].input.ExpressionAttributeValues).toEqual({ ":pk": "USER#u1", ":sk": "BROKER#" });
  });

  it("getBroker reads the user's own key only", async () => {
    ddb.on(GetCommand).resolves({ Item: { PK: "USER#u2", SK: "BROKER#b1", ...broker("b1", "Hapi") } });
    expect(await repo().getBroker("u2", "b1")).toEqual(broker("b1", "Hapi"));
    expect(ddb.commandCalls(GetCommand)[0].args[0].input.Key).toEqual({ PK: "USER#u2", SK: "BROKER#b1" });
  });
});

// 007 T091: a fee edit is seen on the next view (FR-040, SC-009).
describe("listBrokers (T091)", () => {
  it("is a consistent query", async () => {
    ddb.on(QueryCommand).resolves({ Items: [] });
    await repo().listBrokers("u1");
    expect(ddb.commandCalls(QueryCommand)[0].args[0].input.ConsistentRead).toBe(true);
  });
});
