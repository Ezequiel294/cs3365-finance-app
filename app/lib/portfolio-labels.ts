import { FUTURE_DATE_MESSAGE, assetClassFixedMessage, investmentDate, saleTooLargeMessage } from "@shared/investments";
import { formatMoney } from "@shared/money";
import { percentText } from "@shared/fees";
import type { AssetClass, CommissionSource, Fee, FeeSchedule, InvestmentMonth } from "@shared/types";
import { formatUnits } from "@shared/units";

/**
 * The Portfolio page's wording (class diagram §2d Portfolio; 007 contracts/api.md "Wording
 * added"), as pure functions so each line is tested.
 */

/** Dollars, as every investment figure is held (FR-042). */
export const usd = (cents: number, options: { signed?: boolean } = {}) => formatMoney(cents, "USD", options);

export const NAV_ITEM = "Portfolio";
export const PAGE_ERROR = { title: "The portfolio could not load.", retry: "Try again" };

export const EMPTY_NO_BROKERS = {
  title: "Start with your broker",
  body: "1. Add your broker and the fees it charges. 2. Record a deposit. 3. Record what you bought.",
  action: "Add a broker",
};
export const EMPTY_NO_TRANSACTIONS = { title: "No investments recorded yet", action: "Record a transaction" };

export const TICKER_HINT = "As shown on Yahoo Finance, for example VT, BTC-USD, VWRA.L";
export const FUTURE_DATE = FUTURE_DATE_MESSAGE;

/** The asset class as a form option or a table cell. */
export const ASSET_CLASS_NAMES: Record<AssetClass, string> = { SECURITY: "Stocks and ETFs", CRYPTO: "Crypto" };

export const TYPE_NAMES = { DEPOSIT: "Deposit", BUY: "Buy", SELL: "Sell", WITHDRAWAL: "Withdrawal" } as const;

/** Units with up to 8 decimals and no trailing zeros (FR-004). */
export const unitsText = (quantityE8: number) => formatUnits(quantityE8);

/** "Cash at {broker} is {amount}. Record the deposits that paid for these buys." */
export function negativeCashBanner(brokerName: string, balanceCents: number): string {
  return `Cash at ${brokerName} is ${usd(balanceCents)}. Record the deposits that paid for these buys.`;
}

/** "{ticker}: {units} units, cost {cost} including {fee} in fees" (FR-030). */
export function buySaved(t: { ticker: string; quantityE8: number; grossCents: number; commissionCents: number }): string {
  return `${t.ticker}: ${unitsText(t.quantityE8)} units, cost ${usd(t.grossCents + t.commissionCents)} including ${usd(t.commissionCents)} in fees`;
}

export const saleTooLarge = saleTooLargeMessage;
export const assetClassFixed = assetClassFixedMessage;

/** The fee cell of the Transactions tab: "edited" when the user typed it (FR-010). */
export function feeCell(t: { commissionCents: number; commissionSource: CommissionSource }): { amount: string; edited: boolean } {
  return { amount: usd(t.commissionCents), edited: t.commissionSource === "manual" };
}

// US2 (07-S02): prices, staleness, and the Overview's tiles.

const CR_TIME = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Costa_Rica" });

/** A market time in Costa Rica time with its date: "Dec 1, 3:00 PM" (FR-015). */
export function marketTimeText(iso: string): string {
  return CR_TIME.format(new Date(iso)).replace(/\u202f/g, " ");
}

/** The header subtitle (class diagram §2d row 1). */
export const pricesAsOf = (iso: string) => `Prices as of ${marketTimeText(iso)}`;

export const SOME_PRICES_OLDER = "Some prices are older";

/** "from {age} ago" for a stale price (FR-017). */
export function staleAge(minutes: number): string {
  if (minutes < 60) return `from ${minutes} min ago`;
  if (minutes < 48 * 60) return `from ${Math.floor(minutes / 60)} h ago`;
  return `from ${Math.floor(minutes / (24 * 60))} days ago`;
}

/** Why a holding has no price, in place of it (FR-018, FR-019). */
export function reasonText(u: { ticker: string; reason: string; currency?: string }): string {
  if (u.reason === "NOT_FOUND") return `${u.ticker} is not a Yahoo Finance ticker`;
  if (u.reason === "UNSUPPORTED_CURRENCY") return `Prices in ${u.currency ?? "this currency"} are not supported`;
  return "Price service unavailable, retrying";
}

