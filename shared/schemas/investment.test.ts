import { describe, expect, it } from "vitest";
import { BrokerFees, FeeSchedule, InvestmentChanges, NewBroker, NewInvestmentTransaction } from "./investment";

// 007 T009: request schemas of contracts/api.md (FR-001, FR-002, FR-009).
const buy = { type: "BUY", brokerId: "b1", localDate: "2026-12-01", ticker: "vt", assetClass: "SECURITY", quantityE8: 65_330_000, grossCents: 10_122 };
const sell = { type: "SELL", brokerId: "b1", localDate: "2026-12-01", ticker: "vt", quantityE8: 30_000_000, grossCents: 5_000 };

const fields = (r: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  Object.fromEntries((r.error?.issues ?? []).map((i) => [String(i.path[0]), i.message]));

describe("NewInvestmentTransaction BUY and SELL", () => {
  it("normalizes the ticker: trimmed, upper-cased, / → -", () => {
    expect(NewInvestmentTransaction.parse({ ...buy, ticker: "  btc/usd " })).toMatchObject({ ticker: "BTC-USD" });
    expect(NewInvestmentTransaction.parse(sell)).toMatchObject({ type: "SELL", ticker: "VT" });
  });

  it("keeps an omitted fee omitted and a typed one as sent", () => {
    expect(NewInvestmentTransaction.parse(buy)).not.toHaveProperty("commissionCents");
    expect(NewInvestmentTransaction.parse({ ...buy, commissionCents: 0 })).toMatchObject({ commissionCents: 0 });
    expect(NewInvestmentTransaction.parse({ ...buy, name: "Vanguard Total World Stock Index Fund ETF" })).toMatchObject({ name: "Vanguard Total World Stock Index Fund ETF" });
  });

  it("refuses units of zero, a fraction of a hundred-millionth, or more than 9 × 10¹⁵", () => {
    for (const quantityE8 of [0, -1, 1.5, 9_000_000_000_000_001]) {
      const r = NewInvestmentTransaction.safeParse({ ...buy, quantityE8 });
      expect(r.success, String(quantityE8)).toBe(false);
      expect(fields(r)).toHaveProperty("quantityE8");
    }
    expect(NewInvestmentTransaction.safeParse({ ...buy, quantityE8: 9_000_000_000_000_000 }).success).toBe(true);
  });

  it("refuses a gross of zero, a negative fee, a bad date, an empty ticker, and an unknown asset class", () => {
    expect(fields(NewInvestmentTransaction.safeParse({ ...buy, grossCents: 0 }))).toHaveProperty("grossCents");
    expect(fields(NewInvestmentTransaction.safeParse({ ...buy, commissionCents: -1 }))).toHaveProperty("commissionCents");
    expect(fields(NewInvestmentTransaction.safeParse({ ...buy, localDate: "2026-02-30" }))).toHaveProperty("localDate");
    expect(fields(NewInvestmentTransaction.safeParse({ ...buy, ticker: "   " }))).toHaveProperty("ticker");
    expect(fields(NewInvestmentTransaction.safeParse({ ...buy, ticker: "A".repeat(21) }))).toHaveProperty("ticker");
    expect(fields(NewInvestmentTransaction.safeParse({ ...buy, assetClass: "BOND" }))).toHaveProperty("assetClass");
    expect(fields(NewInvestmentTransaction.safeParse({ ...buy, brokerId: "" }))).toHaveProperty("brokerId");
  });

  it("refuses an unknown type", () => {
    expect(NewInvestmentTransaction.safeParse({ ...buy, type: "SWAP" }).success).toBe(false);
  });
});

describe("InvestmentChanges", () => {
  it("needs at least one field besides version", () => {
    expect(InvestmentChanges.safeParse({ version: 1 }).success).toBe(false);
    expect(InvestmentChanges.parse({ quantityE8: 65_340_000, version: 1 })).toEqual({ quantityE8: 65_340_000, version: 1 });
    expect(InvestmentChanges.parse({ commissionCents: 0, version: 2 })).toEqual({ commissionCents: 0, version: 2 });
  });

  it("refuses a missing version and bad values", () => {
    expect(fields(InvestmentChanges.safeParse({ quantityE8: 1 }))).toHaveProperty("version");
    expect(fields(InvestmentChanges.safeParse({ quantityE8: 0, version: 1 }))).toHaveProperty("quantityE8");
    expect(fields(InvestmentChanges.safeParse({ localDate: "today", version: 1 }))).toHaveProperty("localDate");
  });
});

describe("NewBroker", () => {
  it("trims the name and defaults every fee to zero", () => {
    const zero = { flatCents: 0, percentBps: 0 };
    expect(NewBroker.parse({ name: "  Hapi " })).toEqual({
      name: "Hapi",
      fees: { deposit: zero, withdrawal: zero, buy: { security: zero, crypto: zero }, sell: { security: zero, crypto: zero } },
    });
  });

  it("refuses an empty name or one over 40 characters", () => {
    expect(fields(NewBroker.safeParse({ name: "  " }))).toEqual({ name: "Enter a name of 1 to 40 characters." });
    expect(fields(NewBroker.safeParse({ name: "x".repeat(41) }))).toEqual({ name: "Enter a name of 1 to 40 characters." });
    expect(NewBroker.safeParse({ name: "x".repeat(40) }).success).toBe(true);
  });
});

// 007 T052: the fee schedule, each fee refused by its own path (S3.4, FR-023).
describe("FeeSchedule and BrokerFees", () => {
  const zero = { flatCents: 0, percentBps: 0 };
  const fees = { deposit: { flatCents: 0, percentBps: 155 }, withdrawal: { flatCents: 2_500, percentBps: 0 }, buy: { security: { flatCents: 15, percentBps: 0 }, crypto: { flatCents: 0, percentBps: 100 } }, sell: { security: { flatCents: 15, percentBps: 0 }, crypto: { flatCents: 0, percentBps: 100 } } };

  it("accepts the six fees, a missing one as zero", () => {
    expect(FeeSchedule.parse(fees)).toEqual(fees);
    expect(FeeSchedule.parse({ deposit: { flatCents: 0, percentBps: 155 } }).sell.crypto).toEqual(zero);
    expect(BrokerFees.parse({ fees, version: 2 })).toEqual({ fees, version: 2 });
  });

  it("refuses a negative flat amount or a percentage of 100% or more with that fee's path", () => {
    const hundred = FeeSchedule.safeParse({ ...fees, sell: { ...fees.sell, crypto: { flatCents: 0, percentBps: 10_000 } } });
    expect(hundred.success).toBe(false);
    expect(hundred.error!.issues[0].path).toEqual(["sell", "crypto", "percentBps"]);
    const negative = BrokerFees.safeParse({ fees: { ...fees, withdrawal: { flatCents: -1, percentBps: 0 } }, version: 1 });
    expect(negative.error!.issues[0].path).toEqual(["fees", "withdrawal", "flatCents"]);
    expect(BrokerFees.safeParse({ fees }).success).toBe(false);
  });
});

// 007 T063: the DEPOSIT and WITHDRAWAL arms (FR-002; data-model.md InvestmentTransaction.amountCents).
describe("NewInvestmentTransaction DEPOSIT and WITHDRAWAL", () => {
  it("accept an amount above zero and an optional fee", () => {
    expect(NewInvestmentTransaction.parse({ type: "DEPOSIT", brokerId: "b1", localDate: "2026-12-01", amountCents: 30_000 })).toEqual({ type: "DEPOSIT", brokerId: "b1", localDate: "2026-12-01", amountCents: 30_000 });
    expect(NewInvestmentTransaction.parse({ type: "WITHDRAWAL", brokerId: "b1", localDate: "2026-12-01", amountCents: 50_000, commissionCents: 2_500 })).toMatchObject({ amountCents: 50_000, commissionCents: 2_500 });
  });

  it("refuse an amount of zero or less, or a missing one", () => {
    for (const amountCents of [0, -1, undefined]) {
      const r = NewInvestmentTransaction.safeParse({ type: "DEPOSIT", brokerId: "b1", localDate: "2026-12-01", amountCents });
      expect(fields(r)).toHaveProperty("amountCents");
    }
    expect(fields(NewInvestmentTransaction.safeParse({ type: "WITHDRAWAL", brokerId: "b1", localDate: "2026-12-01", amountCents: 0 }))).toHaveProperty("amountCents");
  });
});
