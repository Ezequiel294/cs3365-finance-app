import Link from "next/link";
import { listConnections } from "@/app/actions/connections";
import { staleNotice } from "@/app/lib/stale-banner";

/** Streams the stale-connection banner shown on every page (01-S09). */
export async function StaleBannerSlot() {
  const connections = await listConnections().catch(() => []);
  const notice = staleNotice(connections);
  if (!notice) return null;
  return (
    <div role="status" className="border-b border-warning bg-warning/10 px-4 py-2 text-sm">
      <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-3">
        <span>{notice}</span>
        <Link href="/connections?reconnect=1" className="shrink-0 font-medium text-accent hover:underline">
          Reconnect
        </Link>
      </div>
    </div>
  );
}
