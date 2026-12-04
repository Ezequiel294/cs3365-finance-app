import type { InvestmentTransaction } from "@shared/types";
import { describe, expect, it } from "vitest";
import { SaleTooLargeError } from "../../src/errors";
import { HoldingCalculator } from "../../src/investments/holding-calculator";

// 007 T010: the replay of research R3 and R10, and the deltas of R4
// (S1.6–S1.9, FR-003, FR-005, FR-006; data-model.md Holding).
const KEY = { brokerId: "b1", ticker: "VT" };
let n = 0;
function trade(type: "BUY" | "SELL", localDate: string, quantityE8: number, grossCents: number, commissionCents = 0, id?: string): InvestmentTransaction {
  return {
    id: id ?? `01T${String(++n).padStart(3, "0")}`,
    brokerId: "b1",
    type,
    localDate,
    ticker: "VT",
    assetClass: "SECURITY",
    quantityE8,
    grossCents,
    commissionCents,
    commissionSource: "rule",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    version: 1,
  };
}

describe("HoldingCalculator.replay", () => {
  it("adds units and gross + fee of cost for each buy", () => {
    const { holding, steps } = HoldingCalculator.replay([trade("BUY", "2026-11-01", 65_330_000, 10_122, 15)], KEY);
    expect(holding).toEqual({ brokerId: "b1", ticker: "VT", assetClass: "SECURITY", quantityE8: 65_330_000, costBasisCents: 10_137, realizedGainCents: 0 });
    expect(steps).toEqual([
      expect.objectContaining({ type: "BUY", quantityE8: 65_330_000, grossCents: 10_122, commissionCents: 15, costChangeCents: 10_137, quantityAfterE8: 65_330_000, costBasisAfterCents: 10_137 }),
    ]);
  });

  it("removes the average cost on a sale, rounded half to even, and realizes gross − fee − cost removed", () => {
    // 3 units cost 1001 cents; selling 1 removes 333.67 → 334; gain 500 − 10 − 334 = 156.
    const trades = [trade("BUY", "2026-11-01", 300_000_000, 1_000, 1), trade("SELL", "2026-11-02", 100_000_000, 500, 10)];
    const { holding, steps } = HoldingCalculator.replay(trades, KEY);
    expect(holding).toMatchObject({ quantityE8: 200_000_000, costBasisCents: 667, realizedGainCents: 156 });
    expect(steps[1]).toMatchObject({ type: "SELL", costChangeCents: -334, realizedGainCents: 156, quantityAfterE8: 200_000_000, costBasisAfterCents: 667 });
    // Half a cent goes to the even neighbour: cost 5 for 2 units, sell 1 → 2.5 → 2.
    const half = HoldingCalculator.replay([trade("BUY", "2026-11-01", 200_000_000, 5), trade("SELL", "2026-11-02", 100_000_000, 3)], KEY);
    expect(half.holding).toMatchObject({ costBasisCents: 3, realizedGainCents: 1 });
  });

  it("removes all the cost on a sale of every unit", () => {
    const { holding } = HoldingCalculator.replay([trade("BUY", "2026-11-01", 65_330_000, 10_122, 15), trade("SELL", "2026-11-05", 65_330_000, 11_000, 15)], KEY);
    expect(holding).toMatchObject({ quantityE8: 0, costBasisCents: 0, realizedGainCents: 11_000 - 15 - 10_137 });
  });

  it("replays in date order, buys before sells on one date, then by id", () => {
    const sellFirstRecorded = trade("SELL", "2026-11-02", 100_000_000, 600, 0, "01A");
    const buySameDay = trade("BUY", "2026-11-02", 100_000_000, 500, 0, "01Z");
    const earlierBuy = trade("BUY", "2026-11-01", 100_000_000, 400, 0, "01M");
    const { steps } = HoldingCalculator.replay([sellFirstRecorded, buySameDay, earlierBuy], KEY);
    expect(steps.map((s) => s.transactionId)).toEqual(["01M", "01Z", "01A"]);
    const ids = HoldingCalculator.replay([trade("BUY", "2026-11-01", 1, 1, 0, "01C"), trade("BUY", "2026-11-01", 1, 1, 0, "01B")], KEY).steps.map((s) => s.transactionId);
    expect(ids).toEqual(["01B", "01C"]);
  });

  it("refuses a sale larger than the units held on its date, even when today's units would cover it", () => {
    const backDated = trade("SELL", "2026-11-01", 50_000_000, 500, 0, "01SALE");
    const laterBuy = trade("BUY", "2026-11-10", 100_000_000, 1_000);
    let error: unknown;
    try {
      HoldingCalculator.replay([laterBuy, backDated], KEY);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(SaleTooLargeError);
    const e = error as SaleTooLargeError;
    expect(e.status).toBe(409);
    expect(e.code).toBe("SALE_TOO_LARGE");
    expect(e.extra).toEqual({ sale: { id: "01SALE", localDate: "2026-11-01", quantityE8: 50_000_000 } });
    expect(e.message).toBe("This would leave the sale of 0.5 units on Nov 1, 2026 larger than what you held on that date.");
    expect(() => HoldingCalculator.replay([trade("BUY", "2026-11-01", 100, 1), trade("SELL", "2026-11-01", 101, 1)], KEY)).toThrow(SaleTooLargeError);
  });

  it("is exact at 9 × 10¹⁵ units (BigInt)", () => {
    const max = 9_000_000_000_000_000;
    const { holding } = HoldingCalculator.replay([trade("BUY", "2026-11-01", max, 10_000_000), trade("SELL", "2026-11-02", 3_000_000_000_000_000, 1)], KEY);
    // 10,000,000 × 3e15 ÷ 9e15 = 3,333,333.33 → 3,333,333 removed.
    expect(holding).toMatchObject({ quantityE8: 6_000_000_000_000_000, costBasisCents: 6_666_667 });
  });

  it("gives steps that add up to the cost and the realized gain", () => {
    const trades = [
      trade("BUY", "2026-10-01", 123_456_789, 98_765, 15),
      trade("BUY", "2026-10-15", 33_333_333, 31_337, 15),
      trade("SELL", "2026-11-01", 77_777_777, 70_001, 15),
      trade("BUY", "2026-11-20", 1_000_000, 999, 15),
      trade("SELL", "2026-11-25", 50_000_000, 40_000, 15),
    ];
    const { holding, steps } = HoldingCalculator.replay(trades, KEY);
    expect(steps.reduce((s, x) => s + x.costChangeCents, 0)).toBe(holding!.costBasisCents);
    expect(steps.reduce((s, x) => s + (x.realizedGainCents ?? 0), 0)).toBe(holding!.realizedGainCents);
    expect(steps.at(-1)!.costBasisAfterCents).toBe(holding!.costBasisCents);
  });

  it("takes the asset class and the name from the first buy, and gives no holding without trades", () => {
    const first = { ...trade("BUY", "2026-11-01", 1, 1), assetClass: "CRYPTO" as const, name: "Bitcoin USD" };
    expect(HoldingCalculator.replay([first, trade("BUY", "2026-11-02", 1, 1)], KEY).holding).toMatchObject({ assetClass: "CRYPTO", name: "Bitcoin USD" });
    expect(HoldingCalculator.replay([], KEY).holding).toBeNull();
  });
});

describe("HoldingCalculator.cashDelta and monthDelta (research R4)", () => {
  it("a buy takes gross + fee from cash and adds gross and the fee to its month", () => {
    const b = trade("BUY", "2026-11-03", 65_330_000, 10_122, 15);
    expect(HoldingCalculator.cashDelta(b)).toBe(-10_137);
    expect(HoldingCalculator.monthDelta(b)).toEqual({ month: "2026-11", depositedCents: 0, withdrawnCents: 0, boughtCents: 10_122, soldCents: 0, commissionsCents: 15 });
  });

  it("a sale adds gross − fee to cash and adds gross and the fee to its month", () => {
    const s = trade("SELL", "2026-12-01", 30_000_000, 5_000, 15);
    expect(HoldingCalculator.cashDelta(s)).toBe(4_985);
    expect(HoldingCalculator.monthDelta(s)).toEqual({ month: "2026-12", depositedCents: 0, withdrawnCents: 0, boughtCents: 0, soldCents: 5_000, commissionsCents: 15 });
  });
});

// 007 T064: deposits and withdrawals (S4.3, S4.4, S4.6, S4.7, FR-007, FR-032; research R4).
describe("deposits and withdrawals", () => {
  const flow = (type: "DEPOSIT" | "WITHDRAWAL", amountCents: number, commissionCents: number): InvestmentTransaction => ({
    id: `01F${++n}`, brokerId: "b1", type, localDate: "2026-11-03", amountCents, commissionCents, commissionSource: "rule", createdAt: "x", updatedAt: "x", version: 1,
  });

  it("a deposit adds amount − fee to cash and its amount and fee to its month", () => {
    const d = flow("DEPOSIT", 30_000, 465);
    expect(HoldingCalculator.cashDelta(d)).toBe(29_535);
    expect(HoldingCalculator.monthDelta(d)).toEqual({ month: "2026-11", depositedCents: 30_000, withdrawnCents: 0, boughtCents: 0, soldCents: 0, commissionsCents: 465 });
  });

  it("a withdrawal takes its amount from cash and adds it and its fee to its month", () => {
    const w = flow("WITHDRAWAL", 50_000, 2_500);
    expect(HoldingCalculator.cashDelta(w)).toBe(-50_000);
    expect(HoldingCalculator.monthDelta(w)).toEqual({ month: "2026-11", depositedCents: 0, withdrawnCents: 50_000, boughtCents: 0, soldCents: 0, commissionsCents: 2_500 });
  });

  it("a deposit's fee is in no holding's cost: the replay ignores deposits and withdrawals", () => {
    const { holding } = HoldingCalculator.replay([flow("DEPOSIT", 30_000, 465), trade("BUY", "2026-11-04", 100_000_000, 20_000, 200), flow("WITHDRAWAL", 100, 0)], KEY);
    expect(holding).toMatchObject({ costBasisCents: 20_200, quantityE8: 100_000_000 });
  });
});
