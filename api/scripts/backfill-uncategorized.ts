/**
 * One-time backfill after the first 002 deployment (research R2, quickstart.md §2): puts the
 * uncategorized transactions that 001 saved before the `uncategorized` index existed into the
 * "To categorize" list. It sets only `uncatPK`/`uncatSK`, on items with no `categoryId` and a
 * counted flow, with a condition that the item still has no `categoryId`. Running it again
 * changes nothing. It logs counts only.
 *
 *   <aws-env> npx tsx api/scripts/backfill-uncategorized.ts --table <Transactions table name>
 */
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, ScanCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import type { TransactionKind } from "../../shared/types";
import { flow } from "../../shared/money";

export async function backfillUncategorized(client: DynamoDBDocumentClient, table: string): Promise<{ scanned: number; updated: number }> {
  let scanned = 0;
  let updated = 0;
  let start: Record<string, unknown> | undefined;
  do {
    const page = await client.send(new ScanCommand({ TableName: table, ExclusiveStartKey: start }));
    for (const item of page.Items ?? []) {
      scanned += 1;
      const sk = String(item.SK ?? "");
      if (!sk.startsWith("TXN#") || item.categoryId || item.uncatPK) continue;
      if (flow(item.kind as TransactionKind) === "excluded") continue;
      try {
        await client.send(
          new UpdateCommand({
            TableName: table,
            Key: { PK: item.PK, SK: item.SK },
            UpdateExpression: "SET uncatPK = :pk, uncatSK = :sk",
            ConditionExpression: "attribute_exists(SK) AND attribute_not_exists(categoryId)",
            ExpressionAttributeValues: { ":pk": item.PK, ":sk": `${item.localDate}#${item.id}` },
          }),
        );
        updated += 1;
      } catch (e) {
        // Filed or deleted since the scan read it: nothing to backfill.
        if ((e as { name?: string }).name !== "ConditionalCheckFailedException") throw e;
      }
    }
    start = page.LastEvaluatedKey;
  } while (start);
  return { scanned, updated };
}

if (process.argv[1]?.endsWith("backfill-uncategorized.ts")) {
  const i = process.argv.indexOf("--table");
  const table = i > 0 ? process.argv[i + 1] : undefined;
  if (!table) {
    console.error("usage: backfill-uncategorized.ts --table <Transactions table name>");
    process.exit(2);
  }
  const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  backfillUncategorized(client, table).then(
    (r) => console.log(`scanned ${r.scanned} items, set the index keys on ${r.updated}`),
    (e) => {
      console.error((e as Error).name);
      process.exit(1);
    },
  );
}
