/**
 * One-time backfill after the first 004 deployment (research R3, quickstart.md §2): writes the
 * month totals (`MONTH#<yyyy-mm>#TOTAL#<currency>`) and the month's untagged spending
 * (`MONTH#<yyyy-mm>#UNTAGGED#<currency>`) of the transactions recorded before 004. It groups
 * the counted transactions (`expense`, `refund`, `income` flows) by user, month, and currency,
 * and the spending without tags apart, and PUTS each item with its totals, so running it again gives the same items. Run it
 * before anyone records a transaction on the new deployment: a transaction written meanwhile
 * could be overwritten. With `--user <sub>` it reads and writes that user's partition only (a
 * query, no scan). It logs counts only.
 *
 *   <aws-env> npx tsx api/scripts/backfill-month-totals.ts --transactions-table <name> --aggregates-table <name> [--user <sub>]
 */
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, QueryCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { flow } from "../../shared/money";
import type { Currency, Transaction } from "../../shared/types";
import { Keys } from "../src/repositories/keys";

export interface BackfillOptions {
  transactionsTable: string;
  aggregatesTable: string;
  user?: string;
}

type Item = Record<string, unknown>;

interface MonthItem {
  month: string;
  dimension: "TOTAL" | "UNTAGGED";
  currency: Currency;
  incomeMinor: number;
  expenseMinor: number;
  count: number;
}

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

export async function backfillMonthTotals(client: DynamoDBDocumentClient, o: BackfillOptions): Promise<{ scanned: number; transactions: number; totals: number; untagged: number }> {
  let scanned = 0;
  let counted = 0;
  const items = new Map<string, { pk: string; sk: string; item: MonthItem }>();
  const add = (pk: string, sk: string, fresh: MonthItem, apply: (i: MonthItem) => void) => {
    const id = `${pk}|${sk}`;
    const entry = items.get(id) ?? { pk, sk, item: fresh };
    apply(entry.item);
    items.set(id, entry);
  };
  for await (const raw of transactions(client, o)) {
    scanned += 1;
    if (!String(raw.SK ?? "").startsWith(Keys.txnPrefix)) continue;
    const t = raw as unknown as Transaction & { PK: string };
    const f = flow(t.kind);
    if (f === "excluded") continue;
    counted += 1;
    const month = t.localDate.slice(0, 7);
    add(t.PK, Keys.month(month, "TOTAL", undefined, t.currency), { month, dimension: "TOTAL", currency: t.currency, incomeMinor: 0, expenseMinor: 0, count: 0 }, (i) => {
      if (f === "expense") i.expenseMinor += t.amountMinor;
      if (f === "refund") i.expenseMinor -= t.amountMinor;
      if (f === "income") i.incomeMinor += t.amountMinor;
      i.count += 1;
    });
    if ((f === "expense" || f === "refund") && !(t.tagIds ?? []).length) {
      add(t.PK, Keys.month(month, "UNTAGGED", undefined, t.currency), { month, dimension: "UNTAGGED", currency: t.currency, incomeMinor: 0, expenseMinor: 0, count: 0 }, (i) => {
        i.expenseMinor += f === "refund" ? -t.amountMinor : t.amountMinor;
        i.count += 1;
      });
    }
  }
  for (const { pk, sk, item } of items.values()) {
    await client.send(new PutCommand({ TableName: o.aggregatesTable, Item: { PK: pk, SK: sk, ...item } }));
  }
  const untagged = [...items.values()].filter((e) => e.item.dimension === "UNTAGGED").length;
  return { scanned, transactions: counted, totals: items.size - untagged, untagged };
}

if (process.argv[1]?.endsWith("backfill-month-totals.ts")) {
  const arg = (name: string) => {
    const i = process.argv.indexOf(name);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  const transactionsTable = arg("--transactions-table");
  const aggregatesTable = arg("--aggregates-table");
  if (!transactionsTable || !aggregatesTable) {
    console.error("usage: backfill-month-totals.ts --transactions-table <name> --aggregates-table <name> [--user <sub>]");
    process.exit(2);
  }
  const client = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
  backfillMonthTotals(client, { transactionsTable, aggregatesTable, user: arg("--user") }).then(
    (r) => console.log(`read ${r.scanned} items, ${r.transactions} counted transactions, put ${r.totals} month totals and ${r.untagged} untagged items`),
    (e) => {
      console.error((e as Error).name);
      process.exit(1);
    },
  );
}
