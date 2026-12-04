import type { Broker, Holding, InvestmentTransaction } from "@shared/types";
import { investmentDate } from "@shared/investments";
import { TYPE_NAMES, feeCell, unitsText, usd } from "@/app/lib/portfolio-labels";
import { Badge } from "@/app/ui/Badge";
import { DataTable } from "@/app/ui/DataTable";
import { InvestmentRowActions } from "./InvestmentRowActions";

/** Every investment transaction, newest first, with its fee marked "edited" when typed (FR-010). */
export function InvestmentTable({ transactions, brokers, holdings, today }: { transactions: InvestmentTransaction[]; brokers: Broker[]; holdings: Pick<Holding, "brokerId" | "ticker" | "assetClass">[]; today: string }) {
  const names = new Map(brokers.map((b) => [b.id, b.name]));
  return (
    <DataTable
      caption="Investment transactions"
      rowKey={(t) => t.id}
      rows={transactions}
      columns={[
        { key: "date", header: "Date", render: (t) => investmentDate(t.localDate) },
        { key: "type", header: "Type", render: (t) => <Badge>{TYPE_NAMES[t.type]}</Badge> },
        { key: "broker", header: "Broker", render: (t) => names.get(t.brokerId) ?? "" },
        { key: "holding", header: "Holding", render: (t) => t.ticker ?? "" },
        { key: "units", header: "Units", align: "right", render: (t) => (t.quantityE8 ? unitsText(t.quantityE8) : "") },
        { key: "amount", header: "Amount", align: "right", render: (t) => usd(t.grossCents ?? t.amountCents ?? 0) },
        {
          key: "fee",
          header: "Fee",
          align: "right",
          render: (t) => {
            const f = feeCell(t);
            return (
              <span>
                {f.amount} {f.edited ? <Badge tone="muted">edited</Badge> : null}
              </span>
            );
          },
        },
      ]}
      rowAction={(t) => <InvestmentRowActions transaction={t} brokers={brokers} holdings={holdings} today={today} />}
    />
  );
}
