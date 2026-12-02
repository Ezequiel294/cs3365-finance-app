import { listReview } from "@/app/actions/review";
import { PageHeader } from "@/app/ui/PageHeader";
import { ReviewInbox } from "./ReviewInbox";

export default async function ReviewPage({ searchParams }: PageProps<"/review">) {
  const { tab } = await searchParams;
  const list = await listReview();
  return (
    <>
      <PageHeader title="Review" />
      <ReviewInbox list={list} tab={typeof tab === "string" ? tab : "unparsed"} />
    </>
  );
}
