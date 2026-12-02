import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, ScanCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { mockClient } from "aws-sdk-client-mock";
import { beforeEach, describe, expect, it } from "vitest";
import { backfillUncategorized } from "../../scripts/backfill-uncategorized";

const ddb = mockClient(DynamoDBDocumentClient);

type Item = Record<string, unknown>;
let table: Item[];

beforeEach(() => {
  ddb.reset();
  table = [
    { PK: "USER#u1", SK: "TXN#2026-11-10#a", id: "a", localDate: "2026-11-10", kind: "purchase" },
    { PK: "USER#u1", SK: "TXN#2026-11-11#b", id: "b", localDate: "2026-11-11", kind: "transfer" },
    { PK: "USER#u1", SK: "TXN#2026-11-12#c", id: "c", localDate: "2026-11-12", kind: "income", categoryId: "income-interest" },
    { PK: "USER#u1", SK: "TXN#2026-11-13#d", id: "d", localDate: "2026-11-13", kind: "card_payment" },
    { PK: "USER#u1", SK: "ACCOUNT#x", id: "x" },
    { PK: "USER#u2", SK: "TXN#2026-10-01#e", id: "e", localDate: "2026-10-01", kind: "refund" },
  ];
  // Two pages, to check the scan follows LastEvaluatedKey.
  ddb.on(ScanCommand).callsFake((input) => {
    const start = input.ExclusiveStartKey ? 3 : 0;
    const page = table.slice(start, start + 3).map((i) => ({ ...i }));
    return { Items: page, LastEvaluatedKey: start === 0 ? { PK: "p", SK: "s" } : undefined };
  });
  ddb.on(UpdateCommand).callsFake((input) => {
    const item = table.find((i) => i.PK === input.Key.PK && i.SK === input.Key.SK)!;
    item.uncatPK = input.ExpressionAttributeValues[":pk"];
    item.uncatSK = input.ExpressionAttributeValues[":sk"];
    return {};
  });
});

describe("backfill-uncategorized (research R2)", () => {
  it("sets uncatPK/uncatSK only on transactions with no category and a counted flow, conditionally", async () => {
    const result = await backfillUncategorized(DynamoDBDocumentClient.from(new DynamoDBClient({ region: "us-east-2" })), "Transactions");
    expect(result).toEqual({ scanned: 6, updated: 2 });
    const updates = ddb.commandCalls(UpdateCommand).map((c) => c.args[0].input);
    expect(updates.map((u) => u.Key)).toEqual([{ PK: "USER#u1", SK: "TXN#2026-11-10#a" }, { PK: "USER#u2", SK: "TXN#2026-10-01#e" }]);
    for (const u of updates) {
      expect(u.ConditionExpression).toContain("attribute_not_exists(categoryId)");
      expect(u.UpdateExpression).not.toContain("merchantKey");
    }
    expect(updates[0].ExpressionAttributeValues).toMatchObject({ ":pk": "USER#u1", ":sk": "2026-11-10#a" });
  });

  it("changes nothing on a second run", async () => {
    const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region: "us-east-2" }));
    await backfillUncategorized(client, "Transactions");
    ddb.resetHistory();
    const again = await backfillUncategorized(client, "Transactions");
    expect(again.updated).toBe(0);
    expect(ddb.commandCalls(UpdateCommand)).toHaveLength(0);
  });
});
