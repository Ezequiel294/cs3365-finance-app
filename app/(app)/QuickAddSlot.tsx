import { listAccounts } from "@/app/actions/accounts";
import { listCatalog } from "@/app/actions/catalog";
import { QuickAddTransaction } from "./QuickAddTransaction";

/** Streams the quick-add button once the user's accounts are loaded (runtime data). */
export async function QuickAddSlot() {
  const [accounts, catalog] = await Promise.all([listAccounts(), listCatalog().catch(() => ({ categories: [], tags: [] }))]);
  return <QuickAddTransaction accounts={accounts} catalog={catalog} />;
}
