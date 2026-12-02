import type { Account } from "@shared/types";
import { describe, expect, it } from "vitest";
import { accountDialogKey, accountFormValues, accountPayload, readAccountForm } from "./account-form";

const bnUsd: Account = { id: "bn-usd", name: "BN dólares", bank: "BN", currency: "USD", cardLast4s: ["2222"], transactionCount: 5, version: 3 } as Account;
const bacCrc: Account = { id: "bac-crc", name: "BAC colones", bank: "BAC", currency: "CRC", iban: "CR00010200000123456781", cardLast4s: ["1111"], transactionCount: 0, version: 1 } as Account;

function form(values: Record<string, string>) {
  return { get: (name: string) => values[name] ?? null };
}

describe("account form (US1/AC3, US1/AC5: editing a BN or USD account)", () => {
  it("gives each account its own dialog, so the form starts from that account", () => {
    expect(accountDialogKey(bnUsd)).not.toBe(accountDialogKey(bacCrc));
    expect(accountDialogKey(bnUsd)).not.toBe(accountDialogKey(undefined));
  });

  it("starts the form from the account's bank and currency", () => {
    expect(accountFormValues(bnUsd)).toMatchObject({ name: "BN dólares", bank: "BN", currency: "USD", cards: "2222" });
  });

  it("sends the account's own bank and currency while they are locked, whatever the form state holds", () => {
    const stale = { ...accountFormValues(undefined), name: "BN dólares", cards: "2222, 3333" };
    expect(stale.bank).toBe("BAC");
    const payload = accountPayload(stale, bnUsd);
    expect(payload).toMatchObject({ bank: "BN", currency: "USD", cards: "2222, 3333" });
  });

  it("sends the chosen bank and currency for an account without transactions", () => {
    const values = { ...accountFormValues(bacCrc), bank: "BN" as const, currency: "USD" as const };
    expect(accountPayload(values, bacCrc)).toMatchObject({ bank: "BN", currency: "USD" });
  });
});

describe("account form (US1/AC2: a refused save keeps what was typed)", () => {
  it("reads the typed values, which the form shows again after a refused save", () => {
    const typed = readAccountForm(form({ name: "BN colones 2", iban: "CR00 0102 0000 0123 4567 81", cards: "1111" }), "BN", "CRC");
    expect(typed).toEqual({ name: "BN colones 2", bank: "BN", currency: "CRC", iban: "CR00 0102 0000 0123 4567 81", cards: "1111" });
  });
});
