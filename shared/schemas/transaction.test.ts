import { describe, expect, it } from "vitest";
import { fieldErrors } from "./errors";
import { NewTransaction } from "./transaction";

const valid = { accountId: "acc-1", direction: "out", amountMinor: 500000, currency: "CRC", localDate: "2026-12-01" };

function errorsOf(input: unknown) {
  const r = NewTransaction.safeParse(input);
  return r.success ? {} : fieldErrors(r.error);
}

describe("NewTransaction (data-model.md Transaction)", () => {
  it("accepts a minimal entry", () => {
    expect(NewTransaction.parse(valid)).toEqual({ ...valid, direction: "out" });
  });

  it("requires a positive integer amount (Transaction.amountMinor)", () => {
    expect(errorsOf({ ...valid, amountMinor: 0 })).toHaveProperty("amountMinor");
    expect(errorsOf({ ...valid, amountMinor: -1 })).toHaveProperty("amountMinor");
    expect(errorsOf({ ...valid, amountMinor: 1.5 })).toHaveProperty("amountMinor");
    expect(errorsOf({ ...valid, amountMinor: undefined })).toHaveProperty("amountMinor");
  });

  it("requires a yyyy-mm-dd date (Transaction.localDate)", () => {
    expect(errorsOf({ ...valid, localDate: "" })).toHaveProperty("localDate");
    expect(errorsOf({ ...valid, localDate: "01/12/2026" })).toHaveProperty("localDate");
    expect(NewTransaction.safeParse({ ...valid, localDate: "2026-02-28" }).success).toBe(true);
  });

  it("allows only out or in (Transaction.direction)", () => {
    expect(errorsOf({ ...valid, direction: "sideways" })).toHaveProperty("direction");
    expect(NewTransaction.parse({ ...valid, direction: "in" }).direction).toBe("in");
  });

  it("allows only CRC or USD (Transaction.currency)", () => {
    expect(errorsOf({ ...valid, currency: "EUR" })).toHaveProperty("currency");
  });

  it("trims an optional merchant to 80 characters (Transaction.merchantRaw)", () => {
    expect(NewTransaction.parse({ ...valid, merchantRaw: "  Café  " }).merchantRaw).toBe("Café");
    expect(NewTransaction.parse({ ...valid, merchantRaw: "" }).merchantRaw).toBeUndefined();
    expect(errorsOf({ ...valid, merchantRaw: "x".repeat(81) })).toHaveProperty("merchantRaw");
  });

  it("requires an account id", () => {
    expect(errorsOf({ ...valid, accountId: "" })).toHaveProperty("accountId");
  });
});

describe("NewTransaction impossible dates (T165)", () => {
  it("refuses a date that does not exist", () => {
    const base = { accountId: "a", direction: "out", amountMinor: 100, currency: "CRC" };
    expect(NewTransaction.safeParse({ ...base, localDate: "2026-02-30" }).success).toBe(false);
    expect(NewTransaction.safeParse({ ...base, localDate: "2026-13-01" }).success).toBe(false);
    expect(NewTransaction.safeParse({ ...base, localDate: "2026-02-28" }).success).toBe(true);
  });
});
