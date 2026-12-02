import { listConnections } from "@/app/actions/connections";
import { EmptyState } from "@/app/ui/EmptyState";
import { PageHeader } from "@/app/ui/PageHeader";
import { Section } from "@/app/ui/Section";
import { StatusBadge } from "@/app/ui/StatusBadge";
import { GmailActions } from "./GmailActions";

function statusLabel(status: string, stale: boolean): { label: string; tone: "good" | "neutral" | "critical" } {
  if (stale) return { label: "Stopped", tone: "critical" };
  if (status === "active") return { label: "Working", tone: "good" };
  if (status === "pending") return { label: "Waiting for the first email", tone: "neutral" };
  return { label: "Disconnected", tone: "neutral" };
}

function dateTime(iso?: string): string {
  if (!iso) return "No email received yet";
  return `Last email received ${new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Costa_Rica" })}`;
}

/**
 * The Connections page (class diagram 2d), without the last-7-days tiles (research R2). Rendered
 * on the server; GmailActions holds the buttons, dialogs, and the one-time key.
 */
export default async function ConnectionsPage({ searchParams }: PageProps<"/connections">) {
  const { reconnect } = await searchParams;
  const connections = await listConnections();
  const active = connections.find((c) => c.connection.status !== "revoked");
  const past = connections.filter((c) => c.connection.status === "revoked");
  const s = active ? statusLabel(active.connection.status, active.stale) : undefined;

  return (
    <>
      <PageHeader title="Connections" subtitle="The only access the app has is the key your Gmail script uses. It never sees your Gmail or bank password." />
      <div className="flex flex-col gap-6">
        {active && s ? (
          <Section title="Gmail connection">
            <StatusBadge label={s.label} tone={s.tone} />
            <p className="mt-2 text-sm text-text-secondary">{dateTime(active.connection.lastSeenAt)}</p>
            <p className="mt-1 text-sm text-text-secondary">Reads only the BAC and Banco Nacional alert emails your script forwards.</p>
          </Section>
        ) : (
          <EmptyState
            title="Bank emails can file themselves"
            body="A small script in your own Google account forwards your bank's alert emails here. Statements and manual entry work without it."
          />
        )}
        {/* Always at this place in the tree, so the one-time key it shows survives the page
            re-rendering after Connect (the status above changes from empty to waiting). */}
        <GmailActions activeId={active?.connection.id} reconnect={reconnect === "1"} />

        {past.length ? (
          <details className="rounded-[8px] border border-border bg-surface p-4">
            <summary className="cursor-pointer text-sm font-medium">Past connections</summary>
            <ul className="mt-2 flex flex-col gap-1 text-sm text-text-secondary">
              {past.map((c) => (
                <li key={c.connection.id}>•••• {c.connection.tokenPrefix} · Disconnected</li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
    </>
  );
}
