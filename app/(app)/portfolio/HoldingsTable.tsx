import type { CashBalance, HoldingValue } from "@shared/types";
import { unitsText, usd } from "@/app/lib/portfolio-labels";
import { DataTable } from "@/app/ui/DataTable";

type Row = { key: string; holding?: HoldingValue; cash?: CashBalance };

/** Each holding with its broker, units, and what was paid, then a cash row per broker (FR-022). */
export function HoldingsTable({ holdings, cash }: { holdings: HoldingValue[]; cash: CashBalance[] }) {
  const rows: Row[] = [
    ...holdings.map((h) => ({ key: `${h.holding.brokerId}#${h.holding.ticker}`, holding: h })),
    ...cash.map((c) => ({ key: `cash#${c.brokerId}`, cash: c })),
  ];
  return (
    <DataTable
      caption="Holdings"
      rowKey={(r) => r.key}
      rows={rows}
      columns={[
        {
          key: "holding",
          header: "Holding",
          render: (r) =>
            r.holding ? (
              <span>
                <span className="font-semibold">{r.holding.holding.ticker}</span>
                {r.holding.holding.name ? <span className="block text-xs text-text-secondary">{r.holding.holding.name}</span> : null}
              </span>
            ) : (
              <span>Cash at {r.cash!.brokerName}</span>
            ),
        },
        { key: "broker", header: "Broker", render: (r) => (r.holding ? r.holding.brokerName : r.cash!.brokerName) },
        { key: "units", header: "Units", align: "right", render: (r) => (r.holding ? unitsText(r.holding.holding.quantityE8) : "") },
        { key: "paid", header: "Paid", align: "right", render: (r) => (r.holding ? usd(r.holding.holding.costBasisCents) : usd(r.cash!.balanceCents)) },
      ]}
    />
  );
}
