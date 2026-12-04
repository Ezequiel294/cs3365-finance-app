import { describe, expect, it } from "vitest";
import {
  ASSET_CLASS_NAMES,
  BREAKDOWN_TITLE,
  CALC_TITLE,
  TRANSACTION_REMOVED,
  removeConfirm,
  LIQUIDATION_TITLE,
  SELL_LEGEND,
  cashLine,
  holdingExitLine,
  sellStatement,
  toBankLine,
  withdrawalLine,
  youWouldReceive,
  FLOWS,
  breakdownRow,
  breakdownTotal,
  depositChoices,
  depositSaved,
  flowMonths,
  flowsSentence,
  netArrives,
  paidMarker,
  saleSaved,
  withdrawalSaved,
  BROKER_ADDED,
  FEE_COLUMNS,
  FEE_LABEL,
  FEES_SAVED,
  feeError,
  feeRows,
  SOME_PRICES_OLDER,
  TILES,
  holdingsCaption,
  onlyHolding,
  priceText,
  pricesAsOf,
  quoteHint,
  reasonText,
  staleAge,
  unpricedBanner,
  EMPTY_NO_BROKERS,
  EMPTY_NO_TRANSACTIONS,
  FUTURE_DATE,
  NAV_ITEM,
  PAGE_ERROR,
  TICKER_HINT,
  assetClassFixed,
  buySaved,
  feeCell,
  negativeCashBanner,
  saleTooLarge,
  unitsText,
} from "./portfolio-labels";

// 007 T019: the US1 lines of the Portfolio page (class diagram §2d Portfolio; contracts/api.md
// "Wording added").
describe("portfolio labels, US1", () => {
  it("the two empty states", () => {
    expect(EMPTY_NO_BROKERS).toEqual({
      title: "Start with your broker",
      body: "1. Add your broker and the fees it charges. 2. Record a deposit. 3. Record what you bought.",
      action: "Add a broker",
    });
    expect(EMPTY_NO_TRANSACTIONS).toEqual({ title: "No investments recorded yet", action: "Record a transaction" });
  });

  it("the ticker hint", () => {
    expect(TICKER_HINT).toBe("As shown on Yahoo Finance, for example VT, BTC-USD, VWRA.L");
  });

  it("units without trailing zeros", () => {
    expect(unitsText(65_330_000)).toBe("0.6533");
    expect(unitsText(271_234)).toBe("0.00271234");
  });

  it("the negative cash banner", () => {
    expect(negativeCashBanner("Test", -15_000)).toBe("Cash at Test is −$150.00. Record the deposits that paid for these buys.");
  });

  it("the buy saved toast", () => {
    expect(buySaved({ ticker: "VT", quantityE8: 65_330_000, grossCents: 10_122, commissionCents: 15 })).toBe("VT: 0.6533 units, cost $101.37 including $0.15 in fees");
  });

  it("the refusals", () => {
    expect(saleTooLarge(30_000_000, "2026-11-01")).toBe("This would leave the sale of 0.3 units on Nov 1, 2026 larger than what you held on that date.");
    expect(FUTURE_DATE).toBe("The date can't be after today.");
    expect(assetClassFixed("VT", "Hapi", "SECURITY")).toBe("VT at Hapi is held as stocks and ETFs.");
    expect(assetClassFixed("BTC-USD", "Hapi", "CRYPTO")).toBe("BTC-USD at Hapi is held as crypto.");
    expect(ASSET_CLASS_NAMES).toEqual({ SECURITY: "Stocks and ETFs", CRYPTO: "Crypto" });
  });

  it("a fee typed by the user is marked edited", () => {
    expect(feeCell({ commissionCents: 300, commissionSource: "manual" })).toEqual({ amount: "$3.00", edited: true });
    expect(feeCell({ commissionCents: 15, commissionSource: "rule" })).toEqual({ amount: "$0.15", edited: false });
  });

  it("the page error and the nav item", () => {
    expect(PAGE_ERROR).toEqual({ title: "The portfolio could not load.", retry: "Try again" });
    expect(NAV_ITEM).toBe("Portfolio");
  });
});

