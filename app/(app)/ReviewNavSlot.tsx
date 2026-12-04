import { listReview } from "@/app/actions/review";
import { NAV_ITEM } from "@/app/lib/portfolio-labels";
import { PrimaryNav, type NavItem } from "./PrimaryNav";

/** Streams the nav with the live review count badge (runtime data). */
export async function ReviewNavSlot({ signOutAction }: { signOutAction: () => Promise<void> }) {
  const review = await listReview().catch(() => ({ count: 0 }));
  const primary: NavItem[] = [
    { label: "Dashboard", href: "/dashboard", also: ["/cashflow"] },
    { label: "Transactions", href: "/transactions" },
    { label: "Review", href: "/review", badge: review.count || undefined },
    { label: "Budgets", href: "/budgets" },
    { label: NAV_ITEM, href: "/portfolio" },
  ];
  const more: NavItem[] = [
    { label: "Accounts", href: "/accounts" },
    { label: "Import a statement", href: "/import" },
    { label: "Connections", href: "/connections" },
    { label: "Settings", href: "/settings" },
  ];
  return <PrimaryNav primary={primary} more={more} signOutAction={signOutAction} />;
}
