/**
 * One-time backfill after the first 005 deployment (research R7, quickstart.md §3): puts each
 * user's `CURRENCY#<currency>` count, the number of their transactions in that currency, of
 * every kind (transfers and card payments included), from the transactions recorded before
 * 005. It PUTS each item with its count, so running it again gives the same items. Run it
 * before anyone records a transaction on the new deployment: a count written meanwhile is
 * replaced by the one counted here. With `--user <sub>` it reads and writes that user's
 * partition only (a query, no scan). It logs counts only.
 *
 *   <aws-env> npx tsx api/scripts/backfill-currency-counts.ts --transactions-table <name> --aggregates-table <name> [--user <sub>]
 */
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, QueryCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import type { Currency } from "../../shared/types";
import { Keys } from "../src/repositories/keys";

export interface BackfillOptions {
  transactionsTable: string;
  aggregatesTable: string;
  user?: string;
}

type Item = Record<string, unknown>;
const CURRENCIES: readonly string[] = ["CRC", "USD"];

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

export async function backfillCurrencyCounts(client: DynamoDBDocumentClient, o: BackfillOptions): Promise<{ scanned: number; transactions: number; counts: number }> {
  let scanned = 0;
  let counted = 0;
  const counts = new Map<string, { pk: string; currency: Currency; count: number }>();
  for await (const raw of transactions(client, o)) {
    scanned += 1;
    if (!String(raw.SK ?? "").startsWith(Keys.txnPrefix)) continue;
    const currency = String(raw.currency ?? "");
    if (!CURRENCIES.includes(currency)) continue;
    counted += 1;
    const pk = String(raw.PK);
    const id = `${pk}|${currency}`;
    const entry = counts.get(id) ?? { pk, currency: currency as Currency, count: 0 };
    entry.count += 1;
    counts.set(id, entry);
  }
  for (const { pk, currency, count } of counts.values()) {
    await client.send(new PutCommand({ TableName: o.aggregatesTable, Item: { PK: pk, SK: Keys.currencyCount(currency), currency, count } }));
  }
  return { scanned, transactions: counted, counts: counts.size };
}

if (process.argv[1]?.endsWith("backfill-currency-counts.ts")) {
  const arg = (name: string) => {
    const i = process.argv.indexOf(name);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  const transactionsTable = arg("--transactions-table");
  const aggregatesTable = arg("--aggregates-table");
  if (!transactionsTable || !aggregatesTable) {
    console.error("usage: backfill-currency-counts.ts --transactions-table <name> --aggregates-table <name> [--user <sub>]");
    process.exit(2);
  }
  const client = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
  backfillCurrencyCounts(client, { transactionsTable, aggregatesTable, user: arg("--user") }).then(
    (r) => console.log(`read ${r.scanned} items, ${r.transactions} transactions, put ${r.counts} currency counts`),
    (e) => {
      console.error((e as Error).name);
      process.exit(1);
    },
  );
}
