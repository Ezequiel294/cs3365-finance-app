"use client";

import { BANK_NAMES, type Account, type ImportJob } from "@shared/types";
import { useRef, useState } from "react";
import { getImport, reportUploadFailed, startImport } from "@/app/actions/imports";
import { AccountDialog } from "@/app/(app)/accounts/AccountDialog";
import { pickerAccounts } from "@/app/lib/quick-add";
import { Button, ButtonLink } from "@/app/ui/Button";
import { DataTable } from "@/app/ui/DataTable";
import { EmptyState } from "@/app/ui/EmptyState";
import { StatTile } from "@/app/ui/StatTile";
import { StatusBadge } from "@/app/ui/StatusBadge";
import { Stepper } from "@/app/ui/Stepper";

const MIB = 1024 * 1024;
const HELP: Record<string, string> = {
  BAC: "In BAC online banking, open the account and download 'Transacciones del mes' as CSV.",
  BN: "In BN online banking, open 'Consulta de saldos' for the account and download it as CSV.",
};

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The import wizard (class diagram 2d "Import a statement"). */
export function ImportWizard({ accounts: fromPage }: { accounts: Account[] }) {
  const [step, setStep] = useState(0);
  // An account added from here (Edge Cases: no account) joins the list at once, selected.
  const [addedHere, setAddedHere] = useState<Account[]>([]);
  const [addingAccount, setAddingAccount] = useState(false);
  const accounts = pickerAccounts(fromPage, addedHere);
  const [chosenId, setAccountId] = useState("");
  const accountId = accounts.some((a) => a.id === chosenId) ? chosenId : (accounts[0]?.id ?? "");
  const [error, setError] = useState<string | undefined>();
  const [conflict, setConflict] = useState<string | undefined>();
  const [busy, setBusy] = useState<string | undefined>();
  const [job, setJob] = useState<ImportJob | undefined>();
  const fileInput = useRef<HTMLInputElement>(null);
  const account = accounts.find((a) => a.id === accountId);

  if (accounts.length === 0) {
    return (
      <>
        <EmptyState
          title="Add an account first"
          body="A statement imports into one of your accounts. Add it here, then choose the file."
          actions={<Button variant="primary" onClick={() => setAddingAccount(true)}>Add an account</Button>}
        />
        <AccountDialog
          open={addingAccount}
          onClose={() => setAddingAccount(false)}
          onSaved={(created) => {
            setAddingAccount(false);
            setAddedHere((list) => [...list, created]);
            setAccountId(created.id);
            setStep(0);
          }}
        />
      </>
    );
  }

  async function poll(id: string) {
    for (let i = 0; i < 60; i += 1) {
      const result = await getImport(id);
      if (result && (result.status === "DONE" || result.status === "FAILED")) {
        setJob(result);
        setBusy(undefined);
        setStep(2);
        return;
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
    setBusy(undefined);
    setError("The import is taking longer than expected. Check the Transactions page in a moment.");
  }

  async function onFile(file: File) {
    setError(undefined);
    setConflict(undefined);
    if (file.size < 1) {
      setError("The file is empty.");
      return;
    }
    if (file.size > MIB) {
      setError("The file is larger than 1 MB.");
      return;
    }
    setBusy("Uploading…");
    const bytes = await file.arrayBuffer();
    const sha256 = await sha256Hex(bytes);
    const started = await startImport({ accountId, fileName: file.name, sha256, size: file.size });
    if (!started.ok) {
      setBusy(undefined);
      if (started.code === "CONFLICT") setConflict((started.data?.importId as string) ?? "");
      else setError(started.message);
      return;
    }
    const form = new FormData();
    for (const [k, v] of Object.entries(started.data.upload.fields)) form.append(k, v);
    form.append("file", new Blob([bytes]));
    const res = await fetch(started.data.upload.url, { method: "POST", body: form }).catch(() => undefined);
    if (!res?.ok) {
      // Free the file's claim, so choosing the same file again is not refused as already imported.
      await reportUploadFailed(started.data.importId).catch(() => undefined);
      setBusy(undefined);
      setError("The file could not be uploaded. Try again.");
      return;
    }
    setBusy("Reading the statement…");
    await poll(started.data.importId);
  }

  return (
    <div>
      <Stepper steps={["Account", "File", "Result"]} current={step} />

      {step === 0 ? (
        <div className="flex flex-col gap-4">
          <label className="text-sm font-medium" htmlFor="import-account">
            Account
          </label>
          <select id="import-account" value={accountId} onChange={(e) => setAccountId(e.target.value)} className="w-full rounded-[6px] border border-border bg-surface px-3 py-2 min-h-11 sm:min-h-9">
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({BANK_NAMES[a.bank]}, {a.currency})
              </option>
            ))}
          </select>
          <Button variant="primary" onClick={() => setStep(1)}>
            Next
          </Button>
        </div>
      ) : null}

      {step === 1 ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text-secondary">{account ? HELP[account.bank] : ""}</p>
          <p className="text-xs text-text-secondary">CSV file, up to 1 MB. Amounts keep the statement&apos;s currency.</p>
          <label htmlFor="statement-file" className="text-sm font-medium">
            Statement file
          </label>
          <input
            id="statement-file"
            ref={fileInput}
            type="file"
            accept=".csv,text/csv"
            disabled={Boolean(busy)}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onFile(f);
            }}
            className="-mt-3 text-sm"
          />
          {busy ? <p className="text-sm" role="status">{busy}</p> : null}
          {error ? <p className="text-sm text-negative" role="alert">{error}</p> : null}
          {conflict !== undefined ? (
            <p className="text-sm" role="alert">
              This file was already imported.{" "}
              <ButtonLink href={`/import?id=${conflict}`} variant="link">
                See that import&apos;s result
              </ButtonLink>
            </p>
          ) : null}
          <Button variant="secondary" onClick={() => setStep(0)} disabled={Boolean(busy)}>
            Back
          </Button>
        </div>
      ) : null}

      {step === 2 && job ? <ImportResult job={job} onAgain={() => { setJob(undefined); setStep(0); }} /> : null}
    </div>
  );
}

function ImportResult({ job, onAgain }: { job: ImportJob; onAgain: () => void }) {
  if (job.status === "FAILED") {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-negative" role="alert">
          The statement could not be read: {job.failureReason} Nothing was imported.
        </p>
        <Button variant="primary" onClick={onAgain}>
          Choose another file
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Imported" value={job.imported} />
        <StatTile label="Between your accounts" value={job.transfers} />
        <StatTile label="Merged with existing" value={job.merged} />
        <StatTile label="Already imported" value={job.skipped} />
      </div>
      {job.checksum ? (
        job.checksum.ok ? (
          <StatusBadge label="Totals match the statement" tone="good" />
        ) : (
          <StatusBadge label="Totals do not match the statement" tone="warning" />
        )
      ) : null}
      {job.rowErrors.length ? (
        <DataTable
          caption="Rows that could not be read"
          rowKey={(r) => String(r.line)}
          rows={job.rowErrors}
          columns={[
            { key: "line", header: "Line", render: (r) => r.line },
            { key: "reason", header: "Reason", render: (r) => r.reason },
          ]}
        />
      ) : null}
      <div className="flex gap-2">
        <ButtonLink href="/transactions" variant="secondary">
          See the transactions
        </ButtonLink>
        <Button variant="primary" onClick={onAgain}>
          Import another
        </Button>
      </div>
    </div>
  );
}
