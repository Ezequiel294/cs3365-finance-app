import { getFlows, getLiquidation, getValuation, listBrokers, listInvestments } from "@/app/actions/investments";

/**
 * The Portfolio page's reads (research R7; contracts/api.md "Reads"): the valuation first,
 * which refreshes the prices, then the selling estimate, which reads the prices it just
 * stored; the brokers, transactions, and the last 12 months of flows in parallel with both.
 */
export async function loadPortfolio() {
  const others = Promise.all([listBrokers(), listInvestments(), getFlows(12)]);
  // Awaited below; this only keeps a failure that comes first from going unhandled meanwhile.
  others.catch(() => {});
  const valuation = await getValuation();
  const liquidation = await getLiquidation();
  const [brokers, transactions, flows] = await others;
  return { brokers, transactions, flows, valuation, liquidation };
}
