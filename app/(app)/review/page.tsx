import { listAccounts } from "@/app/actions/accounts";
import { listReview } from "@/app/actions/review";
import { listCatalog } from "@/app/actions/catalog";
import { PageHeader } from "@/app/ui/PageHeader";
import { ReviewInbox } from "./ReviewInbox";

export default async function ReviewPage({ searchParams }: PageProps<"/review">) {
  const { tab } = await searchParams;
  const [list, accounts, catalog] = await Promise.all([listReview(), listAccounts(), listCatalog()]);
  return (
    <>
      <PageHeader title="Review" />
      <ReviewInbox list={list} accounts={accounts} catalog={catalog} tab={typeof tab === "string" ? tab : ""} />
    </>
  );
}
