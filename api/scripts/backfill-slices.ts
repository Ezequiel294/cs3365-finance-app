/**
 * One-time backfill after the first 003 deployment (research R3, quickstart.md §2): writes the
 * spending slices of the transactions recorded before 003. It groups the spending transactions
 * (`expense` and `refund` flows) by day, currency, category, and tag set and PUTS each slice
 * with its totals, so running it again gives the same items. Run it before anyone records a
 * transaction on the new deployment: a transaction written meanwhile could be overwritten.
 * With `--user <sub>` it reads and writes that user's partition only (a query, no scan).
 * It logs counts only.
 *
 *   <aws-env> npx tsx api/scripts/backfill-slices.ts --transactions-table <name> --aggregates-table <name> [--user <sub>]
 */
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, QueryCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { flow } from "../../shared/money";
import type { SpendingSlice, Transaction } from "../../shared/types";
import { Keys } from "../src/repositories/keys";
import { sortedTags, tagsetKey } from "../src/rollups/slice-key";

export interface BackfillOptions {
  transactionsTable: string;
  aggregatesTable: string;
  user?: string;
}

type Item = Record<string, unknown>;

async function* transactions(client: DynamoDBDocumentClient, o: BackfillOptions): AsyncGenerator<Item> {
  let start: Record<string, unknown> | undefined;
  do {
    const page = o.user
      ? await client.send(new QueryCommand({ TableName: o.transactionsTable, KeyConditionExpression: "PK = :pk AND begins_with(SK, :sk)", ExpressionAttributeValues: { ":pk": Keys.user(o.user), ":sk": Keys.txnPrefix }, ExclusiveStartKey: start }))
      : await client.send(new ScanCommand({ TableName: o.transactionsTable, ExclusiveStartKey: start }));
    for (const item of page.Items ?? []) yield item;
    start = page.LastEvaluatedKey;
  } while (start);
}

export async function backfillSlices(client: DynamoDBDocumentClient, o: BackfillOptions): Promise<{ scanned: number; transactions: number; slices: number }> {
  let scanned = 0;
  let counted = 0;
  const slices = new Map<string, { pk: string; sk: string; slice: SpendingSlice & { tagsetKey: string } }>();
  for await (const item of transactions(client, o)) {
    scanned += 1;
    if (!String(item.SK ?? "").startsWith(Keys.txnPrefix)) continue;
    const t = item as unknown as Transaction & { PK: string };
    const f = flow(t.kind);
    if (f !== "expense" && f !== "refund") continue;
    counted += 1;
    const tags = sortedTags(t.tagIds);
    const key = tagsetKey(tags);
    const sk = Keys.slice(t.localDate, t.currency, t.categoryId, key);
    const id = `${t.PK}|${sk}`;
    const entry = slices.get(id) ?? { pk: t.PK, sk, slice: { localDate: t.localDate, currency: t.currency, ...(t.categoryId ? { categoryId: t.categoryId } : {}), tagIds: tags, tagsetKey: key, spentMinor: 0, count: 0 } };
    entry.slice.spentMinor += f === "refund" ? -t.amountMinor : t.amountMinor;
    entry.slice.count += 1;
    slices.set(id, entry);
  }
  for (const { pk, sk, slice } of slices.values()) {
    await client.send(new PutCommand({ TableName: o.aggregatesTable, Item: { PK: pk, SK: sk, ...slice } }));
  }
  return { scanned, transactions: counted, slices: slices.size };
}

if (process.argv[1]?.endsWith("backfill-slices.ts")) {
  const arg = (name: string) => {
    const i = process.argv.indexOf(name);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  const transactionsTable = arg("--transactions-table");
  const aggregatesTable = arg("--aggregates-table");
  if (!transactionsTable || !aggregatesTable) {
    console.error("usage: backfill-slices.ts --transactions-table <name> --aggregates-table <name> [--user <sub>]");
    process.exit(2);
  }
  const client = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
  backfillSlices(client, { transactionsTable, aggregatesTable, user: arg("--user") }).then(
    (r) => console.log(`read ${r.scanned} items, ${r.transactions} spending transactions, put ${r.slices} slices`),
    (e) => {
      console.error((e as Error).name);
      process.exit(1);
    },
  );
}
