import type { Account } from "@shared/types";
import { describe, expect, it } from "vitest";
import { accountRow, groupIban, maskedCard } from "./account-row";

const bacCrc = { id: "bac-crc", name: "BAC colones", bank: "BAC", currency: "CRC", iban: "CR00010200000123456781", cardLast4s: ["1111", "3333"], transactionCount: 0, version: 1 } as Account;
const bnUsd = { id: "bn-usd", name: "BN dólares", bank: "BN", currency: "USD", cardLast4s: [], transactionCount: 2, version: 4 } as Account;

describe("accountRow (T178, class diagram 2d Accounts: the server-rendered table row)", () => {
  it("shows the bank's name, the currency, the IBAN grouped in fours, and each card masked", () => {
    expect(accountRow(bacCrc)).toEqual({
      name: "BAC colones",
      bank: "BAC Credomatic",
      currency: "CRC",
      iban: "CR00 0102 0000 0123 4567 81",
      cards: "•••• 1111  •••• 3333",
    });
  });

  it("leaves the IBAN and cards empty when the account has none", () => {
    expect(accountRow(bnUsd)).toEqual({ name: "BN dólares", bank: "Banco Nacional", currency: "USD", iban: undefined, cards: undefined });
  });
});

describe("IBAN and card formatting (class diagram 2d Accounts)", () => {
  it("groups an IBAN into fours and masks a card", () => {
    expect(groupIban("CR94010200007052369668")).toBe("CR94 0102 0000 7052 3696 68");
    expect(maskedCard("5196")).toBe("•••• 5196");
  });
});
