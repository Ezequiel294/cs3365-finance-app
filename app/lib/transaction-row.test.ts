import type { Transaction } from "@shared/types";
import { formatMoney } from "@shared/money";
import { describe, expect, it } from "vitest";
import { lastContactLabel, rowAmount } from "./transaction-row";

const t = { amountMinor: 2500, currency: "USD", kind: "transfer", direction: "in" } as Transaction;

describe("rowAmount (T170, FR-040: money in or out on every row)", () => {
  it("signs a transfer by its direction while keeping it muted", () => {
    expect(rowAmount({ ...t, direction: "in" })).toEqual({ amountMinor: 2500, signed: true, tone: "muted" });
    expect(rowAmount({ ...t, direction: "out" })).toEqual({ amountMinor: -2500, signed: true, tone: "muted" });
  });

  it("shows income as positive and spending as negative", () => {
    expect(rowAmount({ ...t, kind: "income" })).toEqual({ amountMinor: 2500, signed: true, tone: "positive" });
    expect(rowAmount({ ...t, kind: "purchase", direction: "out" })).toEqual({ amountMinor: -2500, signed: false, tone: undefined });
  });
});

describe("lastContactLabel (T177, SC-006: the script's last contact, not the last email)", () => {
  it("names the script's last contact", () => {
    expect(lastContactLabel("2026-12-02T15:00:00.000Z")).toBe("Last contact from your script Dec 2, 2026, 9:00 AM");
    expect(lastContactLabel(undefined)).toBe("Your script has not made contact yet");
  });
});

describe("rowAmount keeps each row in its own currency (005 S1.1, S1.4, FR-001)", () => {
  const shown = (r: Pick<Transaction, "amountMinor" | "kind" | "direction" | "currency">) => formatMoney(Math.abs(rowAmount(r).amountMinor), r.currency);

  it("reads a ₡14,000 purchase as ₡14,000 and returns no other amount", () => {
    const crc = { amountMinor: 1400000, currency: "CRC", kind: "purchase", direction: "out" } as Transaction;
    expect(shown(crc)).toBe("₡14,000");
    expect(Object.keys(rowAmount(crc)).sort()).toEqual(["amountMinor", "signed", "tone"]);
  });

  it("reads a $40.00 entry recorded on a colones account as $40.00", () => {
    const usd = { amountMinor: 4000, currency: "USD", kind: "purchase", direction: "out", accountId: "bac-colones" } as Transaction;
    expect(shown(usd)).toBe("$40.00");
    expect(rowAmount(usd).amountMinor).toBe(-4000);
    expect(Object.keys(rowAmount(usd)).sort()).toEqual(["amountMinor", "signed", "tone"]);
  });
});
