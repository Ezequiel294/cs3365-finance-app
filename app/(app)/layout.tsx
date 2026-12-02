import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/actions/auth";
import { ToastProvider } from "@/app/ui/Toast";
import { PrimaryNav, type NavItem } from "./PrimaryNav";
import { QuickAddSlot } from "./QuickAddSlot";

// Pages built in feature 001 only (research R2); each story adds its own item.
const PRIMARY: NavItem[] = [
  { label: "Transactions", href: "/transactions" },
];
const MORE: NavItem[] = [
  { label: "Accounts", href: "/accounts" },
  { label: "Import a statement", href: "/import" },
  { label: "Connections", href: "/connections" },
];

/** AppShell: one layout for every signed-in route (class diagram 2b). */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <ToastProvider>
      <header className="sticky top-0 z-30 border-b border-border bg-surface">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-3 px-4">
          <Link href="/" className="inline-flex min-h-11 items-center text-base font-semibold">
            Finance App
          </Link>
          <div className="flex items-center gap-2">
            <Suspense fallback={null}>
              <QuickAddSlot />
            </Suspense>
            <PrimaryNav primary={PRIMARY} more={MORE} signOutAction={signOut} />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 pt-6 pb-24 sm:pb-10">{children}</main>
    </ToastProvider>
  );
}
