import { describe, expect, it } from "vitest";
import {
  ASSET_CLASS_NAMES,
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
