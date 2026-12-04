import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError, NotFoundError, SaleTooLargeError, ValidationError } from "../../src/errors";
import { InvestmentService } from "../../src/services/investment-service";
import { broker, FakeInvestmentDb, type FakeOp } from "../helpers/fake-investments";

// 007 T015: recording and correcting buys and sells (S1.2, S1.6–S1.11, FR-002, FR-003,
// FR-005–FR-013; research R3, R13, R14, R16).
const clock = { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" };
let db: FakeInvestmentDb;
let svc: InvestmentService;
let n = 0;

beforeEach(() => {
  n = 0;
  db = new FakeInvestmentDb();
  db.seedBroker("u1", broker("b1", "Hapi"));
  svc = new InvestmentService({ brokers: db, investments: db, holdings: db, writer: db, clock, newId: () => `01T${String(++n).padStart(3, "0")}` });
});

const buy = (over: Record<string, unknown> = {}) => ({ type: "BUY" as const, brokerId: "b1", localDate: "2026-11-02", ticker: "VT", assetClass: "SECURITY" as const, quantityE8: 65_330_000, grossCents: 10_122, ...over });
const sell = (over: Record<string, unknown> = {}) => ({ type: "SELL" as const, brokerId: "b1", localDate: "2026-11-20", ticker: "VT", quantityE8: 30_000_000, grossCents: 5_000, ...over });
const ops = (i = -1) => db.writes.at(i)!.map((o: FakeOp) => o.op);

async function rejects(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return e;
  }
  throw new Error("expected a rejection");
}

