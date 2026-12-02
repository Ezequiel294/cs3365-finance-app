import { describe, expect, it } from "vitest";
import { ParsedRowSchema, rowSchemaReason } from "../../../src/ingest/parsed-row-schema";

const row = { accountId: "a", localDate: "2026-10-01", direction: "out", currency: "USD", amountMinor: 655, merchantRaw: "x" };

describe("rowSchemaReason (T165, FR-014: a row error reason a person can read)", () => {
  it("names the field that could not be read instead of the validator's JSON", () => {
    const currency = ParsedRowSchema.safeParse({ ...row, currency: "EUR" });
    expect(currency.success).toBe(false);
    expect(rowSchemaReason(currency.error!)).toBe("The currency could not be read.");
    const date = ParsedRowSchema.safeParse({ ...row, localDate: "2026-02-30" });
    expect(date.success).toBe(false);
    expect(rowSchemaReason(date.error!)).toBe("The date could not be read.");
    const amount = ParsedRowSchema.safeParse({ ...row, amountMinor: 0 });
    expect(rowSchemaReason(amount.error!)).toBe("The amount could not be read.");
  });
});
