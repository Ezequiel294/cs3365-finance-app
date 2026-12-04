import { describe, expect, it } from "vitest";
import {
  ASSET_CLASS_NAMES,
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
