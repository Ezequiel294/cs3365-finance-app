import type { Liquidation } from "@shared/types";
import { CALC_TITLE, LIQUIDATION_TITLE, SELL_LEGEND, cashLine, holdingExitLine, negativeCashBanner, sellStatement, toBankLine, usd, withdrawalLine, youWouldReceive } from "@/app/lib/portfolio-labels";
import { SegmentedBar } from "@/app/ui/charts/SegmentedBar";
import { Disclosure } from "@/app/ui/Disclosure";
import { Section } from "@/app/ui/Section";

/**
 * "If I sold everything today" (class diagram §2d row 7; 07-S05): the headline, its statement,
 * per broker a bar of what reaches the bank and what the fees take (none when cash is
 * negative), and every deduction with its rule under "How this is calculated".
 */
export function LiquidationSection({ liquidation }: { liquidation: Liquidation }) {
  return (
    <Section title={LIQUIDATION_TITLE}>
      <p className="text-2xl font-semibold">{youWouldReceive(liquidation.totalCents)}</p>
      {liquidation.priceTime ? <p className="mb-3 text-sm text-text-secondary">{sellStatement(liquidation.priceTime)}</p> : null}
      {liquidation.brokers.map((b) => (
        <div key={b.brokerId} className="mb-3">
          <h3 className="mb-1 text-sm font-semibold">{b.brokerName}</h3>
          {b.negativeCash ? (
            <p role="status" className="text-sm">
              {negativeCashBanner(b.brokerName, b.cashCents)}
            </p>
          ) : (
            <SegmentedBar
              ariaLabel={`${b.brokerName}: what selling everything would bring`}
              parts={[
                { key: "bank", label: SELL_LEGEND.toBank, value: Math.max(0, b.netToBankCents), figures: usd(b.netToBankCents) },
                { key: "sell", label: SELL_LEGEND.sellFees, value: b.sellFeesCents, figures: usd(b.sellFeesCents) },
                { key: "withdraw", label: SELL_LEGEND.withdrawalFee, value: b.withdrawalFeeCents, figures: usd(b.withdrawalFeeCents) },
              ]}
            />
          )}
        </div>
      ))}
      <Disclosure summary={CALC_TITLE}>
        {liquidation.brokers.map((b) => (
          <ul key={b.brokerId} className="mb-2 flex flex-col gap-1 text-xs">
            {b.holdings.map((h) => (
              <li key={h.ticker}>{holdingExitLine(h)}</li>
            ))}
            <li>{cashLine(b.cashCents)}</li>
            <li>{withdrawalLine(b)}</li>
            <li className="font-medium">{toBankLine(b.brokerName, b.netToBankCents)}</li>
          </ul>
        ))}
        <p className="text-xs font-semibold">{youWouldReceive(liquidation.totalCents)}</p>
      </Disclosure>
    </Section>
  );
}
