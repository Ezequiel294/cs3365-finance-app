import { EmptyState } from "@/app/ui/EmptyState";

/** `/` until the first story page exists (US1 makes it redirect to /accounts). */
export default function HomePage() {
  return (
    <EmptyState
      title="You're signed in"
      body="Your accounts and transactions will appear here. Sign out from the More menu."
    />
  );
}
