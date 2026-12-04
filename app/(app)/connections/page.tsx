import { getHeldEmails, listConnections } from "@/app/actions/connections";
import {
  DOESNT_HAVE,
  GMAIL_CAN_READ,
  GMAIL_RETENTION,
  MANUAL_CAN_READ,
  MANUAL_KEEPS,
  STATEMENT_CAN_READ,
  STATEMENT_KEEPS,
  SUBTITLE,
  heldLine,
  keyLine,
  pastConnectionLine,
} from "@/app/lib/access-labels";
import { ButtonLink } from "@/app/ui/Button";
import { Disclosure } from "@/app/ui/Disclosure";
import { EmptyState } from "@/app/ui/EmptyState";
import { PageHeader } from "@/app/ui/PageHeader";
import { Section } from "@/app/ui/Section";
import { StatusBadge } from "@/app/ui/StatusBadge";
import { lastContactLabel } from "@/app/lib/transaction-row";
import { GmailActions } from "./GmailActions";

function statusLabel(status: string, stale: boolean): { label: string; tone: "good" | "neutral" | "critical" } {
  if (stale) return { label: "Stopped", tone: "critical" };
  if (status === "active") return { label: "Working", tone: "good" };
  if (status === "pending") return { label: "Waiting for the first email", tone: "neutral" };
  return { label: "Disconnected", tone: "neutral" };
}

/** A "Can read" and a "Keeps" line of one way in (006 contracts/api.md "Connections page"). */
function WayIn({ canRead, keeps }: { canRead: string; keeps: string }) {
  return (
    <dl className="flex flex-col gap-2 text-sm">
      <div>
        <dt className="font-medium text-text">Can read</dt>
        <dd className="text-text-secondary">{canRead}</dd>
      </div>
      <div>
        <dt className="font-medium text-text">Keeps</dt>
        <dd className="text-text-secondary">{keeps}</dd>
      </div>
    </dl>
  );
}

/**
 * The Connections page (class diagram 2d, feature 006): every way data reaches the app, what
 * each keeps, and how to stop it. Rendered on the server; GmailActions holds the buttons,
 * dialogs, and the one-time key. The held count is read on its own, so a failed count never
 * stands between the user and Disconnect (research R7).
 */
export default async function ConnectionsPage({ searchParams }: PageProps<"/connections">) {
  const { reconnect } = await searchParams;
  const [connections, held] = await Promise.all([listConnections(), getHeldEmails()]);
  const active = connections.find((c) => c.connection.status !== "revoked");
  const past = connections.filter((c) => c.connection.status === "revoked");
  const s = active ? statusLabel(active.connection.status, active.stale) : undefined;
  const heldCount = held?.count;

  return (
    <>
      <PageHeader title="Connections" subtitle={SUBTITLE} />
      <div className="flex flex-col gap-6">
        {active && s ? (
          <Section title="Gmail connection">
            <StatusBadge label={s.label} tone={s.tone} />
            <p className="mt-2 text-sm text-text-secondary">{keyLine(active.connection.tokenPrefix)}</p>
            <p className="mt-1 text-sm text-text-secondary">{lastContactLabel(active.connection.lastSeenAt)}</p>
            <p className="mt-3 text-sm text-text-secondary">{GMAIL_CAN_READ}</p>
            <p className="mt-1 text-sm text-text">{heldLine(held)}</p>
            <p className="mt-1 text-sm text-text-secondary">{GMAIL_RETENTION}</p>
          </Section>
        ) : (
          <EmptyState
            title="Bank emails can file themselves"
            body={
              <>
                A small script in your own Google account forwards your bank&apos;s alert emails here. Statements and manual entry work without it.
                {heldCount === undefined || heldCount > 0 ? (
                  <span className="mt-2 block text-text">{heldLine(held)}</span>
                ) : null}
              </>
            }
          />
        )}
        {/* Always at this place in the tree, so the one-time key it shows survives the page
            re-rendering after Connect (the status above changes from empty to waiting). */}
        <GmailActions activeId={active?.connection.id} reconnect={reconnect === "1"} heldCount={heldCount} />

        <Section title="Statement import">
          <WayIn canRead={STATEMENT_CAN_READ} keeps={STATEMENT_KEEPS} />
          <div className="mt-3">
            <ButtonLink href="/import" variant="link">Import a statement</ButtonLink>
          </div>
        </Section>

        <Section title="Manual entry">
          <WayIn canRead={MANUAL_CAN_READ} keeps={MANUAL_KEEPS} />
        </Section>

        <Section title="What the app doesn't have">
          <ul className="flex flex-col gap-1 text-sm text-text-secondary">
            {DOESNT_HAVE.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Section>

        {past.length ? (
          <Disclosure summary="Past connections">
            <ul className="flex flex-col gap-1 text-sm text-text-secondary">
              {past.map((c) => (
                <li key={c.connection.id}>{pastConnectionLine(c.connection.tokenPrefix, c.connection.revokedAt)}</li>
              ))}
            </ul>
          </Disclosure>
        ) : null}
      </div>
    </>
  );
}
