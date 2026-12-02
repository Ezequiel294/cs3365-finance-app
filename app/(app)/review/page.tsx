import { listAccounts } from "@/app/actions/accounts";
import { listReview } from "@/app/actions/review";
import { PageHeader } from "@/app/ui/PageHeader";
import { ReviewInbox } from "./ReviewInbox";

export default async function ReviewPage({ searchParams }: PageProps<"/review">) {
  const { tab } = await searchParams;
  const [list, accounts] = await Promise.all([listReview(), listAccounts()]);
  return (
    <>
      <PageHeader title="Review" />
      <ReviewInbox list={list} accounts={accounts} tab={typeof tab === "string" ? tab : "unparsed"} />
    </>
  );
}
