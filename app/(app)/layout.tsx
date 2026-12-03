import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/actions/auth";
import { ToastProvider } from "@/app/ui/Toast";
import { QuickAddSlot } from "./QuickAddSlot";
import { ReviewNavSlot } from "./ReviewNavSlot";
import { StaleBannerSlot } from "./StaleBannerSlot";

/** AppShell: one layout for every signed-in route (class diagram 2b). */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <ToastProvider>
      <header className="sticky top-0 z-30 border-b border-border bg-surface">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-3 px-4">
          <Link href="/dashboard" className="inline-flex min-h-11 items-center text-base font-semibold">
            Finance App
          </Link>
          <div className="flex items-center gap-2">
            <Suspense fallback={null}>
              <QuickAddSlot />
            </Suspense>
            <Suspense fallback={null}>
              <ReviewNavSlot signOutAction={signOut} />
            </Suspense>
          </div>
        </div>
      </header>
      <Suspense fallback={null}>
        <StaleBannerSlot />
      </Suspense>
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 pt-6 pb-24 sm:pb-10">{children}</main>
    </ToastProvider>
  );
}
