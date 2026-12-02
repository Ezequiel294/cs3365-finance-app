import { listAccounts } from "@/app/actions/accounts";
import { AccountsClient } from "./AccountsClient";

export default async function AccountsPage() {
  const accounts = await listAccounts();
  return <AccountsClient accounts={accounts} />;
}
