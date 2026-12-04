import { FUTURE_DATE_MESSAGE, assetClassFixedMessage, saleTooLargeMessage } from "@shared/investments";
import { formatMoney } from "@shared/money";
import type { AssetClass, CommissionSource } from "@shared/types";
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
