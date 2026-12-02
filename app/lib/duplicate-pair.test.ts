import type { Account, Transaction } from "@shared/types";
import { describe, expect, it } from "vitest";
import { pairSide } from "./duplicate-pair";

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
