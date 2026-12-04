import type { ConnectionView } from "@/app/actions/connections";

/**
 * The stale-connection notice shown on every page (01-S09, FR-032/FR-033). It states how old
 * the email data is; individual figures carry no age of their own.
 */
export function staleNotice(connections: ConnectionView[]): string | null {
  // A disconnected connection has nothing left to stop (006 edge case).
  const stale = connections.find((c) => c.stale && c.connection.status !== "revoked");
  if (!stale || !stale.connection.lastSeenAt) return null;
  const date = new Date(stale.connection.lastSeenAt).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "America/Costa_Rica",
  });
  return `Bank emails stopped arriving on ${date}.`;
}
