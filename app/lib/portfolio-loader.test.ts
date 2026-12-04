import { beforeEach, describe, expect, it, vi } from "vitest";

// 007 T077: the Portfolio page's reads (research R7): the valuation before the selling
// estimate, so prices are refreshed once; the brokers, transactions, and flows in parallel.
const order: string[] = [];
const pending = new Map<string, () => void>();
const read = (name: string, value: unknown) =>
  vi.fn(() => {
    order.push(`start ${name}`);
    return new Promise((resolve) => pending.set(name, () => (order.push(`end ${name}`), resolve(value))));
  });
const actions = {
  listBrokers: read("brokers", ["b"]),
  listInvestments: read("transactions", ["t"]),
  getFlows: read("flows", ["f"]),
  getValuation: read("valuation", { v: 1 }),
  getLiquidation: read("liquidation", { l: 1 }),
};
vi.mock("@/app/actions/investments", () => actions);
const { loadPortfolio } = await import("./portfolio-loader");
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  order.length = 0;
  pending.clear();
});

describe("loadPortfolio (app/lib/portfolio-loader)", () => {
  it("asks for the selling estimate only after the valuation answered, and the rest in parallel with both", async () => {
    const p = loadPortfolio();
    await flush();
    expect(order).toEqual(expect.arrayContaining(["start brokers", "start transactions", "start flows", "start valuation"]));
    expect(order).not.toContain("start liquidation");
    pending.get("valuation")!();
    await flush();
    expect(order).toContain("start liquidation");
    for (const name of ["liquidation", "brokers", "transactions", "flows"]) pending.get(name)!();
    expect(await p).toEqual({ brokers: ["b"], transactions: ["t"], flows: ["f"], valuation: { v: 1 }, liquidation: { l: 1 } });
    expect(actions.getFlows).toHaveBeenCalledWith(12);
  });
});
