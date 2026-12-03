/**
 * The SC-001 data set (research R12, quickstart.md §3): records `--transactions` purchases dated
 * in the current month and `--budgets` budgets of mixed periods for one TEST user, through the
 * API's own TransactionService and BudgetService, so every rollup is written as in production.
 * With `--month <yyyy-mm>` (004 research R10) the purchases are dated across that month instead,
 * in both currencies and across categories and tags. Every counted transaction adds to its
 * month's TOTAL item, one per currency (004 research R1), so writes run on one worker per
 * currency, each with its own account, categories, and tags, and no two writes in flight touch
 * the same item: two with `--month`, one without it. It logs counts only. Use a test user only.
 *
 *   <aws-env> REFERENCE_TABLE=… TRANSACTIONS_TABLE=… INGESTION_TABLE=… AGGREGATES_TABLE=… RAW_BUCKET=… \
 *     npx tsx api/scripts/generate-budget-load.ts --user <sub> --transactions 5000 --budgets 20 [--month <yyyy-mm>]
 */
import type { BudgetPeriod, Currency } from "../../shared/types";
import { ServiceFactory } from "../src/factory";

const CATEGORIES = ["groceries", "eating-out", "transport", "fuel", "utilities", "phone-internet", "subscriptions", "clothing", "education", "entertainment", "travel", "health", "gifts-donations", "bank-fees", "other"];
const WORKERS = 8;

/** The budgets of the data set: every period, with filters over the categories, some with none. */
export function loadBudgets(count: number, today: string) {
  const periods: BudgetPeriod[] = ["WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY", "CUSTOM"];
  const year = today.slice(0, 4);
  return Array.from({ length: count }, (_, i) => {
    const period = periods[i % periods.length];
    return {
      name: `Load ${String(i + 1).padStart(2, "0")}`,
      currency: "CRC" as const,
      limitMinor: 100_000_000 + i * 1_000_000,
      period,
      ...(period === "CUSTOM" ? { startDate: `${year}-01-01`, endDate: `${year}-12-31` } : {}),
      categoryIds: i % 4 === 0 ? [] : [CATEGORIES[i % CATEGORIES.length], CATEGORIES[(i + 3) % CATEGORIES.length]],
      tagIds: [],
    };
  });
}

/** Purchase n: a day of the current month and a category owned by one worker. */
export function loadPurchase(n: number, worker: number, month: string, daysInMonth: number) {
  const mine = CATEGORIES.filter((_, i) => i % WORKERS === worker);
  return { localDate: `${month}-${String((n % daysInMonth) + 1).padStart(2, "0")}`, categoryId: mine[n % mine.length], amountMinor: 100_00 + (n % 997) * 100 };
}

/** With --month: one worker per currency (004 research R10). */
export const MONTH_WORKERS: Currency[] = ["CRC", "USD"];
const TAGS_PER_WORKER = 3;

/** Purchase n of worker w with --month: a day of the month, the worker's currency, categories, and tags (some untagged). */
export function loadMonthPurchase(n: number, worker: number, month: string, daysInMonth: number) {
  const mine = CATEGORIES.filter((_, i) => i % MONTH_WORKERS.length === worker);
  // k counts this worker's own purchases (n = worker, worker + 2, …).
  const k = Math.floor(n / MONTH_WORKERS.length);
  const tagIndexes = [[], [0], [1], [0, 2]][k % 4];
  const currency = MONTH_WORKERS[worker];
  return {
    localDate: `${month}-${String((k % daysInMonth) + 1).padStart(2, "0")}`,
    currency,
    categoryId: mine[k % mine.length],
    tagIndexes,
    amountMinor: currency === "CRC" ? 100_00 + (n % 997) * 100 : 100 + (n % 997) * 7,
  };
}

async function monthLoad(factory: ServiceFactory, user: string, total: number, month: string) {
  const [y, m] = month.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const accounts = await factory.accountService().list(user);
  const catalog = await factory.catalogService().list(user);
  const workers = await Promise.all(
    MONTH_WORKERS.map(async (currency) => {
      const name = `Load ${currency}`;
      const account = accounts.find((a) => a.name === name) ?? (await factory.accountService().create(user, { name, bank: "BAC", currency, cardLast4s: [] }));
      const tagIds: string[] = [];
      for (let t = 1; t <= TAGS_PER_WORKER; t++) {
        const tagName = `${name} ${t}`;
        tagIds.push((catalog.tags.find((x) => x.name === tagName) ?? (await factory.catalogService().createTag(user, tagName))).id);
      }
      return { account, tagIds };
    }),
  );
  let written = 0;
  await Promise.all(
    workers.map(async ({ account, tagIds }, w) => {
      for (let n = w; n < total; n += MONTH_WORKERS.length) {
        const { tagIndexes, ...p } = loadMonthPurchase(n, w, month, daysInMonth);
        await factory.transactionService().create(user, { accountId: account.id, direction: "out", ...p, tagIds: tagIndexes.map((i) => tagIds[i]) });
        written += 1;
      }
    }),
  );
  return written;
}

async function main() {
  const arg = (name: string) => {
    const i = process.argv.indexOf(name);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  const user = arg("--user");
  const total = Number(arg("--transactions") ?? 5000);
  const budgetCount = Number(arg("--budgets") ?? 20);
  const loadMonth = arg("--month");
  if (!user || !/^synthetic-|^test-/.test(user) || (loadMonth !== undefined && !/^\d{4}-(0[1-9]|1[0-2])$/.test(loadMonth))) {
    console.error("usage: generate-budget-load.ts --user <synthetic-… or test-… sub> [--transactions 5000] [--budgets 20] [--month yyyy-mm]");
    process.exit(2);
  }
  const factory = new ServiceFactory();
  const today = factory.clock.today();
  const month = today.slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const existing = new Set((await factory.referenceRepository().listBudgets(user)).map((b) => b.name));
  let budgets = 0;
  for (const b of loadBudgets(budgetCount, today)) {
    if (existing.has(b.name)) continue;
    await factory.budgetService().create(user, b);
    budgets += 1;
  }
  const started = Date.now();
  let written = 0;
  if (loadMonth) written = await monthLoad(factory, user, total, loadMonth);
  else {
    // 003's data set, on one worker: every purchase is in colones, so all share the month's TOTAL item.
    const accounts = await factory.accountService().list(user);
    const account = accounts.find((a) => a.name === "Load 1") ?? (await factory.accountService().create(user, { name: "Load 1", bank: "BAC", currency: "CRC", cardLast4s: [] }));
    for (let n = 0; n < total; n++) {
      const p = loadPurchase(n, n % WORKERS, month, daysInMonth);
      await factory.transactionService().create(user, { accountId: account.id, direction: "out", currency: "CRC", ...p });
      written += 1;
    }
  }
  console.log(`created ${budgets} budgets and ${written} purchases in ${Math.round((Date.now() - started) / 1000)} s`);
}

if (process.argv[1]?.endsWith("generate-budget-load.ts")) {
  main().catch((e) => {
    console.error((e as Error).name, (e as Error).message);
    process.exit(1);
  });
}
