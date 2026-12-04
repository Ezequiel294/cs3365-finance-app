import type { Broker } from "@shared/types";
import { FEE_COLUMNS, feeRows } from "@/app/lib/portfolio-labels";
import { DataTable } from "@/app/ui/DataTable";
import { Section } from "@/app/ui/Section";
import { BrokerButton } from "./BrokerButton";

/** One section per broker with its six fees, read-only, and "Edit fees" (class diagram §2d). */
export function BrokerFeesTable({ brokers }: { brokers: Broker[] }) {
  return (
    <div className="flex flex-col gap-4">
      {brokers.map((b) => (
        <Section
          key={b.id}
          title={b.name}
          action={
            <BrokerButton variant="secondary" broker={b}>
              Edit fees
            </BrokerButton>
          }
        >
          <DataTable
            caption={`Fees at ${b.name}`}
            rowKey={(r) => r.key}
            rows={feeRows(b.fees)}
            columns={[
              { key: "label", header: "Fee", render: (r) => r.label },
              { key: "flat", header: FEE_COLUMNS[0], align: "right", render: (r) => r.flat },
              { key: "percent", header: FEE_COLUMNS[1], align: "right", render: (r) => r.percent },
            ]}
          />
        </Section>
      ))}
    </div>
  );
}
