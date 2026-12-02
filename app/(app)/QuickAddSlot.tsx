import { listAccounts } from "@/app/actions/accounts";
import { QuickAddTransaction } from "./QuickAddTransaction";

/** Streams the quick-add button once the user's accounts are loaded (runtime data). */
export async function QuickAddSlot() {
  const accounts = await listAccounts();
  return <QuickAddTransaction accounts={accounts} />;
}
