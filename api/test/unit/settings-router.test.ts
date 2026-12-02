import { describe, expect, it } from "vitest";
import { createApp } from "../../src/handlers/api";
import { AppLogger } from "../../src/logger";
import { SettingsService } from "../../src/services/settings-service";
import { httpEvent, lambdaContext, parseBody } from "../helpers/events";
import { FakeReference } from "../helpers/fake-reference";
import { TestFactory } from "../helpers/test-factory";

const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });
const ref = new FakeReference();
async function call(options: Parameters<typeof httpEvent>[0]) {
  const app = createApp(new TestFactory({ settingsService: new SettingsService(ref) }), silent);
  const result = await app.resolve(httpEvent(options), lambdaContext);
  return { status: result.statusCode, body: parseBody(result) as any };
}

describe("/api/settings (contracts/api.md 'Settings')", () => {
  it("GET 200 {weekStart: MONDAY} when never saved", async () => {
    expect(await call({ path: "/api/settings", sub: "fresh" })).toEqual({ status: 200, body: { weekStart: "MONDAY" } });
  });

  it("PUT 200 with the saved settings, read back by GET", async () => {
    expect(await call({ method: "PUT", path: "/api/settings", body: { weekStart: "SUNDAY" } })).toEqual({ status: 200, body: { weekStart: "SUNDAY" } });
    expect((await call({ path: "/api/settings" })).body).toEqual({ weekStart: "SUNDAY" });
  });

  it("PUT 400 fields.weekStart for a value that is not a day name, and refuses a timeZone key", async () => {
    const bad = await call({ method: "PUT", path: "/api/settings", body: { weekStart: "FUNDAY" } });
    expect(bad.status).toBe(400);
    expect(bad.body.fields.weekStart).toBe("Choose a day of the week.");
    const tz = await call({ method: "PUT", path: "/api/settings", body: { weekStart: "MONDAY", timeZone: "America/New_York" } });
    expect(tz.status).toBe(400);
  });
});
