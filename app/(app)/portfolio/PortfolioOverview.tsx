import type { Valuation } from "@shared/types";
import { TILES, holdingsCaption, onlyHolding, shareText, usd } from "@/app/lib/portfolio-labels";
import { SegmentedBar } from "@/app/ui/charts/SegmentedBar";
import { Delta } from "@/app/ui/Delta";
import { Section } from "@/app/ui/Section";
import { StatTile } from "@/app/ui/StatTile";
import { HoldingsTable } from "./HoldingsTable";

/** The Overview tab: the tiles, "What I hold", and the holdings (class diagram §2d rows 3, 4, 6). */
export function PortfolioOverview({ valuation, brokerCount }: { valuation: Valuation; brokerCount: number }) {
  const priced = valuation.holdings.filter((h) => h.marketValueCents !== null);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatTile label={TILES.marketValue.label} value={usd(valuation.totalValueCents)} caption={holdingsCaption(valuation.holdings.length, brokerCount)} />
        <StatTile label={TILES.paid.label} value={usd(valuation.totalCostBasisCents)} caption={TILES.paid.caption} />
        <StatTile label={TILES.gain.label} value={<Delta amountMinor={valuation.unrealizedGainCents} currency="USD" bps={valuation.gainBps} />} caption={TILES.gain.caption} />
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
      <Section title="Holdings">
        <HoldingsTable holdings={valuation.holdings} cash={valuation.cash} />
      </Section>
    </div>
  );
}
