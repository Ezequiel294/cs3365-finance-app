/**
 * The SC-001 data set (research R12, quickstart.md §3): records `--transactions` purchases dated
 * in the current month and `--budgets` budgets of mixed periods for one TEST user, through the
 * API's own TransactionService and BudgetService, so every spending slice is written as in
 * production. Writes run on 8 workers, each with its own account and its own categories, so no
 * two writes in flight touch the same item. It logs counts only. Use a test user only.
 *
 *   <aws-env> REFERENCE_TABLE=… TRANSACTIONS_TABLE=… INGESTION_TABLE=… AGGREGATES_TABLE=… RAW_BUCKET=… \
 *     npx tsx api/scripts/generate-budget-load.ts --user <sub> --transactions 5000 --budgets 20
 */
import type { BudgetPeriod } from "../../shared/types";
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

async function main() {
  const arg = (name: string) => {
    const i = process.argv.indexOf(name);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  const user = arg("--user");
  const total = Number(arg("--transactions") ?? 5000);
  const budgetCount = Number(arg("--budgets") ?? 20);
  if (!user || !/^synthetic-|^test-/.test(user)) {
    console.error("usage: generate-budget-load.ts --user <synthetic-… or test-… sub> [--transactions 5000] [--budgets 20]");
    process.exit(2);
  }
  const factory = new ServiceFactory();
  const today = factory.clock.today();
  const month = today.slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const accounts = await factory.accountService().list(user);
  const loadAccounts = [...accounts.filter((a) => a.name.startsWith("Load "))];
  for (let w = loadAccounts.length; w < WORKERS; w++) {
    loadAccounts.push(await factory.accountService().create(user, { name: `Load ${w + 1}`, bank: "BAC", currency: "CRC", cardLast4s: [] }));
  }
  const existing = new Set((await factory.referenceRepository().listBudgets(user)).map((b) => b.name));
  let budgets = 0;
  for (const b of loadBudgets(budgetCount, today)) {
    if (existing.has(b.name)) continue;
    await factory.budgetService().create(user, b);
    budgets += 1;
  }
  let written = 0;
  const started = Date.now();
  await Promise.all(
    Array.from({ length: WORKERS }, async (_, w) => {
      for (let n = w; n < total; n += WORKERS) {
        const p = loadPurchase(n, w, month, daysInMonth);
        await factory.transactionService().create(user, { accountId: loadAccounts[w].id, direction: "out", currency: "CRC", ...p });
        written += 1;
      }
    }),
  );
  console.log(`created ${budgets} budgets and ${written} purchases in ${Math.round((Date.now() - started) / 1000)} s`);
}

if (process.argv[1]?.endsWith("generate-budget-load.ts")) {
  main().catch((e) => {
    console.error((e as Error).name, (e as Error).message);
    process.exit(1);
  });
}