// 007 T044: the US2 lines (S2.1, S2.2, S2.4, S2.5, S2.8; class diagram §2d Portfolio).
describe("portfolio labels, US2", () => {
  it("'Prices as of {time}' in Costa Rica time with its date", () => {
    expect(pricesAsOf("2026-12-01T21:00:00.000Z")).toBe("Prices as of Dec 1, 3:00 PM");
    expect(pricesAsOf("2026-12-02T05:30:00.000Z")).toBe("Prices as of Dec 1, 11:30 PM");
  });

  it("the stale badge and its age", () => {
    expect(SOME_PRICES_OLDER).toBe("Some prices are older");
    expect(staleAge(20)).toBe("from 20 min ago");
    expect(staleAge(200)).toBe("from 3 h ago");
    expect(staleAge(3 * 24 * 60)).toBe("from 3 days ago");
  });

  it("the three reasons, and the unpriced banner", () => {
    expect(reasonText({ ticker: "VTX", reason: "NOT_FOUND" })).toBe("VTX is not a Yahoo Finance ticker");
    expect(reasonText({ ticker: "VT", reason: "UNAVAILABLE" })).toBe("Price service unavailable, retrying");
    expect(reasonText({ ticker: "VT", reason: "MISSING" })).toBe("Price service unavailable, retrying");
    expect(reasonText({ ticker: "ABC", reason: "UNSUPPORTED_CURRENCY", currency: "XYZ" })).toBe("Prices in XYZ are not supported");
    expect(unpricedBanner(["VTX"])).toBe("VTX could not be priced and are left out of the totals.");
    expect(unpricedBanner(["VTX", "ABC"])).toBe("VTX and ABC could not be priced and are left out of the totals.");
    expect(unpricedBanner(["A", "B", "C"])).toBe("A, B, and C could not be priced and are left out of the totals.");
  });

  it("the tile labels and captions", () => {
    expect(TILES).toEqual({
      marketValue: { label: "Market value" },
      paid: { label: "Paid, fees included", caption: "everything you paid to buy them" },
      gain: { label: "Gain or loss", caption: "before selling costs" },
      sold: { label: "If sold today", caption: "after fees, before taxes" },
    });
    expect(holdingsCaption(3, 2)).toBe("3 holdings at 2 brokers");
    expect(holdingsCaption(1, 1)).toBe("1 holding at 1 broker");
  });

  it("'{ticker} is your only holding.' and a price to the millionth", () => {
    expect(onlyHolding("VT")).toBe("VT is your only holding.");
    expect(priceText(155_120_000)).toBe("$155.12");
    expect(priceText(98_765_432_100)).toBe("$98,765.43");
    expect(priceText(4_321)).toBe("$0.004321");
  });
});

// 007 T056: the US3 lines (S3.1, S3.4, S3.6).
describe("portfolio labels, US3", () => {
  const fees = { deposit: { flatCents: 0, percentBps: 155 }, withdrawal: { flatCents: 2_500, percentBps: 0 }, buy: { security: { flatCents: 15, percentBps: 0 }, crypto: { flatCents: 0, percentBps: 100 } }, sell: { security: { flatCents: 15, percentBps: 0 }, crypto: { flatCents: 0, percentBps: 100 } } };

  it("the fee table's six rows and two columns", () => {
    expect(FEE_COLUMNS).toEqual(["Flat amount", "Percent"]);
    expect(feeRows(fees)).toEqual([
      { key: "deposit", label: "Deposit", flat: "$0.00", percent: "1.55%" },
      { key: "withdrawal", label: "Withdrawal", flat: "$25.00", percent: "0%" },
      { key: "buy.security", label: "Buy stocks and ETFs", flat: "$0.15", percent: "0%" },
      { key: "buy.crypto", label: "Buy crypto", flat: "$0.00", percent: "1%" },
      { key: "sell.security", label: "Sell stocks and ETFs", flat: "$0.15", percent: "0%" },
      { key: "sell.crypto", label: "Sell crypto", flat: "$0.00", percent: "1%" },
    ]);
  });

  it("the fee field, the toasts, and the field error naming the fee", () => {
    expect(FEE_LABEL).toBe("Fee (USD)");
    expect(BROKER_ADDED).toBe("Broker added");
    expect(FEES_SAVED).toBe("Fees saved");
    expect(feeError("fees.sell.crypto.percentBps")).toBe("Sell crypto: enter a percentage from 0 to 99.99.");
    expect(feeError("fees.withdrawal.flatCents")).toBe("Withdrawal: enter an amount of zero or more.");
  });
});

