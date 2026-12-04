import type { CashBalance, HoldingValue } from "@shared/types";
import { BREAKDOWN_TITLE, breakdownRow, breakdownTotal, marketTimeText, priceText, reasonText, staleAge, unitsText, usd } from "@/app/lib/portfolio-labels";
import { DataTable } from "@/app/ui/DataTable";
import { Disclosure } from "@/app/ui/Disclosure";
import { Delta } from "@/app/ui/Delta";
import { StatusBadge } from "@/app/ui/StatusBadge";

type Row = { key: string; holding?: HoldingValue; cash?: CashBalance };

/** "How this is worked out" (S4.11, research R10): each trade, its fee and why, and the total. */
function Breakdown({ h }: { h: HoldingValue }) {
  if (!h.trades.length) return null;
  return (
    <Disclosure summary={BREAKDOWN_TITLE}>
      <ul className="flex flex-col gap-1 text-xs">
        {h.trades.map((t) => (
          <li key={t.transactionId}>
            {t.localDate}: {breakdownRow(t)}
            {t.feeExplained ? <span className="block text-text-secondary">{t.feeExplained}</span> : null}
          </li>
        ))}
      </ul>
      {h.marketValueCents !== null ? <p className="mt-2 text-xs font-medium">{breakdownTotal(h.marketValueCents, h.holding.costBasisCents)}</p> : null}
    </Disclosure>
  );
}

function PriceCell({ h }: { h: HoldingValue }) {
  if (!h.price) return <span className="text-text-secondary">{reasonText({ ticker: h.holding.ticker, reason: h.unpricedReason ?? "MISSING" })}</span>;
  return (
    <span>
      {priceText(h.price.priceMicros)}
      <span className="block text-xs text-text-secondary">{marketTimeText(h.price.marketTime)}</span>
      {h.stale && h.staleAgeMinutes !== null ? <StatusBadge label={staleAge(h.staleAgeMinutes)} tone="warning" /> : null}
    </span>
  );
}

/**
 * Each holding with its broker, units, what was paid, its price with the market time, value, and
 * gain, then a cash row per broker (FR-022). A stale price shows its age; no price, its reason.
 */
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
                <Breakdown h={r.holding} />
              </span>
            ) : (
              <span>Cash at {r.cash!.brokerName}</span>
            ),
        },
        { key: "broker", header: "Broker", render: (r) => (r.holding ? r.holding.brokerName : r.cash!.brokerName) },
        { key: "units", header: "Units", align: "right", render: (r) => (r.holding ? unitsText(r.holding.holding.quantityE8) : "") },
        { key: "paid", header: "Paid", align: "right", render: (r) => (r.holding ? usd(r.holding.holding.costBasisCents) : "") },
        { key: "price", header: "Price", align: "right", render: (r) => (r.holding ? <PriceCell h={r.holding} /> : "") },
        { key: "value", header: "Value", align: "right", render: (r) => (r.holding ? (r.holding.marketValueCents !== null ? usd(r.holding.marketValueCents) : "—") : usd(r.cash!.balanceCents)) },
        {
          key: "gain",
          header: "Gain or loss",
          align: "right",
          render: (r) => (r.holding && r.holding.unrealizedGainCents !== null ? <Delta amountMinor={r.holding.unrealizedGainCents} currency="USD" bps={r.holding.gainBps ?? undefined} /> : ""),
        },
      ]}
    />
  );
}
