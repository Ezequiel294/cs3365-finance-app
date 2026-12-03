import { describe, expect, it } from "vitest";
import { SettingsService } from "../../src/services/settings-service";
import { FakeAggregates } from "../helpers/fake-aggregates";
import { account, FakeReference } from "../helpers/fake-reference";

const make = (ref = new FakeReference(), aggs = new FakeAggregates()) => ({ ref, aggs, service: new SettingsService({ settings: ref, accounts: ref, counts: aggs }) });

describe("SettingsService (03-S10; research R9, FR-020)", () => {
  it("returns MONDAY when the user never saved a PROFILE", async () => {
    expect((await make().service.get("user-1")).weekStart).toBe("MONDAY");
  });

  it("puts PROFILE with the week start, rebuilding nothing", async () => {
    const { ref, service } = make();
    expect(await service.update("user-1", { weekStart: "SUNDAY" })).toMatchObject({ weekStart: "SUNDAY" });
    expect((await service.get("user-1")).weekStart).toBe("SUNDAY");
    expect(ref.profileWrites).toEqual([{ userId: "user-1", settings: { weekStart: "SUNDAY", combinedCurrency: "CRC" } }]);
    expect(ref.budgetWrites).toEqual([]);
  });

  it("keeps a second user's settings separate (FR-027)", async () => {
    const { service } = make();
    await service.update("user-1", { weekStart: "SUNDAY", combinedCurrency: "USD" });
    expect(await service.get("user-2")).toEqual({ weekStart: "MONDAY", combinedCurrency: "CRC", currencies: [] });
  });
});

// 005 T020: the combined currency and the user's currencies (research R6, R7; S2.2, S2.3, S2.10).
describe("SettingsService with the combined currency (005 research R6)", () => {
  it("gives CRC when never saved (FR-006)", async () => {
    expect((await make().service.get("user-1")).combinedCurrency).toBe("CRC");
  });

  it("merges the fields sent: a week start alone keeps the combined currency, and the reverse (S2.3)", async () => {
    const { service } = make();
    await service.update("user-1", { combinedCurrency: "USD" });
    expect(await service.update("user-1", { weekStart: "SUNDAY" })).toMatchObject({ weekStart: "SUNDAY", combinedCurrency: "USD" });
    expect(await service.update("user-1", { combinedCurrency: "CRC" })).toMatchObject({ weekStart: "SUNDAY", combinedCurrency: "CRC" });
    expect(await service.get("user-1")).toMatchObject({ weekStart: "SUNDAY", combinedCurrency: "CRC" });
  });

  it("lists the account currencies together with the currencies whose count is above zero", async () => {
    const { ref, aggs, service } = make();
    ref.seed("user-1", account({ id: "crc", currency: "CRC" }));
    expect((await service.get("user-1")).currencies).toEqual(["CRC"]);
    // A colones-only user records one dollar entry (S2.10).
    aggs.currencies.set("user-1|CURRENCY#CRC", 3);
    aggs.currencies.set("user-1|CURRENCY#USD", 1);
    expect((await service.get("user-1")).currencies).toEqual(["CRC", "USD"]);
    // It is deleted: back to one (spec Edge Cases), and the earlier choice is kept.
    await service.update("user-1", { combinedCurrency: "USD" });
    aggs.currencies.set("user-1|CURRENCY#USD", 0);
    expect(await service.get("user-1")).toMatchObject({ currencies: ["CRC"], combinedCurrency: "USD" });
  });

  it("gives both for accounts in both currencies with no transactions (S2.2)", async () => {
    const { ref, service } = make();
    ref.seed("user-1", account({ id: "usd", currency: "USD" }), account({ id: "crc", currency: "CRC" }));
    expect((await service.get("user-1")).currencies).toEqual(["CRC", "USD"]);
  });

  it("returns the view after an update too", async () => {
    const { ref, service } = make();
    ref.seed("user-1", account({ id: "crc", currency: "CRC" }), account({ id: "usd", currency: "USD" }));
    expect(await service.update("user-1", { combinedCurrency: "USD" })).toEqual({ weekStart: "MONDAY", combinedCurrency: "USD", currencies: ["CRC", "USD"] });
  });

  it("never reads another user's counts (FR-018)", async () => {
    const { aggs, service } = make();
    aggs.currencies.set("user-2|CURRENCY#USD", 4);
    expect((await service.get("user-1")).currencies).toEqual([]);
    expect(aggs.reads.every((r) => r.userId === "user-1")).toBe(true);
  });
});
