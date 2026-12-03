import type { Transaction } from "@shared/types";
import { describe, expect, it } from "vitest";
import { summarize } from "./transaction-summary";

function txn(overrides: Partial<Transaction>): Transaction {
  return {
    id: Math.random().toString(36).slice(2),
    accountId: "acc-1",
    localDate: "2026-11-07",
    direction: "out",
    kind: "purchase",
    currency: "CRC",
    amountMinor: 1000,
    sources: ["manual"],
    sourceRefs: {},
    declinedDuplicateIds: [],
    userSetFields: [],
    createdAt: "2026-11-07T00:00:00.000Z",
    version: 1,
    ...overrides,
  };
}

describe("summarize (app/lib/transaction-summary)", () => {
  it("adds income to money in, never to spent, per currency", () => {
    const rows = [
      txn({ kind: "purchase", currency: "CRC", amountMinor: 5000 }),
      txn({ kind: "income", direction: "in", currency: "USD", amountMinor: 25000 }),
      txn({ kind: "sinpe_received", direction: "in", currency: "CRC", amountMinor: 3000 }),
    ];
    const summary = summarize(rows);
    const crc = summary.find((s) => s.currency === "CRC")!;
    const usd = summary.find((s) => s.currency === "USD")!;
    expect(crc).toMatchObject({ spentMinor: 5000, inMinor: 3000 });
    expect(usd).toMatchObject({ spentMinor: 0, inMinor: 25000 });
  });

  it("keeps each currency on its own and never combines them", () => {
    const summary = summarize([txn({ currency: "CRC" }), txn({ currency: "USD" })]);
    expect(summary.map((s) => s.currency)).toEqual(["CRC", "USD"]);
  });

  it("subtracts a refund from spent and excludes transfers", () => {
    const rows = [
      txn({ kind: "purchase", amountMinor: 5000 }),
      txn({ kind: "refund", amountMinor: 2000 }),
      txn({ kind: "transfer", amountMinor: 9999 }),
    ];
    const crc = summarize(rows).find((s) => s.currency === "CRC")!;
    expect(crc.spentMinor).toBe(3000);
    expect(crc.inMinor).toBe(0);
    expect(crc.count).toBe(3);
  });
});

describe("summarize with both currencies (005 S1.3, FR-003)", () => {
  it("gives one summary per currency, CRC then USD, never one added to the other", () => {
    const rows = [
      txn({ currency: "USD", kind: "purchase", amountMinor: 331491 }),
      txn({ currency: "CRC", kind: "purchase", amountMinor: 5230000 }),
      txn({ currency: "USD", kind: "income", direction: "in", amountMinor: 201867 }),
    ];
    expect(summarize(rows)).toEqual([
      { currency: "CRC", count: 1, spentMinor: 5230000, inMinor: 0 },
      { currency: "USD", count: 2, spentMinor: 331491, inMinor: 201867 },
    ]);
  });

  it("counts a transfer or a card payment but adds it to no figure", () => {
    const rows = [
      txn({ currency: "USD", kind: "transfer", direction: "out", amountMinor: 100000 }),
      txn({ currency: "USD", kind: "card_payment", direction: "out", amountMinor: 50000 }),
      txn({ currency: "CRC", kind: "purchase", amountMinor: 1400000 }),
    ];
    expect(summarize(rows)).toEqual([
      { currency: "CRC", count: 1, spentMinor: 1400000, inMinor: 0 },
      { currency: "USD", count: 2, spentMinor: 0, inMinor: 0 },
    ]);
  });
});
