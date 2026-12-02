import type { ImportJob } from "@shared/types";
import { DataTable } from "@/app/ui/DataTable";
import { StatTile } from "@/app/ui/StatTile";
import { StatusBadge } from "@/app/ui/StatusBadge";
import { ButtonLink } from "@/app/ui/Button";

/** Server-rendered result of a past import, opened from an "already imported" link (?id=). */
export function ResultView({ job }: { job: ImportJob }) {
  if (job.status === "FAILED") {
    return <p className="text-sm text-negative">The statement could not be read: {job.failureReason} Nothing was imported.</p>;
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
        job.checksum.ok ? <StatusBadge label="Totals match the statement" tone="good" /> : <StatusBadge label="Totals do not match the statement" tone="warning" />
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
      <ButtonLink href="/import" variant="primary">Import another</ButtonLink>
    </div>
  );
}
