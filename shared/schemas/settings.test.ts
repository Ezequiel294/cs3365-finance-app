import { describe, expect, it } from "vitest";
import { SettingsChanges } from "./settings";

// 005 T020: `PUT /api/settings` takes {weekStart?, combinedCurrency?}, at least one (research R6).
describe("SettingsChanges (005 contracts/api.md 'Settings')", () => {
  it("accepts either field alone, or both", () => {
    expect(SettingsChanges.parse({ weekStart: "SUNDAY" })).toEqual({ weekStart: "SUNDAY" });
    expect(SettingsChanges.parse({ combinedCurrency: "USD" })).toEqual({ combinedCurrency: "USD" });
    expect(SettingsChanges.parse({ weekStart: "MONDAY", combinedCurrency: "CRC" })).toEqual({ weekStart: "MONDAY", combinedCurrency: "CRC" });
  });

  it("refuses an empty body", () => {
    expect(SettingsChanges.safeParse({}).success).toBe(false);
  });

  it("refuses a currency other than CRC or USD, with its own field", () => {
    const r = SettingsChanges.safeParse({ combinedCurrency: "EUR" });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0].path).toEqual(["combinedCurrency"]);
  });

  it("refuses an unknown field and a bad week start", () => {
    expect(SettingsChanges.safeParse({ combinedCurrency: "USD", baseCurrency: "USD" }).success).toBe(false);
    expect(SettingsChanges.safeParse({ weekStart: "FUNDAY" }).success).toBe(false);
  });
});