// 007 T068: the US4 lines (S4.1, S4.6, S4.7, S4.9–S4.11).
describe("portfolio labels, US4", () => {
  const month = (m: string, d = 0, w = 0, c = 0) => ({ month: m, depositedCents: d, withdrawnCents: w, boughtCents: 0, soldCents: 0, commissionsCents: c });

  it("the deposit choices and the line under the fee", () => {
    expect(depositChoices("Hapi")).toEqual({ sent: "The amount I sent from my bank", arrived: "The amount that arrived at Hapi" });
    expect(netArrives(29_535, "Hapi")).toBe("$295.35 arrives at Hapi");
  });

  it("the deposit, withdrawal, and sale toasts", () => {
    expect(depositSaved({ amountCents: 30_000, commissionCents: 465, cashCents: 29_535, brokerName: "Hapi" })).toBe("Deposit saved: $300.00 sent, $4.65 fee, $295.35 now in cash at Hapi");
    expect(withdrawalSaved({ amountCents: 50_000, commissionCents: 2_500 })).toBe("Withdrawal saved: $500.00 taken out, $25.00 fee, $475.00 to your bank");
    expect(saleSaved({ ticker: "VT", quantityE8: 30_000_000, grossCents: 4_800, commissionCents: 15 })).toBe("VT: sold 0.3 units for $48.00, $0.15 fee");
  });

  it("'Deposits and withdrawals by month', its caption, and the sentence under three months", () => {
    expect(FLOWS.title).toBe("Deposits and withdrawals by month");
    expect(FLOWS.caption(2_965)).toBe("Fees paid in this period: $29.65");
    expect(flowsSentence(40_000, 620)).toBe("You deposited $400.00 and paid $6.20 in fees so far. A chart appears after three months.");
  });

  it("flowMonths keeps the months from the first with a deposit or withdrawal and counts those with activity", () => {
    const r = flowMonths([month("2026-08"), month("2026-09", 0, 0, 15), month("2026-10", 10_000, 0, 155), month("2026-11"), month("2026-12", 0, 5_000, 2_500)]);
    expect(r.months.map((m) => m.month)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(r.active).toBe(2);
    expect(r.depositedCents).toBe(10_000);
    expect(r.feesCents).toBe(2_655);
    expect(flowMonths([month("2026-11"), month("2026-12")])).toEqual({ months: [], active: 0, depositedCents: 0, feesCents: 0 });
  });

  it("the 'Paid {amount}' marker and the breakdown's title, rows, and total", () => {
    expect(paidMarker(10_137)).toBe("Paid $101.37");
    expect(BREAKDOWN_TITLE).toBe("How this is worked out");
    expect(breakdownRow({ type: "BUY", quantityE8: 65_330_000, grossCents: 10_122, commissionCents: 15, costChangeCents: 10_137 })).toBe("Bought 0.6533 for $101.22 + $0.15 fee: cost + $101.37");
    expect(breakdownRow({ type: "SELL", quantityE8: 30_000_000, grossCents: 4_800, commissionCents: 15, costChangeCents: -4_669, realizedGainCents: 116 })).toBe("Sold 0.3 for $48.00 − $0.15 fee: cost − $46.69, gain $1.16");
    expect(breakdownTotal(12_000, 10_137)).toBe("Value $120.00 − paid $101.37 = $18.63");
    expect(breakdownTotal(9_000, 10_137)).toBe("Value $90.00 − paid $101.37 = −$11.37");
  });
});

// 007 T077: the US5 lines (S5.2–S5.4; class diagram §2d "Sell headline", "Sell legend").
describe("portfolio labels, US5", () => {
  it("the 'If sold today' tile, the section title, the headline, and the statement", () => {
    expect(TILES.sold).toEqual({ label: "If sold today", caption: "after fees, before taxes" });
    expect(LIQUIDATION_TITLE).toBe("If I sold everything today");
    expect(youWouldReceive(25_187)).toBe("You would receive $251.87");
    const iso = "2026-11-11T21:00:00.000Z";
    expect(sellStatement(iso)).toBe(`${pricesAsOf(iso)}. Before taxes. An estimate, not a recommendation.`);
  });

  it("the legend and the lines of 'How this is calculated'", () => {
    expect(SELL_LEGEND).toEqual({ toBank: "To your bank", sellFees: "Selling fees", withdrawalFee: "Withdrawal fee" });
    expect(CALC_TITLE).toBe("How this is calculated");
    expect(holdingExitLine({ ticker: "BTC-USD", marketValueCents: 310_400, sellFeeCents: 3_104, sellFeeExplained: "Hapi sell fee, crypto: 1% of $3,104.00 = $31.04", netCents: 307_296 })).toBe(
      "BTC-USD: $3,104.00 − $31.04 (Hapi sell fee, crypto: 1% of $3,104.00 = $31.04) = $3,072.96",
    );
    expect(cashLine(-15_000)).toBe("Cash: −$150.00");
    expect(withdrawalLine({ withdrawalFeeCents: 2_500, withdrawalFeeExplained: "Hapi withdrawal fee: $25.00 flat" })).toBe("Withdrawal fee: −$25.00 (Hapi withdrawal fee: $25.00 flat)");
    expect(withdrawalLine({ withdrawalFeeCents: 0, withdrawalFeeExplained: "Test withdrawal fee: $5.00 flat" })).toBe("Withdrawal fee: none, since nothing would be left to withdraw");
    expect(toBankLine("Hapi", 4_992_485)).toBe("To your bank from Hapi: $49,924.85");
  });
});

// 007 T084: the US6 lines (S6.1; contracts/api.md "Transactions tab").
describe("portfolio labels, US6", () => {
  it("the Remove confirmation and its toast", () => {
    expect(removeConfirm({ type: "DEPOSIT", amountCents: 30_000, localDate: "2026-11-02", brokerName: "Hapi" })).toEqual({
      title: "Remove this deposit?",
      consequence: "Deposit of $300.00 on Nov 2, 2026 at Hapi. Your holdings, cash, and figures will no longer count it.",
      confirmLabel: "Remove",
    });
    expect(removeConfirm({ type: "SELL", amountCents: 5_000, localDate: "2026-11-20", brokerName: "Hapi" }).title).toBe("Remove this sale?");
    expect(removeConfirm({ type: "BUY", amountCents: 10_122, localDate: "2026-11-20", brokerName: "Hapi" }).consequence).toMatch(/^Buy of \$101\.22 on /);
    expect(TRANSACTION_REMOVED).toBe("Transaction removed");
  });
});

// 007 T094 (analyze 2026-12-04 finding I1): the buy form's ticker hint carries the price's
// market time, and a stale price its age (FR-015, FR-017, SC-003).
describe("portfolio labels, the buy form's ticker hint (T094)", () => {
  const q = { symbol: "VT", name: "Vanguard Total World Stock ETF", instrumentType: "ETF", priceMicros: 154_940_000, marketTime: "2026-12-01T21:00:00.000Z" };

  it("a fresh price shows its market time with its date", () => {
    expect(quoteHint({ ...q, stale: false, staleAgeMinutes: null })).toBe("Vanguard Total World Stock ETF · ETF · $154.94 at Dec 1, 3:00 PM");
  });

  it("a stale price also shows its age, worded as on the Portfolio page", () => {
    expect(quoteHint({ ...q, stale: true, staleAgeMinutes: 200 })).toBe("Vanguard Total World Stock ETF · ETF · $154.94 at Dec 1, 3:00 PM · from 3 h ago");
    expect(quoteHint({ ...q, stale: true, staleAgeMinutes: 3 * 24 * 60 })).toBe("Vanguard Total World Stock ETF · ETF · $154.94 at Dec 1, 3:00 PM · from 3 days ago");
  });

  it("without a name, the symbol; under $1, the price to the millionth", () => {
    expect(quoteHint({ symbol: "SHIB-USD", instrumentType: "CRYPTOCURRENCY", priceMicros: 4_321, marketTime: "2026-12-02T05:30:00.000Z", stale: false, staleAgeMinutes: null })).toBe("SHIB-USD · CRYPTOCURRENCY · $0.004321 at Dec 1, 11:30 PM");
  });
});