describe("record a buy or a sell", () => {
  it("writes the transaction, the replayed holding, the cash delta, and the month delta in one TransactWriteItems", async () => {
    const result = await svc.record("u1", buy());
    expect(db.writeCalls).toBe(1);
    expect(ops()).toEqual(["putTx", "putHolding", "cash", "month"]);
    expect(result.transaction).toMatchObject({ id: "01T001", type: "BUY", ticker: "VT", assetClass: "SECURITY", quantityE8: 65_330_000, grossCents: 10_122, commissionCents: 0, commissionSource: "rule", version: 1, createdAt: "2026-12-01T18:00:00.000Z" });
    expect(result.holding).toEqual({ brokerId: "b1", ticker: "VT", assetClass: "SECURITY", quantityE8: 65_330_000, costBasisCents: 10_122, realizedGainCents: 0, version: 1 });
    expect(db.cash.get("u1|b1")).toBe(-10_122);
    expect(db.months.get("u1|2026-11")).toEqual({ month: "2026-11", depositedCents: 0, withdrawnCents: 0, boughtCents: 10_122, soldCents: 0, commissionsCents: 0 });

    const s = await svc.record("u1", sell({ commissionCents: 15 }));
    expect(ops()).toEqual(["putTx", "putHolding", "cash", "month"]);
    expect(s.holding).toMatchObject({ quantityE8: 35_330_000, version: 2 });
    expect(db.cash.get("u1|b1")).toBe(-10_122 + 4_985);
  });

  it("stores an omitted fee from the broker's (zero) schedule as rule, and a typed one as manual", async () => {
    expect((await svc.record("u1", buy())).transaction).toMatchObject({ commissionCents: 0, commissionSource: "rule" });
    expect((await svc.record("u1", buy({ commissionCents: 300 }))).transaction).toMatchObject({ commissionCents: 300, commissionSource: "manual" });
    expect(db.holdings.get("u1|b1|VT")).toMatchObject({ costBasisCents: 10_122 * 2 + 300 });
  });

  it("refuses an unknown broker, or another user's", async () => {
    expect(await rejects(svc.record("u1", buy({ brokerId: "nope" })))).toBeInstanceOf(NotFoundError);
    expect(await rejects(svc.record("u2", buy()))).toBeInstanceOf(NotFoundError);
    expect(db.writeCalls).toBe(0);
  });

  it("refuses a date after today's Costa Rica date", async () => {
    const e = (await rejects(svc.record("u1", buy({ localDate: "2026-12-02" })))) as ValidationError;
    expect(e).toBeInstanceOf(ValidationError);
    expect(e.fields).toEqual({ localDate: "The date can't be after today." });
    await svc.record("u1", buy({ localDate: "2026-12-01" }));
  });

  it("refuses a buy with another asset class than the holding's, and gives a sale the holding's class", async () => {
    await svc.record("u1", buy());
    const e = (await rejects(svc.record("u1", buy({ assetClass: "CRYPTO" })))) as ValidationError;
    expect(e).toBeInstanceOf(ValidationError);
    expect(e.fields).toEqual({ assetClass: "VT at Hapi is held as stocks and ETFs." });
    const s = await svc.record("u1", sell({ assetClass: "CRYPTO" }));
    expect(s.transaction.assetClass).toBe("SECURITY");
  });

  it("refuses a sale larger than the units held on its date, and a sale with no holding", async () => {
    await svc.record("u1", buy({ localDate: "2026-11-10" }));
    const early = await rejects(svc.record("u1", sell({ localDate: "2026-11-01" })));
    expect(early).toBeInstanceOf(SaleTooLargeError);
    expect((early as SaleTooLargeError).extra).toEqual({ sale: { id: "01T002", localDate: "2026-11-01", quantityE8: 30_000_000 } });
    expect(await rejects(svc.record("u1", sell({ quantityE8: 100_000_000 })))).toBeInstanceOf(SaleTooLargeError);
    expect(await rejects(svc.record("u1", sell({ ticker: "BTC-USD" })))).toBeInstanceOf(SaleTooLargeError);
    expect(db.writes).toHaveLength(1);
  });

  it("replays once when another write changed the holding first, then answers 409", async () => {
    await svc.record("u1", buy());
    db.beforeWrite = (attempt) => {
      if (attempt === 2) db.holdings.get("u1|b1|VT")!.version += 1;
    };
    const ok = await svc.record("u1", buy({ localDate: "2026-11-03" }));
    expect(db.writeCalls).toBe(3);
    expect(ok.holding).toMatchObject({ quantityE8: 65_330_000 * 2, version: 3 });

    db.beforeWrite = () => {
      db.holdings.get("u1|b1|VT")!.version += 1;
    };
    expect(await rejects(svc.record("u1", buy({ localDate: "2026-11-04" })))).toBeInstanceOf(ConflictError);
    expect(db.writeCalls).toBe(5);
  });

  it("works with no price client: recording and correcting never ask for a price (FR-011)", () => {
    const source = readFileSync(fileURLToPath(new URL("../../src/services/investment-service.ts", import.meta.url)), "utf8");
    expect(source).not.toMatch(/prices\/|PriceClient|fetch\(/);
    const brokers = readFileSync(fileURLToPath(new URL("../../src/services/broker-service.ts", import.meta.url)), "utf8");
    expect(brokers).not.toMatch(/prices\/|PriceClient|fetch\(/);
  });

  it("writes only investment items: no MONTH#…#TOTAL, CAT#, TAG#, SLICE#, or CURRENCY# (FR-012, research R16)", async () => {
    await svc.record("u1", buy());
    await svc.record("u1", sell());
    const t = (await svc.list("u1"))[0];
    await svc.correct("u1", t.id, { quantityE8: 20_000_000, version: t.version });
    const kinds = new Set(db.writes.flat().map((o) => o.op));
    expect([...kinds].sort()).toEqual(["cash", "month", "putHolding", "putTx", "updateTx"]);
    const source = readFileSync(fileURLToPath(new URL("../../src/services/investment-service.ts", import.meta.url)), "utf8");
    expect(source).not.toMatch(/rollup|TransactionService|addItems|SLICE|CURRENCY#/i);
  });
});

describe("correct a buy or a sell", () => {
  it("replays the holding with the corrected units and keeps the stored fee", async () => {
    const { transaction: b } = await svc.record("u1", buy({ commissionCents: 15 }));
    const r = await svc.correct("u1", b.id, { quantityE8: 65_340_000, version: 1 });
    expect(r.transaction).toMatchObject({ quantityE8: 65_340_000, commissionCents: 15, commissionSource: "manual", version: 2, updatedAt: "2026-12-01T18:00:00.000Z" });
    expect(r.holding).toMatchObject({ quantityE8: 65_340_000, costBasisCents: 10_137, version: 2 });
    expect(ops()).toEqual(["updateTx", "putHolding"]);
  });

  it("moves the item and the month when the date changes, and adjusts cash by the difference", async () => {
    const { transaction: b } = await svc.record("u1", buy());
    await svc.correct("u1", b.id, { localDate: "2026-10-30", grossCents: 10_000, version: 1 });
    expect(ops()).toEqual(["deleteTx", "putTx", "putHolding", "cash", "month", "month"]);
    expect((await svc.list("u1"))[0]).toMatchObject({ localDate: "2026-10-30", grossCents: 10_000, version: 2 });
    expect(db.cash.get("u1|b1")).toBe(-10_000);
    expect(db.months.get("u1|2026-11")).toMatchObject({ boughtCents: 0 });
    expect(db.months.get("u1|2026-10")).toMatchObject({ boughtCents: 10_000 });
  });

  it("a typed fee on a correction is stored as manual", async () => {
    const { transaction: b } = await svc.record("u1", buy());
    const r = await svc.correct("u1", b.id, { commissionCents: 99, version: 1 });
    expect(r.transaction).toMatchObject({ commissionCents: 99, commissionSource: "manual" });
    expect(db.cash.get("u1|b1")).toBe(-10_221);
  });

  it("refuses a correction that would make a later sale too large, and changes nothing", async () => {
    const { transaction: b } = await svc.record("u1", buy());
    await svc.record("u1", sell());
    const before = db.writes.length;
    expect(await rejects(svc.correct("u1", b.id, { quantityE8: 10_000_000, version: 1 }))).toBeInstanceOf(SaleTooLargeError);
    expect(await rejects(svc.correct("u1", b.id, { localDate: "2026-11-25", version: 1 }))).toBeInstanceOf(SaleTooLargeError);
    expect(db.writes.length).toBe(before);
  });

  it("refuses a stale version, an unknown id, a future date, and a field of another type", async () => {
    const { transaction: b } = await svc.record("u1", buy());
    await svc.correct("u1", b.id, { quantityE8: 1, version: 1 });
    expect(await rejects(svc.correct("u1", b.id, { quantityE8: 2, version: 1 }))).toBeInstanceOf(ConflictError);
    expect(await rejects(svc.correct("u1", "nope", { quantityE8: 2, version: 1 }))).toBeInstanceOf(NotFoundError);
    expect(await rejects(svc.correct("u2", b.id, { quantityE8: 2, version: 2 }))).toBeInstanceOf(NotFoundError);
    const future = (await rejects(svc.correct("u1", b.id, { localDate: "2026-12-02", version: 2 }))) as ValidationError;
    expect(future.fields).toEqual({ localDate: "The date can't be after today." });
    const other = (await rejects(svc.correct("u1", b.id, { amountCents: 5, version: 2 }))) as ValidationError;
    expect(other).toBeInstanceOf(ValidationError);
    expect(other.fields).toHaveProperty("amountCents");
  });
});

describe("list", () => {
  it("returns every investment transaction newest first, the user's only", async () => {
    await svc.record("u1", buy({ localDate: "2026-11-02" }));
    await svc.record("u1", buy({ localDate: "2026-11-05" }));
    expect((await svc.list("u1")).map((t) => t.localDate)).toEqual(["2026-11-05", "2026-11-02"]);
    expect(await svc.list("u2")).toEqual([]);
  });
});

// 007 T054: fees from the broker's schedule, and the correction rule (S1.6, S3.2, S3.3, FR-009,
// FR-025; research R5).
describe("fees from the schedule", () => {
  const HAPI_FEES = { deposit: { flatCents: 0, percentBps: 155 }, withdrawal: { flatCents: 2_500, percentBps: 0 }, buy: { security: { flatCents: 15, percentBps: 0 }, crypto: { flatCents: 0, percentBps: 100 } }, sell: { security: { flatCents: 15, percentBps: 0 }, crypto: { flatCents: 0, percentBps: 100 } } };
  beforeEach(() => db.seedBroker("u1", broker("b1", "Hapi", HAPI_FEES)));

  it("derives an omitted buy or sell fee for the type and asset class, stored as rule", async () => {
    expect((await svc.record("u1", buy())).transaction).toMatchObject({ commissionCents: 15, commissionSource: "rule" });
    expect((await svc.record("u1", buy({ ticker: "BTC-USD", assetClass: "CRYPTO", quantityE8: 271_234, grossCents: 20_000 }))).transaction).toMatchObject({ commissionCents: 200, commissionSource: "rule" });
    expect(db.holdings.get("u1|b1|BTC-USD")).toMatchObject({ costBasisCents: 20_200 });
    // A sale takes the holding's class, so its fee is the crypto sell fee.
    expect((await svc.record("u1", sell({ ticker: "BTC-USD", quantityE8: 100_000, grossCents: 10_000 }))).transaction).toMatchObject({ commissionCents: 100, commissionSource: "rule" });
  });

  it("re-derives a rule fee from the current schedule when the gross changes, keeps it when it does not, and keeps a manual fee", async () => {
    const { transaction: c } = await svc.record("u1", buy({ ticker: "BTC-USD", assetClass: "CRYPTO", quantityE8: 271_234, grossCents: 20_000 }));
    db.brokers.get("u1|b1")!.fees.buy.crypto = { flatCents: 0, percentBps: 200 };
    expect((await svc.correct("u1", c.id, { localDate: "2026-11-01", version: 1 })).transaction).toMatchObject({ commissionCents: 200, commissionSource: "rule" });
    expect((await svc.correct("u1", c.id, { grossCents: 30_000, version: 2 })).transaction).toMatchObject({ commissionCents: 600, commissionSource: "rule" });
    const { transaction: m } = await svc.record("u1", buy({ commissionCents: 300 }));
    expect((await svc.correct("u1", m.id, { grossCents: 20_000, version: 1 })).transaction).toMatchObject({ commissionCents: 300, commissionSource: "manual" });
  });
});

// 007 T064: recording, correcting, and listing deposits and withdrawals, and the monthly flows
// (S4.3, S4.4, S4.6, S4.7, S4.10, FR-007, FR-030–FR-032; research R4).
describe("deposits, withdrawals, and monthly flows", () => {
  const HAPI_FEES = { deposit: { flatCents: 0, percentBps: 155 }, withdrawal: { flatCents: 2_500, percentBps: 0 }, buy: { security: { flatCents: 15, percentBps: 0 }, crypto: { flatCents: 0, percentBps: 100 } }, sell: { security: { flatCents: 15, percentBps: 0 }, crypto: { flatCents: 0, percentBps: 100 } } };
  beforeEach(() => db.seedBroker("u1", broker("b1", "Hapi", HAPI_FEES)));
  const deposit = (over: Record<string, unknown> = {}) => ({ type: "DEPOSIT" as const, brokerId: "b1", localDate: "2026-11-02", amountCents: 30_000, ...over });

  it("a deposit writes the transaction, the cash delta, and the month delta, and its result carries the broker's cash", async () => {
    const r = await svc.record("u1", deposit());
    expect(ops()).toEqual(["putTx", "cash", "month"]);
    expect(r.transaction).toMatchObject({ type: "DEPOSIT", amountCents: 30_000, commissionCents: 465, commissionSource: "rule" });
    expect(r.cashCents).toBe(29_535);
    expect(r.holding).toBeUndefined();
    expect(db.months.get("u1|2026-11")).toMatchObject({ depositedCents: 30_000, commissionsCents: 465 });
    const w = await svc.record("u1", { type: "WITHDRAWAL", brokerId: "b1", localDate: "2026-11-05", amountCents: 10_000 });
    expect(w.transaction).toMatchObject({ commissionCents: 2_500, commissionSource: "rule" });
    expect(w.cashCents).toBe(19_535);
    expect(db.months.get("u1|2026-11")).toMatchObject({ withdrawnCents: 10_000, commissionsCents: 2_965 });
  });

  it("the deposit fee is in no holding's cost", async () => {
    await svc.record("u1", deposit());
    await svc.record("u1", buy());
    expect(db.holdings.get("u1|b1|VT")).toMatchObject({ costBasisCents: 10_137 });
  });

  it("a correction of a deposit re-derives a rule fee when the amount changes and moves its month", async () => {
    const { transaction: d } = await svc.record("u1", deposit());
    const r = await svc.correct("u1", d.id, { amountCents: 20_000, localDate: "2026-10-30", version: 1 });
    expect(r.transaction).toMatchObject({ amountCents: 20_000, commissionCents: 310 });
    expect(ops()).toEqual(["deleteTx", "putTx", "cash", "month", "month"]);
    expect(db.cash.get("u1|b1")).toBe(19_690);
    expect(db.months.get("u1|2026-11")).toMatchObject({ depositedCents: 0, commissionsCents: 0 });
    expect(db.months.get("u1|2026-10")).toMatchObject({ depositedCents: 20_000, commissionsCents: 310 });
  });

  it("monthlyFlows gives 12 months ending with the current one, oldest first, a month without activity as zeros", async () => {
    await svc.record("u1", deposit({ localDate: "2026-11-02" }));
    await svc.record("u1", deposit({ localDate: "2026-02-10", amountCents: 10_000 }));
    const flows = await svc.monthlyFlows("u1", 12);
    expect(flows.map((m) => m.month)).toEqual(["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
    expect(flows[1]).toEqual({ month: "2026-02", depositedCents: 10_000, withdrawnCents: 0, boughtCents: 0, soldCents: 0, commissionsCents: 155 });
    expect(flows[11]).toEqual({ month: "2026-12", depositedCents: 0, withdrawnCents: 0, boughtCents: 0, soldCents: 0, commissionsCents: 0 });
    expect((await svc.monthlyFlows("u1", 1)).map((m) => m.month)).toEqual(["2026-12"]);
  });
});

// 007 T082: removing an investment transaction (S6.1–S6.3, S6.5, FR-037, FR-038; research R9).
describe("remove", () => {
  const deposit = (over: Record<string, unknown> = {}) => ({ type: "DEPOSIT" as const, brokerId: "b1", localDate: "2026-11-02", amountCents: 30_000, commissionCents: 465, ...over });
  const zeroMonth = (month: string) => ({ month, depositedCents: 0, withdrawnCents: 0, boughtCents: 0, soldCents: 0, commissionsCents: 0 });

  it("a deposit or withdrawal: deletes it and reverses its cash and month deltas", async () => {
    const d = (await svc.record("u1", deposit())).transaction;
    const w = (await svc.record("u1", { type: "WITHDRAWAL", brokerId: "b1", localDate: "2026-11-03", amountCents: 10_000, commissionCents: 2_500 })).transaction;
    await svc.remove("u1", w.id, 1);
    expect(ops()).toEqual(["deleteTx", "cash", "month"]);
    expect(db.cash.get("u1|b1")).toBe(29_535);
    await svc.remove("u1", d.id, 1);
    expect(db.cash.get("u1|b1")).toBe(0);
    expect(db.months.get("u1|2026-11")).toEqual(zeroMonth("2026-11"));
    expect(db.txs.size).toBe(0);
  });

  it("a buy or sell: drops it and replays the holding; the only trade's removal deletes the holding", async () => {
    const b1 = (await svc.record("u1", buy())).transaction;
    const b2 = (await svc.record("u1", buy({ localDate: "2026-11-05", quantityE8: 10_000_000, grossCents: 2_000 }))).transaction;
    const r = await svc.remove("u1", b1.id, 1);
    expect(ops()).toEqual(["deleteTx", "putHolding", "cash", "month"]);
    expect(r.holding).toMatchObject({ quantityE8: 10_000_000, costBasisCents: 2_000 });
    expect(db.cash.get("u1|b1")).toBe(-2_000);
    const last = await svc.remove("u1", b2.id, 1);
    expect(ops()).toEqual(["deleteTx", "deleteHolding", "cash", "month"]);
    expect(last.holding).toBeNull();
    expect(db.holdings.size).toBe(0);
    expect(db.cash.get("u1|b1")).toBe(0);
    expect(db.months.get("u1|2026-11")).toEqual(zeroMonth("2026-11"));
  });

  it("refuses a removal that leaves a later sale larger than the units on its date, and changes nothing", async () => {
    const b = (await svc.record("u1", buy())).transaction;
    await svc.record("u1", sell());
    const writes = db.writeCalls;
    const e = await rejects(svc.remove("u1", b.id, 1));
    expect(e).toBeInstanceOf(SaleTooLargeError);
    expect((e as SaleTooLargeError).extra).toEqual({ sale: { id: "01T002", localDate: "2026-11-20", quantityE8: 30_000_000 } });
    expect(db.writeCalls).toBe(writes);
    expect(db.txs.size).toBe(2);
  });

  it("a stale version is ConflictError; an unknown id is NotFoundError", async () => {
    const b = (await svc.record("u1", buy())).transaction;
    await svc.correct("u1", b.id, { grossCents: 10_000, version: 1 });
    expect(await rejects(svc.remove("u1", b.id, 1))).toBeInstanceOf(ConflictError);
    expect(await rejects(svc.remove("u1", "01NOPE", 1))).toBeInstanceOf(NotFoundError);
    expect(db.txs.size).toBe(1);
  });
});