function list(items: string[]): string {
  if (items.length <= 1) return items.join("");
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items.at(-1)}`;
}

/** "{tickers} could not be priced and are left out of the totals." */
export const unpricedBanner = (tickers: string[]) => `${list(tickers)} could not be priced and are left out of the totals.`;

export const TILES = {
  marketValue: { label: "Market value" },
  paid: { label: "Paid, fees included", caption: "everything you paid to buy them" },
  gain: { label: "Gain or loss", caption: "before selling costs" },
  sold: { label: "If sold today", caption: "after fees, before taxes" },
};

/** "{n} holdings at {m} brokers", the Market value caption. */
export function holdingsCaption(n: number, m: number): string {
  return `${n} ${n === 1 ? "holding" : "holdings"} at ${m} ${m === 1 ? "broker" : "brokers"}`;
}

/** "What I hold" with one holding draws no bar. */
export const onlyHolding = (ticker: string) => `${ticker} is your only holding.`;

/** A price: cents from $1 up, otherwise to the millionth (FR-042). */
export function priceText(priceMicros: number): string {
  if (priceMicros >= 1_000_000) return usd(Math.round(priceMicros / 10_000));
  return `$${(priceMicros / 1_000_000).toFixed(6).replace(/0+$/, "")}`;
}

/** A share in basis points as a percent: 2500 → "25%", 3333 → "33.3%". */
export function shareText(bps: number): string {
  const pct = bps / 100;
  return `${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`;
}

/**
 * The buy form's hint for a ticker it found: "{name} · {type} · {price} at {market time}", and
 * " · from {age} ago" when the price is stale (FR-015, FR-017; task T094).
 */
export function quoteHint(q: { symbol: string; name?: string; instrumentType: string; priceMicros: number; marketTime: string; stale: boolean; staleAgeMinutes: number | null }): string {
  const base = `${q.name ?? q.symbol} · ${q.instrumentType} · ${priceText(q.priceMicros)} at ${marketTimeText(q.marketTime)}`;
  return q.stale && q.staleAgeMinutes !== null ? `${base} · ${staleAge(q.staleAgeMinutes)}` : base;
}

// US3 (07-S03): the broker's six fees.

export const FEE_LABEL = "Fee (USD)";
export const BROKER_ADDED = "Broker added";
export const FEES_SAVED = "Fees saved";
export const FEE_COLUMNS = ["Flat amount", "Percent"];

/** The six fees in the order of the table and the form (class diagram §2d "Brokers and fees"). */
export const FEE_KINDS = [
  { key: "deposit", label: "Deposit" },
  { key: "withdrawal", label: "Withdrawal" },
  { key: "buy.security", label: "Buy stocks and ETFs" },
  { key: "buy.crypto", label: "Buy crypto" },
  { key: "sell.security", label: "Sell stocks and ETFs" },
  { key: "sell.crypto", label: "Sell crypto" },
] as const;

export type FeeKey = (typeof FEE_KINDS)[number]["key"];

/** The fee at a key of the schedule ("buy.crypto"). */
export function feeAt(fees: FeeSchedule, key: FeeKey): Fee {
  const [a, b] = key.split(".") as [keyof FeeSchedule, ("security" | "crypto")?];
  const v = fees[a] as Fee | { security: Fee; crypto: Fee };
  return b ? (v as { security: Fee; crypto: Fee })[b] : (v as Fee);
}

/** The read-only fee table of one broker. */
export function feeRows(fees: FeeSchedule): { key: FeeKey; label: string; flat: string; percent: string }[] {
  return FEE_KINDS.map(({ key, label }) => {
    const f = feeAt(fees, key);
    return { key, label, flat: usd(f.flatCents), percent: percentText(f.percentBps) };
  });
}

/** A refused fee, named: "Sell crypto: enter a percentage from 0 to 99.99." (S3.4). */
export function feeError(path: string): string {
  const key = path.replace(/^fees\./, "").replace(/\.(flatCents|percentBps)$/, "");
  const label = FEE_KINDS.find((k) => k.key === key)?.label ?? "This fee";
  return path.endsWith("percentBps") ? `${label}: enter a percentage from 0 to 99.99.` : `${label}: enter an amount of zero or more.`;
}

// US4 (07-S04): deposits, withdrawals, the monthly flows, and each holding's breakdown.

/** The two ways to enter a deposit (FR-027). */
export function depositChoices(brokerName: string): { sent: string; arrived: string } {
  return { sent: "The amount I sent from my bank", arrived: `The amount that arrived at ${brokerName}` };
}

/** Under the deposit fee: "{net} arrives at {broker}". */
export const netArrives = (netCents: number, brokerName: string) => `${usd(netCents)} arrives at ${brokerName}`;

/** "Deposit saved: {sent} sent, {fee} fee, {net} now in cash at {broker}" (FR-030). */
export function depositSaved(d: { amountCents: number; commissionCents: number; cashCents: number; brokerName: string }): string {
  return `Deposit saved: ${usd(d.amountCents)} sent, ${usd(d.commissionCents)} fee, ${usd(d.cashCents)} now in cash at ${d.brokerName}`;
}

/** "Withdrawal saved: {amount} taken out, {fee} fee, {net} to your bank". */
export function withdrawalSaved(w: { amountCents: number; commissionCents: number }): string {
  return `Withdrawal saved: ${usd(w.amountCents)} taken out, ${usd(w.commissionCents)} fee, ${usd(w.amountCents - w.commissionCents)} to your bank`;
}

/** "{ticker}: sold {units} units for {gross}, {fee} fee". */
export function saleSaved(t: { ticker: string; quantityE8: number; grossCents: number; commissionCents: number }): string {
  return `${t.ticker}: sold ${unitsText(t.quantityE8)} units for ${usd(t.grossCents)}, ${usd(t.commissionCents)} fee`;
}

export const FLOWS = {
  title: "Deposits and withdrawals by month",
  caption: (feesCents: number) => `Fees paid in this period: ${usd(feesCents)}`,
};

/** With fewer than three months of activity, a sentence in place of the chart (FR-031). */
export const flowsSentence = (depositedCents: number, feesCents: number) => `You deposited ${usd(depositedCents)} and paid ${usd(feesCents)} in fees so far. A chart appears after three months.`;

/**
 * The months the flows chart shows: from the first month with a deposit or withdrawal, with the
 * number of months that had one, and the deposits and fees of those months.
 */
export function flowMonths(rollups: InvestmentMonth[]): { months: InvestmentMonth[]; active: number; depositedCents: number; feesCents: number } {
  const has = (m: InvestmentMonth) => m.depositedCents > 0 || m.withdrawnCents > 0;
  const first = rollups.findIndex(has);
  const months = first < 0 ? [] : rollups.slice(first);
  return {
    months,
    active: months.filter(has).length,
    depositedCents: months.reduce((s, m) => s + m.depositedCents, 0),
    feesCents: months.reduce((s, m) => s + m.commissionsCents, 0),
  };
}

/** The cost marker of "Value against what I paid". */
export const paidMarker = (costCents: number) => `Paid ${usd(costCents)}`;

export const BREAKDOWN_TITLE = "How this is worked out";

/** One trade of a holding's breakdown (research R10). */
export function breakdownRow(s: { type: "BUY" | "SELL"; quantityE8: number; grossCents: number; commissionCents: number; costChangeCents: number; realizedGainCents?: number }): string {
  if (s.type === "BUY") return `Bought ${unitsText(s.quantityE8)} for ${usd(s.grossCents)} + ${usd(s.commissionCents)} fee: cost + ${usd(s.costChangeCents)}`;
  return `Sold ${unitsText(s.quantityE8)} for ${usd(s.grossCents)} − ${usd(s.commissionCents)} fee: cost − ${usd(-s.costChangeCents)}, gain ${usd(s.realizedGainCents ?? 0)}`;
}

/** "Value {value} − paid {cost} = {gain}". */
export const breakdownTotal = (valueCents: number, costCents: number) => `Value ${usd(valueCents)} − paid ${usd(costCents)} = ${usd(valueCents - costCents)}`;

// US5 (07-S05): the selling estimate (class diagram §2d "Sell headline", "Sell legend").

export const LIQUIDATION_TITLE = "If I sold everything today";
export const CALC_TITLE = "How this is calculated";
export const SELL_LEGEND = { toBank: "To your bank", sellFees: "Selling fees", withdrawalFee: "Withdrawal fee" };

export const youWouldReceive = (cents: number) => `You would receive ${usd(cents)}`;

/** The statement under the headline, with the oldest market time of the prices used (FR-035). */
export const sellStatement = (iso: string) => `${pricesAsOf(iso)}. Before taxes. An estimate, not a recommendation.`;

/** "{ticker}: {value} − {fee} ({rule}) = {net}" (FR-034). */
export function holdingExitLine(h: { ticker: string; marketValueCents: number; sellFeeCents: number; sellFeeExplained: string; netCents: number }): string {
  return `${h.ticker}: ${usd(h.marketValueCents)} − ${usd(h.sellFeeCents)} (${h.sellFeeExplained}) = ${usd(h.netCents)}`;
}

export const cashLine = (cents: number) => `Cash: ${usd(cents)}`;

/** The withdrawal fee with its rule, or why none is charged (S5.5). */
export function withdrawalLine(b: { withdrawalFeeCents: number; withdrawalFeeExplained: string }): string {
  if (!b.withdrawalFeeCents && b.withdrawalFeeExplained.endsWith(": none")) return `Withdrawal fee: ${usd(0)} (${b.withdrawalFeeExplained})`;
  if (!b.withdrawalFeeCents) return "Withdrawal fee: none, since nothing would be left to withdraw";
  return `Withdrawal fee: ${usd(-b.withdrawalFeeCents)} (${b.withdrawalFeeExplained})`;
}

export const toBankLine = (brokerName: string, cents: number) => `To your bank from ${brokerName}: ${usd(cents)}`;

// US6 (07-S07): removing a transaction (contracts/api.md "Transactions tab").

const TYPE_NOUNS = { DEPOSIT: "deposit", BUY: "buy", SELL: "sale", WITHDRAWAL: "withdrawal" } as const;

/** The Remove confirmation, naming the type, amount, date, and broker (S6.1). */
export function removeConfirm(t: { type: keyof typeof TYPE_NOUNS; amountCents: number; localDate: string; brokerName: string }): { title: string; consequence: string; confirmLabel: string } {
  const noun = TYPE_NOUNS[t.type];
  return {
    title: `Remove this ${noun}?`,
    consequence: `${noun[0].toUpperCase()}${noun.slice(1)} of ${usd(t.amountCents)} on ${investmentDate(t.localDate)} at ${t.brokerName}. Your holdings, cash, and figures will no longer count it.`,
    confirmLabel: "Remove",
  };
}

export const TRANSACTION_REMOVED = "Transaction removed";
