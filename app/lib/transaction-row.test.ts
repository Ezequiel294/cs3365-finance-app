import type { Transaction } from "@shared/types";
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
