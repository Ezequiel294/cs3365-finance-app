"use client";

import { useState, useTransition } from "react";
import { connectGmail, revokeConnection, rotateGmail, type ConnectionView, type GmailSetup } from "@/app/actions/connections";
import { Button } from "@/app/ui/Button";
import { ConfirmDialog } from "@/app/ui/ConfirmDialog";
import { CopyField } from "@/app/ui/CopyField";
import { EmptyState } from "@/app/ui/EmptyState";
import { StatusBadge } from "@/app/ui/StatusBadge";
import { Section } from "@/app/ui/Section";
import { useToast } from "@/app/ui/Toast";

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

/** The Connections page body (class diagram 2d), without the last-7-days tiles (research R2). */
export function ConnectionsClient({ connections, reconnect }: { connections: ConnectionView[]; reconnect: boolean }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [setup, setSetup] = useState<GmailSetup | undefined>();
  const [confirm, setConfirm] = useState<"disconnect" | "replace" | undefined>(reconnect ? "replace" : undefined);
  const active = connections.find((c) => c.connection.status !== "revoked");
  const past = connections.filter((c) => c.connection.status === "revoked");

  function doConnect() {
    start(async () => {
      const r = await connectGmail();
      if (r.ok) setSetup(r.data);
      else toast(r.message, "negative");
    });
  }
  function doRotate() {
    if (!active) return;
    start(async () => {
      const r = await rotateGmail(active.connection.id);
      setConfirm(undefined);
      if (r.ok) setSetup(r.data);
      else toast(r.message, "negative");
    });
  }
  function doRevoke() {
    if (!active) return;
    start(async () => {
      const r = await revokeConnection(active.connection.id);
      setConfirm(undefined);
      if (r.ok) toast("Disconnected", "positive");
      else toast(r.message, "negative");
    });
  }

  return (
    <div className="flex flex-col gap-6">
      {active ? (
        <Section title="Gmail connection">
          {(() => {
            const s = statusLabel(active.connection.status, active.stale);
            return <StatusBadge label={s.label} tone={s.tone} />;
          })()}
          <p className="mt-2 text-sm text-text-secondary">{dateTime(active.connection.lastSeenAt)}</p>
          <p className="mt-1 text-sm text-text-secondary">Reads only the BAC and Banco Nacional alert emails your script forwards.</p>
          <div className="mt-4 flex gap-2">
            <Button variant="secondary" onClick={() => setConfirm("replace")}>Replace the key</Button>
            <Button variant="destructive" onClick={() => setConfirm("disconnect")}>Disconnect</Button>
          </div>
        </Section>
      ) : (
        <EmptyState
          title="Bank emails can file themselves"
          body="A small script in your own Google account forwards your bank's alert emails here. Statements and manual entry work without it."
          actions={<Button variant="primary" onClick={doConnect} pending={pending} pendingLabel="Connecting…">Connect Gmail</Button>}
        />
      )}

      {setup ? (
        <Section title="Finish setting up">
          <p className="mb-3 text-sm font-medium text-text"><span aria-hidden className="text-warning">◷ </span>This key is shown only once. Copy it now.</p>
          <CopyField label="Connection key" value={setup.token} />
          <ol className="mb-3 list-decimal pl-5 text-sm text-text-secondary">
            <li>Open script.google.com, create a project, and paste the script into Code.gs.</li>
            <li>In Project Settings, under Script properties, add INGEST_TOKEN with the key above.</li>
            <li>Choose the setup function, click Run, and approve the Gmail permissions.</li>
          </ol>
          <CopyField label="Script" value={setup.script} multiline />
        </Section>
      ) : null}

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

      <ConfirmDialog
        open={confirm === "disconnect"}
        onClose={() => setConfirm(undefined)}
        onConfirm={doRevoke}
        pending={pending}
        title="Disconnect Gmail?"
        consequence="New bank emails will stop arriving. Imported transactions stay."
        confirmLabel="Disconnect"
      />
      <ConfirmDialog
        open={confirm === "replace"}
        onClose={() => setConfirm(undefined)}
        onConfirm={active ? doRotate : doConnect}
        pending={pending}
        title="Replace the key?"
        consequence="The current key stops working at once. You will need to paste the new one into your script."
        confirmLabel="Replace the key"
      />
    </div>
  );
}
