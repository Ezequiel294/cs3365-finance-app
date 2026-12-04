import type { InvestmentMonth, Liquidation, Valuation } from "@shared/types";
import { FLOWS, TILES, flowMonths, flowsSentence, holdingsCaption, onlyHolding, paidMarker, shareText, usd } from "@/app/lib/portfolio-labels";
import { BarList } from "@/app/ui/charts/BarList";
import { ColumnChart } from "@/app/ui/charts/ColumnChart";
import { SegmentedBar } from "@/app/ui/charts/SegmentedBar";
import { Delta } from "@/app/ui/Delta";
import { Section } from "@/app/ui/Section";
import { StatTile } from "@/app/ui/StatTile";
import { HoldingsTable } from "./HoldingsTable";
import { LiquidationSection } from "./LiquidationSection";

const signed = (cents: number) => `${cents < 0 ? "−" : "+"}${usd(Math.abs(cents))}`;

/**
 * The Overview tab: the tiles, "What I hold", "Value against what I paid", the holdings, "If I
 * sold everything today", and "What I have put in" (class diagram §2d rows 3–7; S4.9, S4.10, 07-S05).
 */
export function PortfolioOverview({ valuation, liquidation, brokerCount, flows }: { valuation: Valuation; liquidation: Liquidation; brokerCount: number; flows: InvestmentMonth[] }) {
  const priced = valuation.holdings.filter((h) => h.marketValueCents !== null);
  const put = flowMonths(flows);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label={TILES.marketValue.label} value={usd(valuation.totalValueCents)} caption={holdingsCaption(valuation.holdings.length, brokerCount)} />
        <StatTile label={TILES.paid.label} value={usd(valuation.totalCostBasisCents)} caption={TILES.paid.caption} />
        <StatTile label={TILES.gain.label} value={<Delta amountMinor={valuation.unrealizedGainCents} currency="USD" bps={valuation.gainBps} />} caption={TILES.gain.caption} />
        <StatTile label={TILES.sold.label} value={usd(liquidation.totalCents)} caption={TILES.sold.caption} />
      </div>
      {priced.length ? (
        <Section title="What I hold">
          {priced.length === 1 ? (
            <p className="text-sm">{onlyHolding(priced[0].holding.ticker)}</p>
          ) : (
            <SegmentedBar
              ariaLabel="What I hold, by market value"
              parts={priced.map((h) => ({
                key: `${h.holding.brokerId}#${h.holding.ticker}`,
                label: `${h.holding.ticker}${h.holding.name ? ` · ${h.holding.name}` : ""}`,
                value: h.marketValueCents!,
                figures: `${usd(h.marketValueCents!)} · ${shareText(h.shareBps ?? 0)}`,
              }))}
            />
          )}
        </Section>
      ) : null}
      {priced.length ? (
        <Section title="Value against what I paid">
          <BarList
            rows={priced.map((h) => ({
              key: `${h.holding.brokerId}#${h.holding.ticker}`,
              label: h.holding.ticker,
              valueMinor: h.marketValueCents!,
              amount: usd(h.marketValueCents!),
              share: signed(h.unrealizedGainCents ?? 0),
              muted: false,
              noBar: h.marketValueCents! < 0,
              markerMinor: h.holding.costBasisCents,
              markerLabel: paidMarker(h.holding.costBasisCents),
            }))}
          />
        </Section>
      ) : null}
      <Section title="Holdings">
        <HoldingsTable holdings={valuation.holdings} cash={valuation.cash} />
      </Section>
      <LiquidationSection liquidation={liquidation} />
      {put.active ? (
        <Section title="What I have put in">
          {put.active < 3 ? (
            <p className="text-sm">{flowsSentence(put.depositedCents, put.feesCents)}</p>
          ) : (
            <>
              <ColumnChart
                ariaLabel={FLOWS.title}
                currency="USD"
                months={put.months.map((m) => m.month)}
                series={[
                  { label: "Deposited", seriesSlot: 1, valuesMinor: put.months.map((m) => m.depositedCents) },
                  { label: "Withdrawn", seriesSlot: 2, valuesMinor: put.months.map((m) => m.withdrawnCents) },
                ]}
              />
              <p className="mt-2 text-sm text-text-secondary">{FLOWS.caption(put.feesCents)}</p>
            </>
          )}
        </Section>
      ) : null}
    </div>
  );
}
