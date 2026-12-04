"use client";

import { useState, useTransition } from "react";
import type { HeldEmails } from "@shared/types";
import { connectGmail, deleteHeldEmails, revokeConnection, rotateGmail, type GmailSetup } from "@/app/actions/connections";
import {
  ALREADY_DISCONNECTED,
  DELETE_NOW_FAILED,
  DISCONNECT_FAILED,
  deleteNowConsequence,
  deleteNowToast,
  disconnectConsequence,
  disconnectToast,
  showsDeleteNow,
} from "@/app/lib/access-labels";
import { Button } from "@/app/ui/Button";
import { ConfirmDialog } from "@/app/ui/ConfirmDialog";
import { CopyField } from "@/app/ui/CopyField";
import { Section } from "@/app/ui/Section";
import { useToast } from "@/app/ui/Toast";

/**
 * The client part of the Connections page: Connect, Replace the key, Disconnect, "Delete them
 * now", their confirmations, and the one-time setup panel. The connection's status, the held
 * count, and the past connections are rendered on the server (Constitution III). `held` is
 * `undefined` when the count could not be checked (006 research R7).
 */
export function GmailActions({ activeId, reconnect, held }: { activeId?: string; reconnect: boolean; held: HeldEmails | undefined }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [setup, setSetup] = useState<GmailSetup | undefined>();
  const [confirm, setConfirm] = useState<"disconnect" | "replace" | "delete" | undefined>(reconnect ? "replace" : undefined);

  function doConnect() {
    start(async () => {
      const r = await connectGmail();
      setConfirm(undefined);
      if (r.ok) setSetup(r.data);
      else toast(r.message, "negative");
    });
  }
  function doRotate() {
    if (!activeId) return;
    start(async () => {
      const r = await rotateGmail(activeId);
      setConfirm(undefined);
      if (r.ok) setSetup(r.data);
      else toast(r.message, "negative");
    });
  }
  function doRevoke() {
    if (!activeId) return;
    start(async () => {
      const r = await revokeConnection(activeId);
      setConfirm(undefined);
      if (r.ok) toast(disconnectToast(r.data), r.data.left === 0 ? "positive" : "negative");
      else if (r.code === "CONFLICT") toast(ALREADY_DISCONNECTED, "negative");
      else toast(DISCONNECT_FAILED, "negative");
    });
  }
  function doDeleteNow() {
    start(async () => {
      const r = await deleteHeldEmails();
      setConfirm(undefined);
      if (r.ok) toast(deleteNowToast(r.data), r.data.left === 0 ? "positive" : "negative");
      else toast(DELETE_NOW_FAILED, "negative");
    });
  }

  return (
    <>
      {activeId ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setConfirm("replace")}>Replace the key</Button>
          <Button variant="destructive" onClick={() => setConfirm("disconnect")}>Disconnect</Button>
          {showsDeleteNow(held) ? <Button variant="destructive" onClick={() => setConfirm("delete")}>Delete them now</Button> : null}
        </div>
      ) : (
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="primary" onClick={doConnect} pending={pending} pendingLabel="Connecting…">Connect Gmail</Button>
          {showsDeleteNow(held) ? <Button variant="destructive" onClick={() => setConfirm("delete")}>Delete them now</Button> : null}
        </div>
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

      <ConfirmDialog
        open={confirm === "disconnect"}
        onClose={() => setConfirm(undefined)}
        onConfirm={doRevoke}
        pending={pending}
        title="Disconnect Gmail?"
        consequence={disconnectConsequence(held?.count)}
        confirmLabel="Disconnect"
      />
      <ConfirmDialog
        open={confirm === "delete"}
        onClose={() => setConfirm(undefined)}
        onConfirm={doDeleteNow}
        pending={pending}
        title="Delete held emails?"
        consequence={deleteNowConsequence(held, Boolean(activeId))}
        confirmLabel="Delete them now"
      />
      <ConfirmDialog
        open={confirm === "replace"}
        onClose={() => setConfirm(undefined)}
        onConfirm={activeId ? doRotate : doConnect}
        pending={pending}
        title="Replace the key?"
        consequence="The current key stops working at once. You will need to paste the new one into your script."
        confirmLabel="Replace the key"
      />
    </>
  );
}
