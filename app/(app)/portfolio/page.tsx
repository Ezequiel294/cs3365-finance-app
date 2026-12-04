import { getFlows, getValuation, listBrokers, listInvestments } from "@/app/actions/investments";
import { costaRicaToday } from "@/app/lib/combined-estimate";
import { EMPTY_NO_BROKERS, EMPTY_NO_TRANSACTIONS, SOME_PRICES_OLDER, negativeCashBanner, pricesAsOf, unpricedBanner } from "@/app/lib/portfolio-labels";
import { StatusBadge } from "@/app/ui/StatusBadge";
import { EmptyState } from "@/app/ui/EmptyState";
import { PageHeader } from "@/app/ui/PageHeader";
import { Section } from "@/app/ui/Section";
import { Tabs } from "@/app/ui/Tabs";
import { BrokerButton } from "./BrokerButton";
import { BrokerFeesTable } from "./BrokerFeesTable";
import { PortfolioOverview } from "./PortfolioOverview";
import { InvestmentTable } from "./InvestmentTable";
import { RecordInvestmentButton } from "./RecordInvestmentButton";

const TABS = [
  { label: "Overview", value: "overview" },
  { label: "Transactions", value: "transactions" },
  { label: "Brokers and fees", value: "brokers" },
];

/**
 * Portfolio (class diagram §2d Portfolio, 07-S01): what is held at each broker, its units and
 * cost, and each broker's cash. Server-rendered; only the buttons that open the forms and the
 * row actions run in the browser (constitution III).
 */
export default async function PortfolioPage({ searchParams }: PageProps<"/portfolio">) {
  const params = await searchParams;
  const tab = TABS.some((t) => t.value === params.tab) ? String(params.tab) : "overview";
  const [brokers, transactions, valuation, flows] = await Promise.all([listBrokers(), listInvestments(), getValuation(), getFlows(12)]);
  const today = costaRicaToday();
  const held = valuation.holdings.map((h) => ({ brokerId: h.holding.brokerId, ticker: h.holding.ticker, assetClass: h.holding.assetClass }));
  const record = <RecordInvestmentButton brokers={brokers} holdings={held} today={today} />;

  if (!brokers.length) {
    return (
      <>
        <PageHeader title="Portfolio" />
        <EmptyState title={EMPTY_NO_BROKERS.title} body={EMPTY_NO_BROKERS.body} actions={<BrokerButton variant="primary">{EMPTY_NO_BROKERS.action}</BrokerButton>} />
      </>
    );
  }

  const negative = valuation.cash.filter((c) => c.balanceCents < 0);
  const stale = valuation.holdings.some((h) => h.stale);
  const subtitle = valuation.priceTime ? (
    <span className="inline-flex flex-wrap items-center gap-2">
      {pricesAsOf(valuation.priceTime)}
      {stale ? <StatusBadge label={SOME_PRICES_OLDER} tone="warning" /> : null}
    </span>
  ) : undefined;
  return (
    <>
      <PageHeader title="Portfolio" subtitle={subtitle} primaryAction={record}>
        <Tabs items={TABS} current={tab} basePath="/portfolio" label="Portfolio views" />
      </PageHeader>
      {negative.map((c) => (
        <p key={c.brokerId} role="status" className="mb-4 rounded-[6px] border border-warning bg-surface px-3 py-2 text-sm">
          {negativeCashBanner(c.brokerName, c.balanceCents)}
        </p>
      ))}
      {valuation.unpriced.length ? (
        <p role="status" className="mb-4 rounded-[6px] border border-warning bg-surface px-3 py-2 text-sm">
          {unpricedBanner(valuation.unpriced.map((u) => u.ticker))}
        </p>
      ) : null}
      {tab === "overview" ? (
        transactions.length === 0 ? (
          <EmptyState title={EMPTY_NO_TRANSACTIONS.title} body="" actions={record} />
        ) : (
          <PortfolioOverview valuation={valuation} brokerCount={brokers.length} flows={flows} />
        )
      ) : null}
      {tab === "transactions" ? (
        transactions.length === 0 ? (
          <EmptyState title={EMPTY_NO_TRANSACTIONS.title} body="" actions={record} />
        ) : (
          <Section title="Transactions">
            <InvestmentTable transactions={transactions} brokers={brokers} holdings={held} today={today} />
          </Section>
        )
      ) : null}
      {tab === "brokers" ? (
        <div className="flex flex-col gap-4">
          <div>
            <BrokerButton variant="secondary">Add a broker</BrokerButton>
          </div>
          <BrokerFeesTable brokers={brokers} />
        </div>
      ) : null}
    </>
  );
}
