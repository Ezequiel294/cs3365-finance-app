import { describe, expect, it } from "vitest";
import { SettingsService } from "../../src/services/settings-service";
import { FakeReference } from "../helpers/fake-reference";

describe("SettingsService (03-S10; research R9, FR-020)", () => {
  it("returns MONDAY when the user never saved a PROFILE", async () => {
    expect(await new SettingsService(new FakeReference()).get("user-1")).toEqual({ weekStart: "MONDAY" });
  });

  it("puts PROFILE with the week start and nothing else, rebuilding nothing", async () => {
    const ref = new FakeReference();
    const service = new SettingsService(ref);
    expect(await service.update("user-1", { weekStart: "SUNDAY" })).toEqual({ weekStart: "SUNDAY" });
    expect(await service.get("user-1")).toEqual({ weekStart: "SUNDAY" });
    expect(ref.profileWrites).toEqual([{ userId: "user-1", settings: { weekStart: "SUNDAY" } }]);
    expect(ref.budgetWrites).toEqual([]);
  });

  it("keeps a second user's settings separate (FR-027)", async () => {
    const ref = new FakeReference();
    const service = new SettingsService(ref);
    await service.update("user-1", { weekStart: "SUNDAY" });
    expect(await service.get("user-2")).toEqual({ weekStart: "MONDAY" });
  });
});
