import type { Account, Transaction } from "@shared/types";
import { describe, expect, it } from "vitest";
import { mergeArgs, pairSide } from "./duplicate-pair";

const accounts = [{ id: "bac-crc", name: "BAC colones" }, { id: "bn-crc", name: "BN colones" }] as Account[];
const t = { id: "a", accountId: "bn-crc", amountMinor: 11300, currency: "CRC", localDate: "2026-08-31", sources: ["gmail"], merchantRaw: "TRANSPORTES" } as Transaction;

describe("pairSide (T159, US8/AC2: amount, currency, date, account, and source side by side)", () => {
  it("names the account of each side", () => {
    expect(pairSide(t, accounts)).toMatchObject({ account: "BN colones", date: "2026-08-31", source: "alert email", merchant: "TRANSPORTES" });
  });

  it("says when the account is no longer registered", () => {
    expect(pairSide({ ...t, accountId: "gone" }, accounts).account).toBe("Account removed");
  });
});

describe("mergeArgs (T175, FR-029, plan: R3: the user chooses which transaction to keep)", () => {
  const a = { ...t, id: "a", version: 2 };
  const b = { ...t, id: "b", version: 5 };
  it("keeps the side the user chose and drops the other, with each side's version", () => {
    expect(mergeArgs({ a, b }, "a")).toEqual({ keepId: "a", dropId: "b", keepVersion: 2, dropVersion: 5 });
    expect(mergeArgs({ a, b }, "b")).toEqual({ keepId: "b", dropId: "a", keepVersion: 5, dropVersion: 2 });
  });
});

describe("pairSide shows each side in its own currency (005 S1.1, FR-001)", () => {
  it("reads ₡14,000 for a colones side and $40.00 for a dollar side, and no other amount", () => {
    const crc = { ...t, amountMinor: 1400000, currency: "CRC" } as Transaction;
    const usd = { ...t, id: "b", amountMinor: 4000, currency: "USD", accountId: "bac-crc" } as Transaction;
    expect(pairSide(crc, accounts).amount).toBe("₡14,000");
    expect(pairSide(usd, accounts)).toMatchObject({ amount: "$40.00", account: "BAC colones" });
    expect(Object.keys(pairSide(usd, accounts)).sort()).toEqual(["account", "amount", "date", "merchant", "source"]);
  });
});
