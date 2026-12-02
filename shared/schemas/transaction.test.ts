import { describe, expect, it } from "vitest";
import { fieldErrors } from "./errors";
import { NewTransaction, TransactionChanges } from "./transaction";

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

describe("TransactionChanges (data-model.md Transaction.categoryId, tagIds, kind)", () => {
  const tags = (n: number) => Array.from({ length: n }, (_, i) => `t${i}`);

  it("needs at least one field", () => {
    expect(TransactionChanges.safeParse({}).success).toBe(false);
    expect(TransactionChanges.safeParse({ tagIds: [] }).success).toBe(true);
    expect(TransactionChanges.safeParse({ kind: "transfer" }).success).toBe(true);
  });

  it("refuses categoryId null with the 'changed but not removed' message", () => {
    const r = TransactionChanges.safeParse({ categoryId: null });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error).categoryId).toBe("A category can be changed but not removed.");
  });

  it("allows up to 20 tags, without repeats", () => {
    expect(TransactionChanges.safeParse({ tagIds: tags(20) }).success).toBe(true);
    const many = TransactionChanges.safeParse({ tagIds: tags(21) });
    expect(many.success).toBe(false);
    if (!many.success) expect(fieldErrors(many.error).tagIds).toBe("A transaction can have up to 20 tags.");
    expect(TransactionChanges.safeParse({ tagIds: ["a", "a"] }).success).toBe(false);
  });

  it("allows only known kinds", () => {
    expect(TransactionChanges.safeParse({ kind: "gift" }).success).toBe(false);
  });
});

describe("NewTransaction category and tags (S2.6)", () => {
  it("accepts a categoryId and up to 20 tagIds", () => {
    const parsed = NewTransaction.parse({ ...valid, categoryId: "groceries", tagIds: ["t1", "t2"] });
    expect(parsed).toMatchObject({ categoryId: "groceries", tagIds: ["t1", "t2"] });
    expect(NewTransaction.safeParse({ ...valid, tagIds: Array.from({ length: 21 }, (_, i) => `t${i}`) }).success).toBe(false);
  });
});
